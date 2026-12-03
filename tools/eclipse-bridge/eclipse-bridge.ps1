<#
Client for the OSEE agent bridge plugin running inside Eclipse. See tools/eclipse-bridge/README.md.

Usage (from repo root):
  tools\eclipse-bridge\eclipse-bridge.ps1 status
  tools\eclipse-bridge\eclipse-bridge.ps1 build                        # refresh + incremental build, wait, list errors
  tools\eclipse-bridge\eclipse-bridge.ps1 build -Kind full             # or clean (clean + full build)
  tools\eclipse-bridge\eclipse-bridge.ps1 build -Project org.eclipse.osee.ats.ide
  tools\eclipse-bridge\eclipse-bridge.ps1 refresh
  tools\eclipse-bridge\eclipse-bridge.ps1 problems [-Severity error|warning|all] [-Project p] [-Limit n]
  tools\eclipse-bridge\eclipse-bridge.ps1 launch -Name server|tests|quick [-Restart] [-Mode debug]
  tools\eclipse-bridge\eclipse-bridge.ps1 launch -Name tests -TestClass TransitionManagerTest [-TestMethod testX]
      Runs AtsIdeDevTestSuite with the given classes (simple or fully qualified, comma-separated)
      through the saved test config, without changing it. Demo DB init and populate always run first.
  tools\eclipse-bridge\eclipse-bridge.ps1 launches
  tools\eclipse-bridge\eclipse-bridge.ps1 info -Id 3
  tools\eclipse-bridge\eclipse-bridge.ps1 output -Id 3 [-Offset n] [-Max n]
  tools\eclipse-bridge\eclipse-bridge.ps1 wait -Id 3 [-Pattern regex] [-Offset n] [-TimeoutSec n]
  tools\eclipse-bridge\eclipse-bridge.ps1 tests -Id 3 [-FailuresOnly]
  tools\eclipse-bridge\eclipse-bridge.ps1 terminate -Id 3

-Name accepts 'server', 'tests', 'quick', or the full launch config name. Only the allowlisted
configs can be launched. Output is JSON.
#>
param(
    [Parameter(Position = 0, Mandatory = $true)]
    [ValidateSet('status', 'refresh', 'build', 'problems', 'launch', 'launches', 'info', 'output', 'wait', 'tests', 'terminate')]
    [string]$Command,
    [string]$Name,
    [int]$Id,
    [ValidateSet('incremental', 'full', 'clean')][string]$Kind = 'incremental',
    [string]$Project,
    [ValidateSet('error', 'warning', 'all')][string]$Severity = 'error',
    [int]$Limit = 200,
    [ValidateSet('run', 'debug')][string]$Mode = 'run',
    [switch]$Restart,
    [long]$Offset = 0,
    [int]$Max = 200000,
    [string]$Pattern,
    [int]$TimeoutSec = 0,
    [switch]$FailuresOnly,
    [string[]]$TestClass,
    [string]$TestMethod,
    # Eclipse workspace to talk to; only needed when more than one Eclipse with the bridge is running.
    [string]$Workspace = $env:OSEE_BRIDGE_WORKSPACE
)

$ErrorActionPreference = 'Stop'

$aliases = @{
    server = 'OSEE_Application_Server_[PostGreSQL]'
    tests  = 'AtsIde_Integration_TestSuite'
    quick  = 'AtsIde_Quick_TestSuite'
}

$testSrc = Join-Path $PSScriptRoot '..\..\plugins\org.eclipse.osee.ats.ide.integration.tests\src'

