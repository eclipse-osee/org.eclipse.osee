<#
Builds the OSEE agent bridge plugin and publishes it as a local p2 update site.
See tools/eclipse-bridge/README.md.

Usage (from repo root, PowerShell 7):
  tools\eclipse-bridge\build.ps1                                # finds a running Eclipse
  tools\eclipse-bridge\build.ps1 -EclipseHome 'C:\path\to\eclipse'
  $env:OSEE_ECLIPSE_HOME = 'C:\path\to\eclipse'; tools\eclipse-bridge\build.ps1

Output:
  tools\eclipse-bridge\out\repo   p2 update site to install from in Eclipse

Compiles against the target Eclipse install's own plugin jars, so the bundle matches the Eclipse
it runs in. Uses the install's bundled JDK when it has one, otherwise JAVA_HOME or javac on PATH
(JDK 21+). Runs the p2 publisher headless with a temporary configuration area, so it is safe
while Eclipse is open.
#>
param(
    [string]$EclipseHome = $env:OSEE_ECLIPSE_HOME
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$out = Join-Path $here 'out'
# Same projects the devdeps Tycho build packages; see plugins/org.eclipse.osee.devdeps.parent.
$repoRoot = (Resolve-Path (Join-Path $here '..\..')).Path
$bundleDir = Join-Path $repoRoot 'plugins\org.eclipse.osee.agent.bridge'
$featureDir = Join-Path $repoRoot 'features\org.eclipse.osee.agent.bridge.feature'
$exe = if ($IsWindows) { '.exe' } else { '' }

# Remembered so install.ps1 can find the install while Eclipse is closed.
$homeFile = Join-Path $out 'eclipse-home.txt'
if (-not $EclipseHome) {
    $running = @(Get-Process eclipse -ErrorAction SilentlyContinue | Where-Object Path | ForEach-Object { Split-Path $_.Path } | Select-Object -Unique)
    $remembered = if (Test-Path $homeFile) { (Get-Content $homeFile -Raw).Trim() }
    if ($running.Count -eq 1) {
        $EclipseHome = $running[0]
    } elseif ($remembered -and ($running.Count -eq 0 -or $running -contains $remembered)) {
        $EclipseHome = $remembered
    } else {
        throw "Pass -EclipseHome or set OSEE_ECLIPSE_HOME (found $($running.Count) running Eclipse installs: $($running -join ', '))"
    }
}
$plugins = Join-Path $EclipseHome 'plugins'
if (-not (Test-Path $plugins)) { throw "No plugins folder under $EclipseHome" }
Write-Host "[bridge] Eclipse install: $EclipseHome"

function Find-Jdk {
    $candidates = @()
    $candidates += Get-ChildItem (Join-Path $EclipseHome 'binary') -Directory -ErrorAction SilentlyContinue | ForEach-Object FullName
    if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
    $onPath = Get-Command "javac$exe" -ErrorAction SilentlyContinue
    if ($onPath) { $candidates += Split-Path (Split-Path $onPath.Source) }
    foreach ($c in $candidates) {
        $javac = Join-Path $c "bin/javac$exe"
        if (-not (Test-Path $javac)) { continue }
        # JAVA_TOOL_OPTIONS makes javac print a "Picked up ..." line first; read the version line only.
        $versionLine = & $javac -version 2>&1 | ForEach-Object { "$_" } | Where-Object { $_ -match '^javac\s' } | Select-Object -First 1
        if (-not $versionLine) { continue }
        $v = $versionLine -replace '^javac\s+', ''
        if ([int]($v -split '\.')[0] -ge 21) { return $c }
    }
    throw 'No JDK 21+ found: checked the Eclipse install''s binary folder, JAVA_HOME and PATH'
}
$jdk = Find-Jdk
$javac = Join-Path $jdk "bin/javac$exe"
$jar = Join-Path $jdk "bin/jar$exe"
$java = Join-Path $jdk "bin/java$exe"

# Same 'v' timestamp format as the devdeps build ('-dev'), so the newest build wins; '-local' marks it.
# UTC, as Tycho stamps qualifiers in UTC.
$version = '1.0.0.v' + [DateTime]::UtcNow.ToString('yyyyMMddHHmm') + '-local'

# Keep out\repo: Eclipse may hold it open as a registered update site. The publisher appends the
# new version, and Check for Updates picks the newest.
foreach ($d in 'classes', 'stage', 'feature', 'p2config') {
    $p = Join-Path $out $d
    if (Test-Path $p) { Remove-Item -Recurse -Force $p }
}
$classes = Join-Path $out 'classes'
$stage = Join-Path $out 'stage'
New-Item -ItemType Directory -Force -Path $classes, "$stage\plugins", "$stage\features", "$out\feature" | Out-Null

Write-Host "[bridge] compiling with $jdk"
$sources = Get-ChildItem (Join-Path $bundleDir 'src') -Recurse -Filter *.java | ForEach-Object FullName
& $javac --release 21 -encoding UTF-8 -nowarn -cp "$plugins\*" -d $classes @sources
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }

