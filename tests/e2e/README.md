# e2e browser check

Run from the repo root: `node tests/e2e/run.mjs`

Serves the repo on 127.0.0.1 (random port), loads Fin Cascade, Agent Meter and the Budget Guard page in headless Chrome or Edge (`--dump-dom`), and checks the proof text. Exit code 0 = pass. Set `BROWSER=<path>` to pick another browser. No dependencies.
