<#
Builds the OSEE agent bridge and installs or updates it in an Eclipse install with the p2
director, without the Install dialogs. See tools/eclipse-bridge/README.md.

Eclipse must be closed: p2 cannot change an install that is running.

Usage (from repo root, PowerShell 7):
  tools\eclipse-bridge\install.ps1                    # build, then install or update
  tools\eclipse-bridge\install.ps1 -NoBuild           # install the newest already-built version
  tools\eclipse-bridge\install.ps1 -VerifyOnly        # check the install would succeed, change nothing
  tools\eclipse-bridge\install.ps1 -Repository <p2 site folder or URL>   # e.g. a devdeps build, no local build
  tools\eclipse-bridge\install.ps1 -Uninstall
  tools\eclipse-bridge\install.ps1 -EclipseHome 'C:\path\to\eclipse'

The install is found from -EclipseHome, OSEE_ECLIPSE_HOME, or the install the last build.ps1 run
used (out\eclipse-home.txt).
#>
param(
    [string]$EclipseHome = $env:OSEE_ECLIPSE_HOME,
    [switch]$NoBuild,
    # p2 site to install from instead of the local build, e.g. plugins\org.eclipse.osee.devdeps.p2\target\repository
    [string]$Repository,
    [switch]$VerifyOnly,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$out = Join-Path $here 'out'
$featureIu = 'org.eclipse.osee.agent.bridge.feature.feature.group'
$homeFile = Join-Path $out 'eclipse-home.txt'

if (-not $EclipseHome -and (Test-Path $homeFile)) { $EclipseHome = (Get-Content $homeFile -Raw).Trim() }
if (-not $EclipseHome) { throw 'First run: pass -EclipseHome (or set OSEE_ECLIPSE_HOME). Later runs remember it.' }
$EclipseHome = (Resolve-Path $EclipseHome).Path.TrimEnd('\')
$plugins = Join-Path $EclipseHome 'plugins'
$configIni = Join-Path $EclipseHome 'configuration\config.ini'
if (-not (Test-Path $configIni)) { throw "No configuration\config.ini under $EclipseHome" }
New-Item -ItemType Directory -Force -Path $out | Out-Null
Set-Content -NoNewline -Path $homeFile -Value $EclipseHome

$running = @(Get-Process eclipse, javaw, java -ErrorAction SilentlyContinue | Where-Object {
        $_.Path -and $_.Path.StartsWith($EclipseHome, [StringComparison]::OrdinalIgnoreCase)
    })
if ($running) {
    throw "Close Eclipse first: $($running.Count) process(es) from $EclipseHome are running (pids $($running.Id -join ', '))"
}

if (-not $NoBuild -and -not $Uninstall -and -not $Repository) {
    & (Join-Path $here 'build.ps1') -EclipseHome $EclipseHome
    if (-not $?) { throw 'build.ps1 failed' }
}

$profileLine = Select-String -Path $configIni -Pattern '^eclipse\.p2\.profile=(.+)$' | Select-Object -First 1
$p2Profile = if ($profileLine) { $profileLine.Matches[0].Groups[1].Value.Trim() } else { 'SDKProfile' }

$bundlesInfo = Join-Path $EclipseHome 'configuration\org.eclipse.equinox.simpleconfigurator\bundles.info'
function Get-InstalledVersion {
    $line = Select-String -Path $bundlesInfo -Pattern '^org\.eclipse\.osee\.agent\.bridge,([^,]+),' -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($line) { $line.Matches[0].Groups[1].Value }
}
$before = Get-InstalledVersion

$jdk = Get-ChildItem (Join-Path $EclipseHome 'binary') -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path (Join-Path $_.FullName 'bin\java.exe') } | Select-Object -First 1 -ExpandProperty FullName
$java = if ($jdk) { Join-Path $jdk 'bin\java.exe' } elseif ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\java.exe' } else { 'java' }
$launcher = Get-ChildItem $plugins -Filter 'org.eclipse.equinox.launcher_*.jar' | Select-Object -First 1 -ExpandProperty FullName

$directorArgs = @('-application', 'org.eclipse.equinox.p2.director', '-destination', $EclipseHome, '-profile', $p2Profile)
if ($Uninstall) {
    if (-not $before) { Write-Host '[bridge] not installed'; return }
    $directorArgs += @('-uninstallIU', $featureIu)
    $action = 'uninstall'
} else {
    if ($Repository -match '^[a-z][a-z0-9+.-]+://') {
        $repoUri = $Repository
    } else {
        $repo = if ($Repository) { (Resolve-Path $Repository).Path } else { Join-Path $out 'repo' }
        if (-not (Test-Path (Join-Path $repo 'content.jar')) -and -not (Test-Path (Join-Path $repo 'content.xml.xz'))) { throw "No p2 site at $repo" }
        $repoUri = ([Uri]$repo).AbsoluteUri
    }
    $directorArgs += @('-repository', $repoUri, '-installIU', $featureIu)
    # Replacing an installed version is an uninstall and install in one p2 operation.
    if ($before) { $directorArgs += @('-uninstallIU', $featureIu) }
    $action = if ($before) { "update from $before" } else { 'install' }
}
if ($VerifyOnly) { $directorArgs += '-verifyOnly' }

# Temporary configuration area, so the director run does not touch the install's own OSGi state.
$tmpConfig = Join-Path $out 'director-config'
if (Test-Path $tmpConfig) { Remove-Item -Recurse -Force $tmpConfig }
New-Item -ItemType Directory -Force -Path $tmpConfig | Out-Null
Copy-Item $configIni $tmpConfig
Copy-Item -Recurse (Join-Path $EclipseHome 'configuration\org.eclipse.equinox.simpleconfigurator') $tmpConfig

$log = Join-Path $out 'director.log'
Write-Host "[bridge] $action$(if ($VerifyOnly) { ' (verify only)' }) in $EclipseHome, profile $p2Profile (log: $log)"
& $java -jar $launcher -install $EclipseHome -configuration $tmpConfig -nosplash -consoleLog @directorArgs *> $log
$code = $LASTEXITCODE
Remove-Item -Recurse -Force $tmpConfig -ErrorAction SilentlyContinue
if ($code -ne 0 -or -not (Select-String -Path $log -Pattern 'Operation completed' -Quiet)) {
    Select-String -Path $log -Pattern 'Cannot complete|Missing requirement|Installation failed|Only one of the following|error' |
        Select-Object -First 10 | ForEach-Object { Write-Host "  $($_.Line)" }
    throw "p2 director failed (exit $code), see $log"
}

if ($VerifyOnly) { Write-Host '[bridge] verify passed; nothing changed'; return }
$after = Get-InstalledVersion
if ($Uninstall) {
    if ($after) { throw "Bridge $after is still listed in bundles.info" }
    Write-Host '[bridge] uninstalled'
} else {
    if (-not $after) { throw 'Bridge is not listed in bundles.info after install' }
    Write-Host "[bridge] installed $after. Start Eclipse, then run tools\eclipse-bridge\eclipse-bridge.ps1 status"
}
