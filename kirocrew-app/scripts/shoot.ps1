# Serve the app folder, take headless screenshots, print console lines.
param([int]$Port = 8771)
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
$out = Join-Path $root 'docs'
$py = 'C:\Users\prakhar\AppData\Local\Programs\Python\Python312\python.exe'
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$srv = Start-Process $py -ArgumentList '-m', 'http.server', $Port, '--bind', '127.0.0.1' -WorkingDirectory $root -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 1
$spent = [uri]::EscapeDataString('{"premium":"17","cheap":"18.5","evals":"1","planner_llm":"2"}')
$shots = @(
  @{ n = 'guard-dark'; q = "theme=dark&spent=$spent"; w = 1280; h = 1500 },
  @{ n = 'guard-light'; q = "theme=light&spent=$spent"; w = 1280; h = 1500 },
  @{ n = 'guard-narrow'; q = "theme=dark&spent=$spent"; w = 500; h = 2200 }
)
try {
  foreach ($s in $shots) {
    $log = Join-Path $env:TEMP "bg-log-$($s.n).txt"
    & $chrome --headless=new --disable-gpu --hide-scrollbars --user-data-dir="$env:TEMP\bg-prof-$($s.n)" --window-size="$($s.w),$($s.h)" --virtual-time-budget=4000 --enable-logging=stderr --v=0 --screenshot="$out\$($s.n).png" "http://127.0.0.1:$Port/ui/guard.html?$($s.q)" 2> $log | Out-Null
    $errs = Select-String -Path $log -Pattern 'CONSOLE|Uncaught|ERROR:.*(js|http)' | Where-Object { $_ -notmatch 'dbus|gpu|GPU|bluetooth|DevTools listening' }
    "$($s.n): console lines = $(@($errs).Count)"
    $errs | Select-Object -First 5 | ForEach-Object { $_.Line }
  }
} finally { Stop-Process -Id $srv.Id -Force }
