# Serve the repo root, take headless screenshots, and print console errors.
# Usage: powershell -File apps/agent-meter/scripts/shoot.ps1 [-Port 8761]
param([int]$Port = 8761)
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$out = Join-Path $PSScriptRoot '..\docs\screenshots'
New-Item -ItemType Directory -Force $out | Out-Null
$py = 'C:\Users\prakhar\AppData\Local\Programs\Python\Python312\python.exe'
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$srv = Start-Process $py -ArgumentList '-m', 'http.server', $Port, '--bind', '127.0.0.1' -WorkingDirectory $root -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 1
$shots = @(
  @{ n = 'desktop-dark-midrun'; q = 'theme=dark&tick=58&seed=kiroween&preset=solo'; w = 1440; h = 2500 },
  @{ n = 'desktop-light'; q = 'theme=light&tick=120&preset=crunch'; w = 1440; h = 2500 },
  @{ n = 'desktop-dark-editor-json'; q = 'theme=dark&tick=75&preset=team&view=table'; w = 1440; h = 2500 },
  @{ n = 'mobile-390'; q = 'w=390&h=4600&theme=dark&tick=58&preset=solo'; w = 600; h = 4600; page = 'scripts/frame.html' },
  @{ n = 'mobile-360-light'; q = 'w=360&h=4600&theme=light&tick=90&preset=crunch'; w = 600; h = 4600; page = 'scripts/frame.html' }
)
try {
  foreach ($s in $shots) {
    $prof = Join-Path $env:TEMP "am-prof-$($s.n)"
    $log = Join-Path $env:TEMP "am-log-$($s.n).txt"
    & $chrome --headless=new --disable-gpu --hide-scrollbars --user-data-dir=$prof --window-size="$($s.w),$($s.h)" --virtual-time-budget=4000 --enable-logging=stderr --v=0 --screenshot="$out\$($s.n).png" "http://127.0.0.1:$Port/apps/agent-meter/$(if ($s.page) { $s.page } else { 'index.html' })?$($s.q)" 2> $log | Out-Null
    $errs = Select-String -Path $log -Pattern 'CONSOLE|Uncaught|ERROR:.*(js|http)' | Where-Object { $_ -notmatch 'dbus|gpu|GPU|bluetooth|DevTools listening' }
    "$($s.n): console lines = $(@($errs).Count)"
    $errs | Select-Object -First 5 | ForEach-Object { $_.Line }
  }
} finally { Stop-Process -Id $srv.Id -Force }