# Accepts a fully qualified name or a simple class name found under the integration test bundle's src.
function Resolve-TestClass([string]$Name) {
    if ($Name.Contains('.')) { return $Name }
    $found = @(Get-ChildItem $testSrc -Recurse -Filter "$Name.java")
    if ($found.Count -ne 1) { throw "Test class '$Name' matched $($found.Count) files under $testSrc; use the fully qualified name" }
    $root = (Resolve-Path $testSrc).Path
    return $found[0].FullName.Substring($root.Length + 1).Replace('.java', '').Replace('\', '.')
}

# The bridge writes <user home>/.osee-agent-bridge/<pid>.json with its port and token while it runs.
function Get-Connection {
    $dir = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.osee-agent-bridge'
    $live = @(Get-ChildItem $dir -Filter *.json -ErrorAction SilentlyContinue | ForEach-Object {
            $c = Get-Content $_.FullName -Raw | ConvertFrom-Json
            if (Get-Process -Id $c.pid -ErrorAction SilentlyContinue) { $c }
        })
    if ($Workspace) {
        $want = [IO.Path]::GetFullPath($Workspace).TrimEnd('\', '/')
        $live = @($live | Where-Object { [IO.Path]::GetFullPath($_.workspace).TrimEnd('\', '/') -ieq $want })
    }
    if ($live.Count -eq 1) { return $live[0] }
    if ($live.Count -eq 0) {
        $for = if ($Workspace) { " for workspace $Workspace" } else { '' }
        throw "No running bridge$for. Start Eclipse with the bridge installed (see tools/eclipse-bridge/README.md)."
    }
    throw "Several bridges are running ($(($live | ForEach-Object workspace) -join ', ')). Pass -Workspace or set OSEE_BRIDGE_WORKSPACE."
}

function Invoke-Bridge([string]$Method, [string]$Path, [hashtable]$Query = @{}, [int]$ClientTimeoutSec = 120) {
    $c = Get-Connection
    $pairs = foreach ($k in $Query.Keys) {
        if ($null -ne $Query[$k] -and "$($Query[$k])" -ne '') {
            [Uri]::EscapeDataString($k) + '=' + [Uri]::EscapeDataString("$($Query[$k])")
        }
    }
    $uri = "http://127.0.0.1:$($c.port)$Path"
    if ($pairs) { $uri += '?' + ($pairs -join '&') }
    $resp = Invoke-WebRequest -Uri $uri -Method $Method -NoProxy -SkipHttpErrorCheck `
        -Headers @{ Authorization = "Bearer $($c.token)" } -TimeoutSec $ClientTimeoutSec
    $resp.Content
    if ($resp.StatusCode -ge 400) { exit 1 }
}

function Need-Id { if (-not $Id) { throw "-Id is required for '$Command'" } }

switch ($Command) {
    'status' { Invoke-Bridge GET '/status' }
    'refresh' {
        $t = if ($TimeoutSec) { $TimeoutSec } else { 600 }
        Invoke-Bridge POST '/refresh' @{ project = $Project; timeoutSec = $t } ($t + 30)
    }
    'build' {
        $t = if ($TimeoutSec) { $TimeoutSec } else { 1800 }
        Invoke-Bridge POST '/build' @{ kind = $Kind; project = $Project; timeoutSec = $t; limit = $Limit } ($t + 30)
    }
    'problems' { Invoke-Bridge GET '/problems' @{ severity = $Severity; project = $Project; limit = $Limit } }
    'launch' {
        if (-not $Name) { throw '-Name is required (server, tests, or a full config name)' }
        $full = if ($aliases.ContainsKey($Name)) { $aliases[$Name] } else { $Name }
        $q = @{ name = $full; mode = $Mode; restart = ([bool]$Restart).ToString().ToLower() }
        if ($TestClass) {
            $q.testClasses = (($TestClass -split ',') | ForEach-Object { Resolve-TestClass $_.Trim() }) -join ','
            $q.testMethod = $TestMethod
        } elseif ($TestMethod) {
            throw '-TestMethod needs -TestClass'
        }
        Invoke-Bridge POST '/launch' $q 120
    }
    'launches' { Invoke-Bridge GET '/launches' }
    'info' { Need-Id; Invoke-Bridge GET "/launch/$Id" }
    'output' { Need-Id; Invoke-Bridge GET "/launch/$Id/output" @{ offset = $Offset; max = $Max } }
    'wait' {
        Need-Id
        $t = if ($TimeoutSec) { $TimeoutSec } else { 300 }
        Invoke-Bridge GET "/launch/$Id/wait" @{ pattern = $Pattern; offset = $Offset; timeoutSec = $t } ($t + 30)
    }
    'tests' { Need-Id; Invoke-Bridge GET "/launch/$Id/tests" @{ failuresOnly = ([bool]$FailuresOnly).ToString().ToLower() } }
    'terminate' { Need-Id; Invoke-Bridge POST "/launch/$Id/terminate" @{} 60 }
}
