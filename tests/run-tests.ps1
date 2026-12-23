# Runs the self-tests from the command line, in a hidden Edge (or Chrome) window.
#   powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1
# Starts the local server if it isn't running yet. Exit code 0 = all passed.

# -Only store,dates runs just those files (tests/<name>.test.js).

param([int]$Port = 5500, [string]$Only = '')
$root = Split-Path $PSScriptRoot -Parent
$url = "http://localhost:$Port/tests/"
if ($Only) { $url += "?only=$Only" }

# 1. Make sure the app's server is up
$server = $null
try { Invoke-WebRequest "http://localhost:$Port/" -UseBasicParsing -TimeoutSec 2 | Out-Null }
catch {
  Write-Host "Starting the local server..."
  $server = Start-Process powershell -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$root\serve.ps1`" -Port $Port" -WindowStyle Hidden -PassThru
  Start-Sleep -Seconds 2
}

# 2. Find a Chromium browser
$browser = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { Write-Host "No Edge or Chrome found. Open $url in any browser instead."; exit 2 }

# 3. Load the test page headless and read the finished page
$profileDir = Join-Path $env:TEMP ("habit-tracker-tests-profile" + ($Only -replace '\W', '-'))
$html = & $browser --headless=new --disable-gpu --no-first-run --user-data-dir="$profileDir" --virtual-time-budget=15000 --dump-dom $url 2>$null | Out-String

if ($server) { Stop-Process -Id $server.Id -ErrorAction SilentlyContinue }

if ($html -match 'data-result="(\w+)"[^>]*data-counts="([\d/]+)"') {
  $result = $Matches[1]; $counts = $Matches[2]
  # Print every failing test with its message
  [regex]::Matches($html, '<li class="fail">(.*?)</li>', 'Singleline') | ForEach-Object {
    $text = $_.Groups[1].Value -replace '<[^>]+>', ' ' -replace '&quot;', '"' -replace '&lt;', '<' -replace '&gt;', '>' -replace '&amp;', '&'
    Write-Host ("  FAIL " + ($text -replace '\s+', ' ').Trim()) -ForegroundColor Red
  }
  if ($result -eq 'pass') { Write-Host "All tests passed ($counts)" -ForegroundColor Green; exit 0 }
  Write-Host "Some tests failed ($counts passed)" -ForegroundColor Red; exit 1
}
Write-Host "Couldn't read the test results. Open $url in a browser to see what happened."
exit 2
