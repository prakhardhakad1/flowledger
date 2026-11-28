# Demo video script (target 2:40, hard limit 3:00)

Record at 1080p. Browser at the live URL. Dark theme for Agent Meter. Read VO at a calm pace.

| Time | Screen | Voice-over |
|---|---|---|
| 0:00-0:20 | Fin Cascade, preset "Solo designer". Drag the payout slider from 50,000 to 150,000. Buckets fill and spill. The proof badge stays green. | "Watch this. I drag one slider, and a freelancer's payout flows through tax, rent and savings. When a bucket fills, it spills to the next. And every paisa is accounted for." |
| 0:20-0:35 | Zoom on the proof badge: three numbers add up. | "Every run ends with a proof: what went out plus what is left equals what came in. This is FlowLedger." |
| 0:35-1:00 | Click Explain: read two steps. Switch to table view. | "Each step is explained in plain words. Nothing is hidden, and there is no float arithmetic anywhere. It is all BigInt." |
| 1:00-1:30 | Open Agent Meter. Press play at 10x. Pool meters rise, a pool hits its cap, the log says "downgraded to Standard". | "Same engine, different problem. Here AI tasks stream through a credit budget. When a pool hits its cap, work moves to a cheaper model instead of stopping." |
| 1:30-1:45 | Show the before/after panel and the spend chart. | "Against the same tasks without the governor, we finish more work and never overspend." |
| 1:45-2:10 | Terminal: `git diff core-v1 -- packages/core` prints nothing. Then `node docs/loc.mjs`. | "Both apps use one core. It is tagged core-v1, and this command shows it has not changed by a single line. The core is 543 lines. The two apps are 2,722." |
| 2:10-2:35 | Kiro IDE: `.kiro/specs/`, steering, hooks, `flow-auditor` agent. Then a flowledger_prove call in chat. | "Kiro built this spec first. Specs, steering rules, hooks that run tests on save, and a read-only auditor agent that calls our MCP server to prove any graph." |
| 2:35-2:50 | Budget Guard page. Then the landing page. | "There is also a Kiro Crew app, Budget Guard, with its own agent, skill and server. FlowLedger: exact money flows, with proof." |
| 2:50-3:00 | End card: repo URL and live URL. | "Open source, MIT. Try it live." |

## Tips
- Rehearse the first 20 seconds. The slider drag is the hook.
- If the hooks or agent do not run on your Kiro install, show the files instead and say so.
- Upload to YouTube as public or unlisted, then paste the link in Devpost.