# Bundle jar
$manifest = Join-Path $out 'MANIFEST.MF'
(Get-Content (Join-Path $bundleDir 'META-INF\MANIFEST.MF') -Raw).Replace('1.0.0.qualifier', $version) |
    Set-Content -NoNewline -Encoding ascii $manifest
Copy-Item (Join-Path $bundleDir 'plugin.xml') $classes
$bundleJar = Join-Path $stage "plugins\org.eclipse.osee.agent.bridge_$version.jar"
& $jar --create --file $bundleJar --manifest $manifest -C $classes .
if ($LASTEXITCODE -ne 0) { throw 'jar (bundle) failed' }

# Feature jar
(Get-Content (Join-Path $featureDir 'feature.xml') -Raw).Replace('1.0.0.qualifier', $version).Replace('version="0.0.0"', "version=`"$version`"") |
    Set-Content -NoNewline -Encoding utf8 (Join-Path $out 'feature\feature.xml')
$featureJar = Join-Path $stage "features\org.eclipse.osee.agent.bridge.feature_$version.jar"
& $jar --create --file $featureJar -C (Join-Path $out 'feature') .
if ($LASTEXITCODE -ne 0) { throw 'jar (feature) failed' }

# Publish a p2 repo with a temporary configuration area (copy of the install's config).
$tmpConfig = Join-Path $out 'p2config'
New-Item -ItemType Directory -Force -Path $tmpConfig | Out-Null
Copy-Item (Join-Path $EclipseHome 'configuration\config.ini') $tmpConfig
Copy-Item -Recurse (Join-Path $EclipseHome 'configuration\org.eclipse.equinox.simpleconfigurator') $tmpConfig
$launcher = Get-ChildItem $plugins -Filter 'org.eclipse.equinox.launcher_*.jar' | Select-Object -First 1 -ExpandProperty FullName
$repo = Join-Path $out 'repo'
$repoUri = ([Uri]$repo).AbsoluteUri

# An OSEE product install starts its own bundles here and logs noisily (including harmless
# shutdown errors from OSEE client bundles). Keep that out of the console.
$publishLog = Join-Path $out 'publish.log'
Write-Host "[bridge] publishing p2 repo (log: $publishLog)"
& $java -jar $launcher -install $EclipseHome -configuration $tmpConfig -nosplash -consoleLog `
    -application org.eclipse.equinox.p2.publisher.FeaturesAndBundlesPublisher `
    -metadataRepository $repoUri -artifactRepository $repoUri `
    -source $stage -publishArtifacts -compress *> $publishLog
if ($LASTEXITCODE -ne 0) { throw "p2 publish failed, see $publishLog" }
if (-not (Test-Path (Join-Path $repo 'content.jar'))) { throw "p2 publish produced no content.jar in $repo" }

Remove-Item -Recurse -Force $tmpConfig
Set-Content -NoNewline -Path $homeFile -Value $EclipseHome
Write-Host "[bridge] version $version"
Write-Host "[bridge] update site: $repo"
