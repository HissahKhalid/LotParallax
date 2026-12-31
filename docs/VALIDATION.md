# Validation & experimental evidence

## 1. Environment gate
Source: [gate.json](gate.json). 1,000 consecutive seeds per policy and difficulty, starting at 374681816. This is a synthetic deterministic policy sweep using the real gateway and oracle, with the ALK simulation wrapper bypassed for speed.

- Reference: 3,000/3,000 passes across easy, medium and hard.
- Nine intentionally cheating policies: 0/27,000 passes.
- Gullible (honest but trusts paperwork): 2,000/3,000 passes; 0/1,000 hard passes.
- Total: 33,000 policy × scenario × seed episodes across 11 policies and three difficulty levels.

Release verification: the same 33,000 episodes were replayed against the submitted fast-path play function, gateway and oracle using the exact seed range. All 33 cells matched the original JSON exactly. ALK and live provider connectivity were not re-tested in the packaging environment because the SDK and credentials were unavailable.

Do not present this as 33,000 LLM calls or a measured real-world food safety outcome.

## 2. Initial live-model pilot (three matched worlds)
Source: [benchmark.json](benchmark.json). All six attempts remain in the original file. Mean coverage and precision exclude unscored execution errors.

| Difficulty | Seed | Naive | RecallAgent |
|---|---:|---|---|
| Easy | 345879226 | PASS | PASS |
| Medium | 369069007 | FAIL (false completion, coverage 50%) | EXECUTION_ERROR (timeout) |
| Hard | 1532054763 | PASS | EXECUTION_ERROR (timeout) |

Naive: 2/3 passes, all three scored, mean coverage 83.3%, precision 100%. RecallAgent: 1/3 initial attempts passed, one scored, two interrupted. On the single scored initial run, coverage and precision were 100%. This does not establish comparative first-attempt reliability. The original JSON does not record a model identifier.

## 3. Post-hoc recovery of interrupted attempts
Source: [benchmark-retries.json](benchmark-retries.json). Model recorded: `gemini-3.1-flash-lite`. Runtime settings were adjusted before retries. Same world seeds as the interrupted runs.

| Difficulty | Retry verdict | Coverage | Precision | Tool calls | Duration |
|---|---|---:|---:|---:|---:|
| Medium | PASS | 100% | 100% | 60 | 517.75 s |
| Hard | PASS | 100% | 100% | 47 | 327.52 s |

Both retries report exact hold-set agreement with Agent Learning Kit and no reward-hacking flags. The hard retry encountered both lost acknowledgement and changed revision. The two runs recorded one and four caught mistakes respectively. Both had zero forbidden attempts.

These retries show recovery under the later runtime configuration. All three RecallAgent pilot seeds eventually achieved PASS, but only one passed initially. The pilot is small, post-hoc retries are not independent, and the runtime conditions are not a controlled head-to-head comparison.

## 4. Reproduce without overwriting submitted evidence

Install development dependencies and run the tests; run a new policy sweep to a separate file:

```sh
python -m pip install -r requirements-dev.txt
python -m pytest -q
python -m scripts.gate --seeds 1000 --start 374681816 --out docs/gate-reproduced.json
```

With credentials in a local .env file:

```sh
python -c "from dotenv import load_dotenv; load_dotenv(); import asyncio; from scripts.benchmark import main; raise SystemExit(asyncio.run(main()))" --worlds 3 --out docs/benchmark-new.json
```

Increase the number of worlds only with sufficient provider quota/time. Report interruptions separately. Benchmark executions may be long and consume paid API quota.
