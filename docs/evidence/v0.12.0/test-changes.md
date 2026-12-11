# v0.12.0: changes to existing tests

No assertion of an existing test was removed. The changes below are the version (item 9 of the work order), one assertion about the prompt's parts that the plan's design contradicts, and additions to two test harnesses. The new tests are in `tests/v0.12.0.test.ts` and at the end of `tests/properties.test.ts`.

## Changed assertions

| File | Old | New | Why |
|---|---|---|---|
| `tests/v0.11.0.test.ts`, T4 ("the marker stays first; tagged parts in one order …") | `assert.equal(p.order.includes('protocol'), !k.execute \|\| !!k.team \|\| !!k.repair, …)` | `assert.ok(p.order.includes('protocol'), …)` | Every execute send now has a `<protocol>`: it says what belongs in `learned` (the work order puts the longer explanation of the field in the protocol, for a single worker and for a coordinator). In 0.11.3 a single worker's first send had none. |
| `tests/v0.11.0.test.ts`, the tag list `TAGS` | `['role', 'rules', 'task', 'manager_guidance', 'manager_direction', 'check_results', 'protocol', 'report_format']` | the same with `'project_map'` between `'check_results'` and `'protocol'` | The part order the same test checks now includes the new part. The kinds of send that test renders have an empty map, so the part does not appear in them; the list is kept true for when it does. |
| `tests/v0.11.0.test.ts`, "release: 0.11.3 is printed and installed" | version `0.11.3`, help `v0\.11\.3`, `install-0.11.3.sh`, `TARGET="0\.11\.3"`, usage `install-0\.11\.3\.sh`; old scripts checked absent: 0.10.2, 0.11.1, 0.11.2 | "release: 0.12.0 …": `0.12.0` in each place, `install-0.12.0.sh`; `install-0.11.3.sh` added to the scripts checked absent | The version. |
| `tests/v0.11.3.test.ts`, "F1: the install script: relays stopped, hold, …" | reads `docs/install/install-0.11.3.sh`, `TARGET="0\.11\.3"`, checks `install-0.11.2.sh` absent; `bash -n install-0.11.3.sh` | reads `install-0.12.0.sh`, `TARGET="0\.12\.0"`, checks `install-0.11.2.sh` and `install-0.11.3.sh` absent; `bash -n install-0.12.0.sh` | The script was renamed and its target changed; it is otherwise unchanged (compared line by line with the 0.11.3 script after the version was put back). |
| `tests/news-radar.test.ts:93`, `tests/phase3.test.ts:115`, `tests/v0.10.0.test.ts:620` | help matches `/v0\.11\.3/` | help matches `/v0\.12\.0/` | The version in the help line. |
| `tests/review-0.7.0.test.ts:467-468` | `install-0.11.3.sh`, `TARGET="0\.11\.3"` | `install-0.12.0.sh`, `TARGET="0\.12\.0"` | The script's name and target. |
| `tests/publish-clean.test.ts:73-75` | `install-0.11.3.sh`; usage `/^usage: bash install-0\.11\.3\.sh …/` | `install-0.12.0.sh`; usage `/^usage: bash install-0\.12\.0\.sh …/` | The script's name. |

## Harnesses (no assertion changed)

| File | Change | Why |
|---|---|---|
| `tests/cli-lab.ts` | The scripted `t3` adds `learned` to an execute reply when `FAKE_T3_LEARNED` holds JSON. Without it, replies are as before. | The CLI test of `map` needs a verified task that offered notes, through the real command line. |
| `tests/delivery-lab.ts` | `sendWork` takes an optional `extra` (more report fields). `instrument` hooks `learnMap` when the engine has it and records one more kind of crash point, "transaction that learns", just before the learning write. | Acceptance item 4: stops before and after the write that learns. On 0.11.3 there is no `learnMap`, so the hook does nothing there. `learnMap` is called only for a task with offers, so the other scenarios' points are unchanged. |
| `tests/delivery-crash.test.ts` | `drive` takes `learned` (offers per task and round); a scenario may declare the `map` it ends with; scenario c offers notes (the first round's offer is replaced by the repair's, T2 offers one); `invariants` compares the map with the declared one (each entry once, with its file's hash); `once` returns the map; `sweep` fails a stop (single or a pair) whose map after recovery differs from the map of the run with no stop. | Acceptance item 4. A scenario without `map` must end with an empty map, which every other scenario now checks too. |
| `tests/properties.test.ts` | A second property test is appended (seeded, `PROP_SEED` default 120120, `PROP_MAP_RUNS` sequences: 12 under `npm test`, 120 under `npm run test:property`); `symlinkSync` added to the imports. The first property test is unchanged. | Acceptance item 3. |

The recorded T3 replies in `tests/fixtures/` were not touched and their tests pass (acceptance item 6): they have no `learned`.
