# v0.12.1: changes to existing tests

No assertion of an existing test was removed. The changes below are the version (item 6 of the work order) and one assertion about the files `new` puts in `prompts/`, which the new template and folder change. The new tests are in `tests/v0.12.1.test.ts` (15 tests). The 0.11.0 direction-form tests pass unchanged; their file changed only in the two tests named below.

## Changed assertions

| File | Old | New | Why |
|---|---|---|---|
| `tests/v0.11.0.test.ts`, T1 ("new and refresh copy the five templates …") | title "the five templates"; `names` = the four direction forms and `goal.md`; `assert.deepEqual(readdirSync(join(m, 'prompts')).sort(), names)` | title "the six templates"; `names` gains `skill.md`; `assert.deepEqual(readdirSync(join(m, 'prompts')).sort(), [...names, 'skills'].sort())` | S5: `new` delivers the skill form like the other templates, and creates `prompts/skills/` for the manager's skills. Every template is still compared with the package's text, and the `.before-refresh` assertions are unchanged. |
| `tests/v0.11.0.test.ts`, "release: 0.12.0 is printed and installed" | version `0.12.0`, help `v0\.12\.0`, `install-0.12.0.sh`, `TARGET="0\.12\.0"`, usage `install-0\.12\.0\.sh`; old scripts checked absent: 0.10.2, 0.11.1, 0.11.2, 0.11.3 | "release: 0.12.1 …": `0.12.1` in each place, `install-0.12.1.sh`; `install-0.12.0.sh` added to the scripts checked absent | The version. |
| `tests/v0.11.3.test.ts`, "F1: the install script …" (lines 153-154, 177) | reads `docs/install/install-0.12.0.sh`, `TARGET="0\.12\.0"`; `bash -n install-0.12.0.sh` | reads `install-0.12.1.sh`, `TARGET="0\.12\.1"`; `bash -n install-0.12.1.sh` | The script was renamed and its target changed; it is otherwise unchanged (`diff` with the 0.12.0 script: lines 2, 3, 13 and 14, its name and version only). |
| `tests/review-0.7.0.test.ts:467-468` | `install-0.12.0.sh`, `TARGET="0\.12\.0"` | `install-0.12.1.sh`, `TARGET="0\.12\.1"` | The script's name and target. |
| `tests/publish-clean.test.ts:73-75` | `install-0.12.0.sh`; usage `/^usage: bash install-0\.12\.0\.sh …/` | `install-0.12.1.sh`; usage `/^usage: bash install-0\.12\.1\.sh …/` | The script's name. |
| `tests/news-radar.test.ts:93`, `tests/phase3.test.ts:115`, `tests/v0.10.0.test.ts:620` | help matches `/v0\.12\.0/` | help matches `/v0\.12\.1/` | The version in the help line. |

## Not a test, read by one

`docs/expertise/engine.json` names `docs/install/install-0.12.1.sh` instead of `install-0.12.0.sh` (its M7 test fails when a file it names is gone), and gains the area "skills for the agents".

## Found by a mutant and added

`S3: an amendment keeps the approved texts of the tasks already in the plan; only the tasks it adds carry the file as it is now`. Mutant 13 (an amendment reads the approved tasks' skills from disk again) survived the first batch: no test sent an approved task after an amendment made with an edited file. The test fails on 0.12.0 (`01-red-S3-amendment.log`) and catches the mutant in the final batch.
