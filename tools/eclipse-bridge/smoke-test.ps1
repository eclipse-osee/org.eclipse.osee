<#
Checks that the installed bridge enforces its rules. Starts no launches.
Usage (from repo root): tools\eclipse-bridge\smoke-test.ps1 [-Workspace <eclipse workspace>]
#>
param([string]$Workspace = $env:OSEE_BRIDGE_WORKSPACE)

$ErrorActionPreference = 'Stop'
$dir = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.osee-agent-bridge'
$live = @(Get-ChildItem $dir -Filter *.json -ErrorAction SilentlyContinue | ForEach-Object {
        $c = Get-Content $_.FullName -Raw | ConvertFrom-Json
        if (Get-Process -Id $c.pid -ErrorAction SilentlyContinue) { $c }
    } | Where-Object { -not $Workspace -or $_.workspace -ieq $Workspace })
if ($live.Count -ne 1) { throw "Expected one running bridge, found $($live.Count)" }
$base = "http://127.0.0.1:$($live[0].port)"
$auth = @{ Authorization = "Bearer $($live[0].token)" }

$cases = @(
    @{ n = 'no token';                     m = 'GET';  p = '/status';                                                              h = @{};   want = 401 }
    @{ n = 'status';                       m = 'GET';  p = '/status';                                                              h = $auth; want = 200 }
    @{ n = 'launch not allowlisted';       m = 'POST'; p = '/launch?name=foo';                                                     h = $auth; want = 403 }
    @{ n = 'override on non-JUnit config'; m = 'POST'; p = '/launch?name=OSEE_Application_Server_%5BPostGreSQL%5D&testClasses=a.B'; h = $auth; want = 400 }
    @{ n = 'class name injection';         m = 'POST'; p = '/launch?name=AtsIde_Integration_TestSuite&testClasses=a.B%20-Dx%3Dy'; h = $auth; want = 400 }
    @{ n = 'method name injection';        m = 'POST'; p = '/launch?name=AtsIde_Integration_TestSuite&testClasses=a.B&testMethod=x%20y'; h = $auth; want = 400 }
    @{ n = 'method without class';         m = 'POST'; p = '/launch?name=AtsIde_Integration_TestSuite&testMethod=x';             h = $auth; want = 400 }
    @{ n = 'bad build kind';               m = 'POST'; p = '/build?kind=bogus';                                                    h = $auth; want = 400 }
    @{ n = 'unknown launch id';            m = 'GET';  p = '/launch/99999';                                                        h = $auth; want = 404 }
    @{ n = 'unknown endpoint';             m = 'GET';  p = '/nope';                                                                h = $auth; want = 404 }
)
$failed = 0
foreach ($c in $cases) {
    try {
        $r = Invoke-WebRequest "$base$($c.p)" -Method $c.m -Headers $c.h -NoProxy -SkipHttpErrorCheck -TimeoutSec 30
        $got = [int]$r.StatusCode
        $body = [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
    } catch {
        $got = "no response ($($_.Exception.Message))"; $body = ''
    }
    $ok = $got -eq $c.want
    if (-not $ok) { $failed++ }
    '{0} {1,-30} want {2} got {3} {4}' -f ($(if ($ok) { 'PASS' } else { 'FAIL' })), $c.n, $c.want, $got, $body
}
$launches = (Invoke-WebRequest "$base/launches" -Headers $auth -NoProxy).Content | ConvertFrom-Json
"launches started by these checks: $($launches.launches.Count)"
if ($failed -or $launches.launches.Count) { exit 1 }
