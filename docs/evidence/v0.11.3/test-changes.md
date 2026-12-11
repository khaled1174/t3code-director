# Tests changed for 0.11.3

Every changed assertion of an existing test, old and new, and why. No test was removed, skipped or weakened apart from the F4 change below, which the plan asks for. New tests are in `tests/v0.11.3.test.ts` (15), one more in `tests/v0.11.0.test.ts` (F4), and one more crash-sweep scenario in `tests/delivery-crash.test.ts` (g).

## 1. The version number in the help line (three files, one assertion each)

| File | Old | New |
|---|---|---|
| `tests/news-radar.test.ts` | `assert.match(l.director('help').stdout, /v0\.11\.2/)` | `/v0\.11\.3/` |
| `tests/phase3.test.ts` | the same | `/v0\.11\.3/` |
| `tests/v0.10.0.test.ts` | the same | `/v0\.11\.3/` |

Why: the help line prints the new version.

## 2. The release test, `tests/v0.11.0.test.ts`

| Old | New |
|---|---|
| test name `release: 0.11.2 is printed and installed` | `release: 0.11.3 is printed and installed` |
| `package.json` version `'0.11.2'`; help starts `Project Director v0\.11\.2 ` | `'0.11.3'`; `Project Director v0\.11\.3 ` |
| reads `docs/install/install-0.11.2.sh`; `TARGET="0.11.2"`; usage `bash install-0\.11\.2\.sh …` | reads `docs/install/install-0.11.3.sh`; `TARGET="0.11.3"`; usage `bash install-0\.11\.3\.sh …` |
| neither `install-0.10.2.sh` nor `install-0.11.1.sh` is kept beside it | neither `install-0.10.2.sh`, `install-0.11.1.sh` nor `install-0.11.2.sh` is kept beside it |

Why: the new version and the renamed script; the old script is replaced, not kept.

## 3. The install script test, `tests/review-0.7.0.test.ts` (D2)

| Old | New |
|---|---|
| reads `docs/install/install-0.11.2.sh` (and says so in its message); `TARGET="0.11.2"` | reads `docs/install/install-0.11.3.sh`; `TARGET="0.11.3"` |

Why: the renamed script. Its other assertions (the order of the five steps, `HERE="${PD_HERE:-`, the comparison of `skills`, the check's refusals) are unchanged and pass: the step headers it looks for are kept, `== 6. Refresh the managers` included.

## 4. The publication test, `tests/publish-clean.test.ts`

| Old | New |
|---|---|
| `install-0.11.2.sh` (path and message); usage `/^usage: bash install-0\.11\.2\.sh PACKAGE_FOLDER \[MANAGER_FOLDER \.\.\.\]/` | `install-0.11.3.sh`; usage `/^usage: bash install-0\.11\.3\.sh PACKAGE_FOLDER \[MANAGER_FOLDER \.\.\.\]/` |

Why: the renamed script. The scanner and its rules are unchanged; the new documents (`docs/notify-channels.md` with `<your-topic>` unquoted, the guide's examples) pass it.

## 5. F4: what the review carries, `tests/v0.11.0.test.ts`

In `T3: the review carries the director's own results on this source hash: …`:

| Old | New |
|---|---|
| `assert.match(p.check_results, /# pass 7\s*$/, 'the last lines, with the totals, survive')` | `assert.match(stdoutEnd(p.check_results), /# pass 7\s*$/, 'the last lines of stdout, with the totals, survive')` |

`stdoutEnd` (new, beside the file's other helpers) returns the stdout part of the first check's section: the text between `stdout (end):` and `stderr (end):` when the check wrote to both streams, its whole output otherwise.

Why: the old assertion required the totals to be the last text of the whole section. A check whose Node writes a warning to stderr (with `NODE_USE_ENV_PROXY=1` and a proxy set, this Node writes `[UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental`) rightly has that warning after the totals, because `checkOutput` keeps the end of both streams. On untouched 0.11.2 the old assertion fails with the variable set and passes without it; the new one passes both ways on the same untouched engine (`04-red-F4.log`).

Added beside it: `T3: a warning on stderr does not hide the totals: both are in the section, the totals at the end of the stdout part`.

## 6. The crash lab, `tests/delivery-lab.ts` and `tests/delivery-crash.test.ts`

No assertion changed. The scripted `gh` refuses `pr edit` while `$LAB_GH_DIR/edit-refusals` holds a number above zero, counting it down; `refuseEdits(root, n)` sets it. The sweep has a seventh scenario, g (scenario d with the first description update refused, then `deliver`), checked by the same invariants as the others. It runs under `npm run test:crash`, and is skipped by `npm test` like scenarios b to f.

## 7. The tests of 0.11.0 for one and four checks

Unchanged, and they pass: `T3: the review carries …` (apart from the F4 change above) and `T3: bounded in total with many loud checks: every check named, each share capped`, including its assertion that three checks of 90000 characters each give a report of at most 6000 characters.
