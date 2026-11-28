# Browser smoke test: serves the repo, runs scripts/smoke.html in headless Chrome, and saves a screenshot
# of the PASS/FAIL list to docs/smoke.png (headless --dump-dom is unreliable here). Kills Chrome after 60 s.
param([int]$Port = 8742, [int]$N = 99)
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$py = 'C:\Users\prakhar\AppData\Local\Programs\Python\Python312\python.exe'
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$srv = Start-Process $py -ArgumentList '-m', 'http.server', $Port, '--bind', '127.0.0.1' -WorkingDirectory $root -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 1
$prof = Join-Path $env:TEMP "fc-prof-smoke$Port"
$png = Join-Path $PSScriptRoot '..\docs\smoke.png'
try {
  $c = Start-Process $chrome -ArgumentList '--headless=new', '--disable-gpu', "--user-data-dir=$prof", '--window-size=1300,1500', '--virtual-time-budget=40000', "--screenshot=$png", "http://127.0.0.1:$Port/apps/fin-cascade/scripts/smoke.html?n=$N" -PassThru -WindowStyle Hidden
  if (-not $c.WaitForExit(90000)) {
    'chrome timed out'
    Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape($prof) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  }
} finally { Stop-Process -Id $srv.Id -Force }

