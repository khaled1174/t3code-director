# v0.12.2: changes to existing tests

No test was removed or skipped. The new tests are in `tests/v0.12.2.test.ts`. The changes below are each an assertion about a behaviour this version changes on purpose, or the version.

## Changed assertions

| File | Old | New | Why |
|---|---|---|---|
| `tests/v0.10.0.test.ts`, "D8: only an open pull request of this repository is adopted …" | `assert.equal(G.findPr(…), 'https://github.com/acme/demo/pull/7')` | `assert.deepEqual(G.findPr(…), { url: 'https://github.com/acme/demo/pull/7', base: null })` | A: `findPr` returns the request with its base. That test's stand-in gives no `baseRefName`, so the base is unknown (`null`); the other three cases (merged, fork, none) are unchanged and still `null`. |
| `tests/v0.11.3.test.ts`, "F1: the install script …" | reads `install-0.12.1.sh`, `TARGET="0\.12\.1"`; `at("trap 'release_hold' EXIT")`; `bash -n install-0.12.1.sh` | reads `install-0.12.2.sh`, `TARGET="0\.12\.2"`; `at("trap 'unmark_upgrading; release_hold' EXIT")`; `bash -n install-0.12.2.sh` | B: the script was renamed, and its exit trap now removes the upgrade mark before it lets go of the records (the plan's order: mark removed, then release). Every other assertion of that test (the hold's order, descriptor 3, bash 3.2) is unchanged and passes. |
| `tests/v0.11.0.test.ts`, "release: 0.12.1 is printed and installed" | version `0.12.1`, help `v0\.12\.1`, `install-0.12.1.sh`, `TARGET="0\.12\.1"`, usage `install-0\.12\.1\.sh`; old scripts checked absent up to 0.12.0 | "release: 0.12.2 …": `0.12.2` in each place; `install-0.12.1.sh` added to the scripts checked absent | The version. |
| `tests/review-0.7.0.test.ts:467-468` | `install-0.12.1.sh`, `TARGET="0\.12\.1"` | `install-0.12.2.sh`, `TARGET="0\.12\.2"` | The script's name and target. |
| `tests/publish-clean.test.ts:73-75` | `install-0.12.1.sh`; usage `/^usage: bash install-0\.12\.1\.sh …/` | `install-0.12.2.sh`; usage `/^usage: bash install-0\.12\.2\.sh …/` | The script's name. |
| `tests/news-radar.test.ts:93`, `tests/phase3.test.ts:115`, `tests/v0.10.0.test.ts:620` | help matches `/v0\.12\.1/` | help matches `/v0\.12\.2/` | The version in the help line. |

No existing test read the words "this Mac" (searched `tests/` for "Mac"); the new test "B2: the install script …" checks that the script says "this machine" and not "this Mac".
| `tests/v0.12.0.test.ts`, "A1: ./director map lists the entries …" | `status --json` `.map` deep-equals `{ entries: 2, gone: 1, changed: 1 }` | `{ entries: 2, gone: 1, changed: 1, unknown: 0 }` | C3: the counts gain `unknown` (a file the engine could not compare), counted apart from `changed`. The two entries of that test are judged as before (one changed, one gone). |
| `tests/properties.test.ts`, "property: the map learns only from verified work …" | one workspace; a part may name only paths that are in the project folder at that moment; exercised when learned, parts, changed, rejected or removed, dropped are all above zero | a second authorized workspace (`wt`) with its own executor and reviewer; the work of each task, and each file change, goes to one of the two at random; a part may name only paths in the folder of the session it is sent to; an entry's `learnedIn` is absent or the worktree; exercised also requires at least one entry learned in the worktree | C1, as the plan asks ("the map property test gains a second workspace"). The generated sequences differ from 0.12.1's because the operations gained a field; the seed is unchanged. On an untouched 0.12.1 it fails (`01-red-C1-property.log`: a path sent to the worktree's reviewer while absent there). |
| `tests/v0.11.3.test.ts`, "F3: a refused description update is told, not recorded as done …" | `prBodyBehind` deep-equals `{ head, describes, editFailed: true }` | `{ head, describes, editFailed: true, tries: 1, nextTry }` (and `nextTry` is a time) | D: `deliveryStatus().prBodyBehind` keeps its name and its three fields with their meaning; it gains `tries` (refused tries of the text now due) and `nextTry` (when a delivery step tries again; absent once six were refused). The report line that test reads still begins "وصف طلب الدمج لم يُحدَّث للتثبيت … (فشل gh pr edit)". The other two F3 tests pass unchanged: their texts do not change between tries, so "once per head" and "once per text" give the same counts there. |
| `tests/review-0.6.2.test.ts`, "17: the repair prompt names every failed check, however long their output" | `assert.ok(r.length <= 6000)` | `assert.ok(r.length - r.split('\n')[0].length - 1 <= 6000)` | E: `failedChecksReport` follows the layout of `checkResultsReport` (0.11.3): the first line names every failed check and is not counted in `max`, which bounds the sections. The other assertions of that test (all five named on the first line, each reason present, the TIMEOUT form, the engine's repair prompt) pass unchanged. |
| `tests/review-protocol.test.ts`, "an executor response is bounded and sanitized before it reaches a reviewer" | `c.executorResponse.length` is 20 (of 40 sent) | 21: the twenty kept, then one item whose `finding` is `20 more responses` | E: the responses past the twentieth were dropped without a word to the reviewer; now the last item says how many were left out. The bound on each field (600 characters of evidence, unknown fields removed, an unknown verdict as `unspecified`) is unchanged and still asserted. |

## Not an assertion, read by tests

- `tests/delivery-lab.ts`: the scripted `gh` gives `baseRefName` (the base the request was opened with) in `pr view`, and leaves it out while `$LAB_GH_DIR/old-gh` exists; `plantPr` puts on the far side a request someone else opened; `oldGh` switches the field off and on. Every crash scenario uses this `gh`, so its adoption path now sees a base.
- `docs/expertise/engine.json` names `docs/install/install-0.12.2.sh` instead of `install-0.12.1.sh` (its M7 test fails when a file it names is gone) and gains the entries of this version.

No test was removed or skipped.

## Second verification (the lead)

- `tests/v0.12.2.test.ts`, helper `packageCopy().setVersion`: a version is now written beside package.json and renamed over it. Before, it was written in place, and under load the relay of `B1: a relay running the old code ends...` could read half a file and end with "the package is being replaced" where the test expects "was upgraded from ... to 9.9.9". No assertion changed.
- Five tests added (marked `(lead)` in their names), one per mutant that survived: see `mutation.md`.
- `B2: .upgrading naming a live process refuses...` gained two assertions for the mark's age (older than thirty minutes: ignored although its pid is alive; one minute old: refuses).

