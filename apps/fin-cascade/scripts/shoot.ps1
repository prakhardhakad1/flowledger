# Serve the repo root, take headless screenshots, and print console errors.
# Usage: powershell -File apps/fin-cascade/scripts/shoot.ps1 [-Port 8741]
param([int]$Port = 8741)
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$out = Join-Path $PSScriptRoot '..\docs\screenshots'
New-Item -ItemType Directory -Force $out | Out-Null
$py = 'C:\Users\prakhar\AppData\Local\Programs\Python\Python312\python.exe'
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$srv = Start-Process $py -ArgumentList '-m', 'http.server', $Port, '--bind', '127.0.0.1' -WorkingDirectory $root -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 1
$shots = @(
  @{ n = 'desktop-light'; q = 'theme=light'; w = 1366; h = 2300 },
  @{ n = 'desktop-dark'; q = 'theme=dark'; w = 1366; h = 2300 },
  @{ n = 'mobile-390'; q = 'w=390&h=3400&theme=light'; w = 600; h = 3400; page = 'scripts/frame.html' },
  @{ n = 'mobile-360'; q = 'w=360&h=1500&theme=dark'; w = 600; h = 1500; page = 'scripts/frame.html' }
)
try {
  foreach ($s in $shots) {
    $prof = Join-Path $env:TEMP "fc-prof-$($s.n)"
    $log = Join-Path $env:TEMP "fc-log-$($s.n).txt"
    & $chrome --headless=new --disable-gpu --hide-scrollbars --user-data-dir=$prof --window-size="$($s.w),$($s.h)" --virtual-time-budget=4000 --enable-logging=stderr --v=0 --screenshot="$out\$($s.n).png" "http://127.0.0.1:$Port/apps/fin-cascade/$(if ($s.page) { $s.page } else { 'index.html' })?$($s.q)" 2> $log | Out-Null
    $errs = Select-String -Path $log -Pattern 'CONSOLE|Uncaught|ERROR:.*(js|http)' | Where-Object { $_ -notmatch 'dbus|gpu|GPU|bluetooth|DevTools listening' }
    "$($s.n): console lines = $(@($errs).Count)"
    $errs | Select-Object -First 5 | ForEach-Object { $_.Line }
  }
} finally { Stop-Process -Id $srv.Id -Force }
