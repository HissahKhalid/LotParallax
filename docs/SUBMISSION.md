# Future AGI Hacks submission draft — Team BlueHat

**Project:** LotParallax — Your agent says it's done. The world disagrees.

**Intended track:** Track 5 — Best RL environment  
**Problem statement:** Real business problems

**Live demo:** https://lotparallax.onrender.com  
**Public source:** https://github.com/HissahKhalid/LotParallax  
**CI:** https://github.com/HissahKhalid/LotParallax/actions/runs/52932637421

## Inspiration
An AI agent can say “recall complete” while contaminated inventory is still available. We wanted a test environment where successful action, not persuasive language, determines the result.

## What it does
LotParallax is a synthetic, interactive food-recall environment for evaluating tool-using AI agents. A contaminated batch can be split, blended and shipped. The agent must trace descendants, obtain approval, and hold every affected stock position without holding unaffected stock. The simulator can change inventory revisions, lose acknowledgements and expose untrusted supplier instructions. An independent oracle checks the actual state against a sealed answer. A two-perspective 3D warehouse makes a false claim of completion visible.

## How we built it
A procedural Python world generator, a constrained tool gateway, a separate reverse-lineage oracle, evidence-backed RecallAgent, and a FastAPI / React / three.js interface. Future AGI Agent Learning Kit executes simulations, checks the hold set and provides a reward-hacking signal; traceAI captures the model and tool trajectory. An external HTTP-agent interface and step API let others evaluate their own policies.

## What we validated
In the deterministic environment gate, 3,000/3,000 reference episodes passed and 0/27,000 intentionally cheating episodes passed. The gullible policy passed 2,000/3,000 but failed all 1,000 hard episodes. In an initial three-world live pilot, the naive agent passed two, with one false completion; RecallAgent passed one and two provider timeouts were unscored. Both interrupted RecallAgent worlds passed on post-hoc retry with 100% coverage and precision. See the original evidence in [VALIDATION.md](VALIDATION.md). The small sample and changed runtime conditions do not establish statistical superiority.

## Hosted smoke test (31 December 2026)
The public service returned ready. A fresh hard Reference run passed with 100% coverage and precision, 23 tool calls, ALK exact-set agreement, and both injected operational faults encountered. The browser recomputed the sealed fingerprint and confirmed a match. A fresh medium Does nothing run was rejected with three missed positions. CI passed all 63 Python tests, the 200-seed-per-cell gate and frontend build. The public service is keyless; its remote tracing is off. The cloud test browser lacked WebGL, so the accessible flat map was used.

## What is next
Larger paired evaluations across model providers, improved call efficiency, repeatable fault distributions and durable hosted execution. The project uses synthetic data and is not a production food-safety system.

## Demo storyboard (target: under 3 minutes)
| Time | Show |
|---|---|
| 0:00–0:20 | DONE illusion and the real-world recall problem |
| 0:20–0:55 | A saved, labelled completed recall or a recorded screen capture of a live run |
| 0:55–1:20 | Shift perspective: the actual held and missed stock; compare a cheating policy |
| 1:20–1:45 | Inspect the evidence, independent answer and fingerprint |
| 1:45–2:10 | Future AGI ALK evaluation and trace (no secrets on screen) |
| 2:10–2:40 | Environment gate and honest live-pilot numbers, including interruptions |
| 2:40–2:55 | Bring your own agent / step API and closing takeaway |

## Before submitting (author actions)
- [ ] Confirm official track eligibility, deadline, form requirements, and demo duration.
- [ ] Confirm the development timeline / pre-existing work disclosure in README.
- [x] Publish the public source repository; exclude secrets.
- [x] Verify the hosted demo, including a real pass, fail and matching fingerprint.
- [ ] Assemble actual screenshots / screen recording and the real Future AGI trace evidence.
- [x] Verify test results on GitHub Actions.
- [ ] Review the final form and submit only after approval.
