# v0.12.3: assertions of earlier tests that changed, old and new, and why

Every change below follows from the plan (`docs/PLAN-0.12.3.md`), part A or E, or from the lab gaining what part A needs. No test was deleted; no assertion was weakened to make the suite pass.

## Superseded by the plan (part A)

1. **`tests/v0.12.2.test.ts`, "A: a recorded pull request with no base is looked up at the next deliver"** (PLAN-0.12.2 A: "looked up once, at the next explicit deliver"; PLAN-0.12.3 R2 and A3 supersede it).
   - Old: for a request retargeted to `staging`, after the block `pr.base` stays `undefined`. New: `pr.base` is `'staging'`, the base as read (the record keeps what the engine read).
   - Old: for a request to `main`, a second `deliver` does not look it up again (`views === before + 1`, "not looked up again once written"). New: every `deliver` reads it (`views === before + 2`).
   - Kept: a relay step with nothing to write does not look (`views === before`), and the first `deliver` blocks for `staging` and writes `main`.
2. **`tests/v0.12.2.test.ts`, "A: a gh that does not give baseRefName: adopted as today, no base written"** (PLAN-0.12.2's choice; PLAN-0.12.3 R7 and A4, "Base not given", replace it). Renamed "A: a gh that does not give baseRefName: not adopted (v0.12.3: pr_unverified), nothing written".
   - Old: not blocked, `st.pr` is the planted request, `pr.base` undefined. New: blocked `pr_unverified`, `st.pr` null, nothing on record, the planted request's body untouched.

## Changed because the engine now reads the request (part A)

3. **`tests/v0.10.0.test.ts`, the scripted `gh` (`FAKE_GH`).** New: `pr view <URL>` answers an open request with `baseRefName` (`FAKE_GH_BASE`, default `main`); `exists` mode also gives `baseRefName: 'main'`. Old: `pr view` of a URL was "no pull requests found" (exit 1), and `exists` gave no base. Why: the engine reads the recorded request by its address before every write and at every deliver (A2, A3); without an answer every write would be "could not be read". A request found by the branch whose base gh does not give is no longer adopted (A4), so the stand-in gives the base as a current gh does. The modes that test refusals (`createfail`, `authfail`, `missing`, `merged`, `fork`) are unchanged.
4. **`tests/v0.10.0.test.ts`, "D8 (red): mode pr: at completion the branch is pushed … one pull request is opened".**
   - Old: three `deliver` calls ask gh nothing more (`gh.calls().length === n`). New: the calls after `n` are exactly three `pr view <the request's URL>` (one reading per deliver, A3), nothing else.
5. **`tests/v0.10.0.test.ts`, "D8: only an open pull request of this repository is adopted".** `findPr` takes the plan's base and judges what it finds as `readPr` does.
   - Old: `findPr(project, 'feat/x', null)` deep-equals `{ url, base: null }`. New: `findPr(project, 'feat/x', null, 'main')` deep-equals `{ kind: 'approved', url, base: 'main' }`; one assertion added: with the plan's base `staging` its `kind` is `'base'`. The three `null` cases (merged, fork, none) pass `'main'` and are unchanged.
6. **`tests/delivery-crash.test.ts`, the invariant on the far side.**
   - Old: `open = prs(x.root).filter(r => r.head === rec.branch)` (every request of the branch, which were all open in the scenarios of 0.12.2). New: only the open ones (`&& r.state === 'OPEN'`): in the new scenarios a closed or merged request is history, and one open request must remain. For scenarios a to g and the deliver path the two are the same set.
   - Added: no request that stopped being open was written to after (`body-at-close`, kept by the lab when it closes or merges one). Two scenarios added (h, i).

## The lab (not assertions)

7. **`tests/delivery-lab.ts`, the scripted `gh`:** `pr view` reads one request by its URL in any state and gives `headRefOid` (the remote branch's commit, or the commit a merged request was merged at); `old-gh` leaves the base out of readings by URL too; `view-refusals` makes readings by URL fail. New helpers: `setBase`, `closePr`, `reopenPr`, `mergePr`, `refuseViews`, `noHeadOid` (the head of a request left empty, as a gh that does not report it); `prs()` gives `bodyAtClose`.

## The release (part E): the version-holding test files

8. `tests/news-radar.test.ts`, `tests/phase3.test.ts`, `tests/v0.10.0.test.ts`: the help line `/v0\.12\.2/` → `/v0\.12\.3/`.
9. `tests/v0.11.0.test.ts`: "release: 0.12.2 is printed and installed" → "release: 0.12.3 …"; `version === '0.12.2'` → `'0.12.3'`; the help line, `install-0.12.2.sh` → `install-0.12.3.sh`, `TARGET="0.12.2"` → `"0.12.3"`; `install-0.12.2.sh` added to the scripts that must not be kept beside the new one.
10. `tests/v0.11.3.test.ts`: `install-0.12.2.sh` → `install-0.12.3.sh` (two places), `TARGET` likewise; `install-0.12.2.sh` added to the replaced scripts.
11. `tests/publish-clean.test.ts` and `tests/review-0.7.0.test.ts`: the install script's name and `TARGET` likewise.

## Second verification (the lead)

No assertion of an existing test was changed. Two tests were added to `tests/v0.12.3.test.ts`, marked `(lead)` in their names, for three mutants that survived (`mutation.md`, second table): a failed reading with nothing owed (shown, not a try, cleared by a good reading), and the version at the first write outside the lease.

