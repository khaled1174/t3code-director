# Design 0.13.2 — no stop outlives its cause

The plan is `docs/PLAN-0.13.2.md` (A to D, "Seen by the review and left", "Not in this version", Release, Method). This file records how the
build meets it, the two tables the Method asks for before the fixes (the remedy table of A.2 and the run table of B.1), the departures with
their reasons, and the questions for the lead. Both tables were written here, and generated as tests from a table in
`tests/v0.13.2.test.ts` (one test per row), before any change to `src/`; their first run on an untouched 0.13.1 is
`docs/evidence/v0.13.2/01-red-A.log` and `01-red-B.log`.

## What was built

| File | What |
|---|---|
| `src/director.ts` | A.1: in `publish`, `delivered` with a task open goes on to the clearing of a standing stop (`if(!observe)return 'done'`). A.4: the same cause with other facts is told by `deliveryBlock` (which writes nothing for the same facts); `keepStop` removed; a task held by the stop takes the stop's new sentence. A.2 (found by the table): `deliver` on an abandoned plan clears `abandoned_work` once the tree is clean. B.1: `runs()` by the run table. B.2: `freeStep()`, named first in `runsSaid` with no run left. B.3: shortage episodes (`runs-short` record, notice `runs-short:<first hash>:<n>`, `shortEnds`, `shortOver`, `ownerNoticeEnded`; `stale` marks a manager's notice of an ended episode `ended`). B.4: `accept` and `unacceptable` take a task at `run_limit`; `runsSaid`'s third exit too. D.1: `UNREAD_KEPT` (50) |
| `src/cli.ts` | B.2: the report's run line names the step that spends no run. B.3: `tellOwner` checks each notice when it hands it over. B.4: the exit of `run_limit` offers `accept` when the finding is acceptable. C.4: `refresh --check --json`; refresh says how many paths it wrote, or that it touched none. C.5: the report's relay line names the commands that start it. Version 0.13.2 |
| `src/furnish.ts` | C.1: an op only for what changes (`place`, the constraints, the record, the command); a `director` whose text is right and whose mode is not gets a mode-only op. C.2: `writable()`; a read-only file to replace, or a folder to write in, is a conflict. C.3: `beside()`; every text written beside, then renamed in 0.13.1's order; a failed write removes what was written beside; a replaced file keeps its mode. `pending()` reads the same ops |
| `docs/install/install-0.13.2.sh` (replaces `install-0.13.1.sh`) | C.4: `check` (refresh --check --json by path; exit code and JSON; standard error shown, never parsed); step 6 runs the installed package's `src/cli.ts refresh` by path. C.5: what restarts a relay (the manager's next `collect`; not `report` or `brief`) and a watch (as it ran, with its options), said at the moment it is stopped and after. Release: a missing patch is named, with where patches are delivered |
| `skills/director-verify/SKILL.md`, `skills/director-run/SKILL.md` | D.2: a task verified by its checks alone (`docs/evidence/v0.13.2/sentences.md`) |
| `templates/manager/guides/stops.md`, `templates/manager/tool-docs.md` | B.2, B.3; a section "Refresh, delivery stops and the run limit (v0.13.2)" |
| `tests/v0.13.2.test.ts` (new) | the findings (A1 ×3, A4, A5, B1 ×2, B2, B3 ×2, B4, C1, C2, C3 ×2, C4 ×5, C5 ×3, D1, D2 ×2: 26), the remedy table (72 rows, R01 to R72) and the run table (60 rows, B01r to B30c) |
| `tests/properties.test.ts` | A.3: the gate property's remedies, a stop built and remedied with a task open, its liveness statements (the oracle is the test's model), a time of its own for every step. B.5: the engine's property gains runs spent elsewhere, `spend`, the owner told; one notice per episode |
| earlier tests | `docs/evidence/v0.13.2/test-changes.md` |
| `docs/evidence/v0.13.2/` | red logs, `sentences.md`, `test-changes.md`, `mutation.md` |
| `docs/expertise/engine.json`, `README.md`, `package.json`, `package-lock.json` | the release |

## A.2. The remedy table

Every delivery stop, by every remedy that removes its cause, by the state of the work: **review** (a task reported and waiting for its
review, the review held), **send** (a task ready to send, its send held), **none** (no task open). The test of a row: the stop is made in
that state; the remedy is applied; one `./director deliver`; then no stop stands (or only the stop the new world calls for, named in
"after"); with a task open the engine's trace shows no `git push`, `gh pr create` or `gh pr edit` and the far side is as it was; the held
send is given back once (`delivery_released` names the task once) and goes out exactly once (one attempt of its kind after the next step).
A cell marked "—" cannot arise, for the reason given; its row is generated too and skipped with that reason, so it is counted and seen.

How each stop is made. Reading stops: the director's request #1 to `main` is open at T1's commit; the cause is applied (retarget to
`staging`, close, merge, a foreign push, a gh that leaves out `baseRefName`, a push URL to another repository, gh signed out); for
**none** a `deliver` (or, with later work, the completion of T2) reads it; for **send** the next task is added and its send is held; for
**review** the next task is sent and reported, then `deliver` reads it and the review is held. "Later work": verified work committed past
the request's head and not pushed (T2 settled while T3 is open, or the stop raised at T2's completion). Local stops as in 0.13.1's C3.

| # | Stop | Remedy (the owner's act) | review | send | none | After |
|---|---|---|---|---|---|---|
| 1 | `pr_base` | retarget to the plan's base | R01 | R02 | R03 | — |
| 2 | `pr_base` | retarget, then merge at the engine's head | R04 | R05 | R06 | — |
| 3 | `pr_base` | retarget, then merge, with later work | R07 | R08 | R09 | none: `pr_merged` (the later work is pushed; its own remedy is row 9) |
| 4 | `pr_base` | close it, another request from the branch | R10 | R11 | R12 | — |
| 5 | `pr_closed` | reopen | R13 | R14 | R15 | — |
| 6 | `pr_closed` | reopen, then merge at the engine's head | R16 | R17 | R18 | — |
| 7 | `pr_closed` | reopen, then merge, with later work | R19 | R20 | R21 | none: `pr_merged` |
| 8 | `pr_closed` | another request from the branch | R22 | R23 | R24 | — |
| 9 | `pr_merged` | another request from the branch | — raised only at completion: a merge with later work read with a task open is the judgement `merged`, no stop; the task added after it is held at its send | R26 | R27 | — |
| 10 | `pr_branch` | put the branch back | R28 | R29 | R30 | — |
| 11 | `pr_unverified` | a current gh | R31 | R32 | R33 | — |
| 12 | `push_destination` | the push destination put right | R34 | R35 | R36 | — |
| 13 | `gh_unavailable` | gh signed in | — never raised with a task open (a failed reading proves nothing); it stands from completion, and then the next send is held | R38 | R39 | — |
| 14 | `preflight` | a clean tree (an identity, the base, the remote) | — raised only at the first send, before the branch exists | R41 | — same | — |
| 15 | `branch_failed` | what made `git switch -c` fail, removed | — as 14 | R44 | — as 14 | — |
| 16 | `head_moved` | the branch put back | R46 | R47 | R48 | — |
| 17 | `commit_failed` | the hook fixed | — raised when a settled task is committed, in the step where it settles: the next task's send is the one held | R50 | R51 | — |
| 18 | `secret` | the file moved out | — as 17 | R53 | R54 | — |
| 19 | `hook_changed_files` | the files the hook left, settled | — as 17 | R56 | R57 | — |
| 20 | `unattributed` | the files no task owns, moved | — the files in the tree belong to the task reported | R59 | R60 | — |
| 21 | `error` | its cause gone (in the test: the throwing function given back) | R61 | R62 | R63 | — |
| 22 | `push_failed` | the remote accepts | — raised only at completion | R65 | R66 | — |
| 23 | `pr_failed` | GitHub accepts | — as 22 | R68 | R69 | — |
| 24 | `abandoned_work` | the abandoned task's files moved | — cannot stand while a task of its plan is open | — same | R72 | — |

72 rows: 58 that arise, 14 that cannot (skipped with their reason). On an untouched 0.13.1 (`01-red-A.log`) five rows fail: R04, R05,
R16, R17 (A.1: the judgement `delivered` with a task open did not clear the stop) and R72 (found by the table: `abandoned_work` stood after
the owner moved the files, because `deliver` on an abandoned plan returned before it looked again). The other 53 pass there too.

## B.1. The run table

`needed` is the number of runs an agent will still be asked to make, per task: an execution (or a repair) is one, a review is one, machine
checks are none. "own" below is the review run that follows a task's checks: 1, or 0 for a task verified by its checks alone
(`"review": "checks"`). The table is every state a task can be in, by where it resumes (`resumePhase`, or the run in flight), by review
mode; each row is one test in each mode (B01r, B01c, …), the record made as the engine leaves it.

| Row | State (reason) | Resumes at / in flight | review | checks | Why |
|---|---|---|---|---|---|
| B01 | `ready` | — | 2 | 1 | the execution, then own |
| B02 | `needs_fix` | — | 2 | 1 | the repair, then own |
| B03 | `delivery_unknown` | its execution in flight | 1 | 0 | the execution is counted in `used`; own follows |
| B04 | `delivery_unknown` | its review in flight | 0 | — never sent to a reviewer | counted in `used` |
| B05 | `running` | its execution in flight | 1 | 0 | as B03 |
| B06 | `verifying` | its review in flight | 0 | — | as B04 |
| B07 | `blocked_external` (`input_required`, a question in T3) | its execution in flight | 1 | 0 | as B03 |
| B08 | `blocked_external` (`input_required`) | its review in flight | 0 | — | as B04 |
| B09 | `reported_done` (checks not run) | — | 1 | 0 | the checks are not a run |
| B10 | `reported_done` (checks passed) | — | 1 | — verified at once | own |
| B11 | `blocked_external` (`invalid_or_failed_result`) | execute | 2 | 1 | `retry` makes it `ready` |
| B12 | `blocked_external` (`transport_unavailable`) | execute | 2 | 1 | as B11 |
| B13 | `blocked_external` (`quota`) | execute | 2 | 1 | as B11 |
| B14 | `blocked_external` (`team_unavailable`, before any run) | — (none recorded) | 2 | 1 | as B11 |
| B15 | `blocked_external` (`transport_unavailable`) | review | 1 | — | `retry` makes it `reported_done` with its evidence |
| B16 | `blocked_external` (`invalid_or_failed_result`) | review | 1 | — | as B15 |
| B17 | `blocked_external` (`check_environment`) | checks | 1 | 0 | `retry` runs the checks again: no run |
| B18 | `blocked_external` (`check_interrupted`) | checks | 1 | 0 | as B17 |
| B19 | `awaiting_owner` (`source_drift`) | checks | 1 | 0 | `accept` runs the checks again: no run |
| B20 | `awaiting_owner` (`protected_changed`) | checks | 1 | 0 | as B19 |
| B21 | `awaiting_owner` (`git_changed`) | checks | 1 | 0 | as B19 |
| B22 | `awaiting_owner` (`review_inconclusive`) | review | 1 | — | `retry` asks the review again |
| B23 | `awaiting_owner` (`repair_limit`) | — | 0 | 0 | the lead's second verification of 0.13.1: no run follows, whatever the owner decides |
| B24 | `awaiting_owner` (`run_limit`) | any | 0 | 0 | no run follows: `retry` refuses it, an amendment leaves it so, the exits are `accept` (B.4) and `abandon` |
| B25 | `awaiting_owner` (`delivery_blocked`), held `ready` | — | 2 | 1 | counted as the state it is given back to (`deliveryHeld`) |
| B26 | `awaiting_owner` (`delivery_blocked`), held `needs_fix` | — | 2 | 1 | as B25 |
| B27 | `awaiting_owner` (`delivery_blocked`), held `reported_done` | — | 1 | 0 | as B25 |
| B28 | `verified_done` | — | 0 | 0 | settled |
| B29 | `accepted` | — | 0 | — accept takes a reviewer's finding, which such a task never has | settled |
| B30 | `abandoned` | — | 0 | 0 | closed |

60 rows: 52 that arise, 8 that cannot (skipped). On an untouched 0.13.1 (`01-red-B.log`) 17 rows fail: every row of a task verified by its
checks alone that resumes at its execution or its checks or has its execution in flight (B03c, B07c, B11c to B14c, B17c to B21c), the run
limit (B24r, B24c: 0.13.1 counted by a `resumePhase` it did not set), and the delivery hold (B25c, B26c, B27r, B27c: counted by the stale
`resumePhase`, not by the state held).

## A. Delivery: a stop whose cause is gone does not stand

**A.1.** The review's case reproduced (A1 in `01-red-A.log`): with a task open, `publish` handled `delivered` before the block that clears
a stop with a task open, so `pr_base` stood beside "merged into main, holding everything verified". Now `delivered` with a task open records
the merge and goes on to that block; `pr_merged` standing with work still to come (the judgement `merged`) stays as it was. The record,
`report`, `deliver` and `deliver --status` then say one thing; `deliver` and `deliver --status` exit 0, as `report` does.

**A.3.** The gate property's random sequences gain two owner actions: `remedy` (one of the table's remedies for the stop that stands, then a
`deliver`) and `stopRemedy` (with a task open, the request retargeted or closed, read by a `deliver`, then remedied, then a `deliver`: the
review's case, built on purpose, because remedies drawn among the other actions did not reach it: 300 sequences on 0.13.1 passed,
`/home/claude/scratch/logs/v0132/02-red-gate-liveness.log`). After every `deliver` that starts with gh working: no stop stands whose cause the
test's own model of the world says is gone (`causeNow`: the far side's requests, its branch, the engine's commits as Git has them, the
push destination and gh's state as the test set them; never `judge` or the record), and when no stop stands no task is held. The model
covers the stops the property makes (`pr_base`, `pr_closed`, `pr_merged`, `pr_branch`, `push_destination`, `gh_unavailable`); for another
cause it says nothing and nothing is asserted. With the property as built, 150 sequences on an untouched 0.13.1 meet A.1 and shrink it to
a task, the request retargeted, read, retargeted back and merged (`01-red-A3-property.log`). The comparison of `pushed` with the far side is
made whenever the reading on record changed (its time or what it read), and every step now has its own time.

**A.4.** With a task open as at completion, a stop is told by `deliveryBlock`: the same cause with other facts replaces the sentence and the
details and is told to the owner as a stop with new facts always was (a notice keyed by the new details); the same facts write nothing (the
note of a failed reading on it is removed, as `keepStop` did). A task held by the stop takes its new sentence. 0.13.1's `keepStop` is gone.

**A.5.** Not reproduced. A5 sets the scene the review describes (a description owed after a reading failed with gh signed out, a next try
shown), moves the engine's clock past the time shown and runs two relay steps: on 0.13.1 each step read again (`01-red-A.log`, A5 passes),
and so it does now. Nothing was changed for it; the test stays as the guard the plan asks for (mutant A5-a, which makes a step never try
again after a failure while the time is still shown, is caught by it).

## B. The run account

**B.2.** With no run left, `freeStep()` is the first of: a report whose machine checks have not run (`./director collect --task`), and a task
stopped at its checks that `retry` gives back to them (not one at a limit, drift, a protected change, `git_changed` or a delivery stop).
`runsSaid` names it first ("a step that spends no run is still to do: … Do it first; the run account is read again after it. If it still
cannot cover what is left: …"), and so does the report under its run line; the exits follow as before.

**B.3.** A shortage is an episode, kept in the record `runs-short` under the plan's first hash (so the numbers go on across an amendment):
`{n, plan, at}` when the relay first holds a send, and `ended` with its reason when the runs cover the plan (seen by the next step, before
any notice goes) or when `spend` is recorded (in its transaction). Each episode records one notice, `runs-short:<first hash>:<n>`, with
`episode: n`, and one event `runs_short_held`. When an episode ends, its notices still waiting are not sent: the owner's is marked
`ownerNotified: ended`, the manager's `notification: ended` when it had not gone. When the relay hands a notice to the owner's notify command
it asks `ownerNoticeEnded`: a notice of an episode that is over (the runs no longer held, or a later episode) is not sent, and that is
recorded (`ownerNotified: ended`, event `owner_notice_withdrawn`). `stale` treats the manager's notice the same way (`notification_ended`).

**B.4.** `accept` takes a task at `run_limit` whose finding is acceptable (a reviewer's blocking finding on checked work, the source as
reviewed), as it takes one at `repair_limit`; the report's exit for `run_limit` offers it then, and so does `runsSaid`'s third exit. The
engine's lead still meets the limit at once (`run_limit`), as the manager's `dispatch` does; what changed is that both keep `accept`.

**B.5.** The engine's property gains four owner actions: runs spent elsewhere in the plan (recorded as runs the platform ate, never past
the limit), `spend`, the owner told outside T3 (the loop of `tellOwner`, with its check, in the test), and a beat that builds an episode
(runs spent until the plan is short with runs left, a relay step that holds, the owner told or not yet, then `spend` or tasks added with
their runs, then tasks added and runs spent again, so that an episode ends and another begins); the owner's way out spends what is left
when the runs are held. After every step: one notice per episode; a notice of a shortage handed over only while its episode is on. At 100
sequences or more (not when one sequence is replayed) the property requires that a shortage was told, that one ended with its notice not
sent, that one plan had two episodes, and that `spend` was recorded. The run limit in `safety()` is counted as the engine counts it
(`test-changes.md`): the runs spent elsewhere made the limit reachable, and the first run of the property showed the old count to be wrong.

## C. Refresh and the install

**C.1 to C.3.** `decide()` makes an op only for a change: a file absent, or whose bytes differ, or the command with the wrong mode (a mode op,
nothing written). The record of what was furnished still lists every file placed. `pending()` (the check) and `furnish()` read the same ops.
A file to be replaced must be writable (`access` and a write bit: as the root user `access` always answers yes, so a file the owner marked
read-only is known by its mode), and so must the nearest existing folder it is written in; otherwise a conflict, named with what to do. Every
text is written beside its target (`X.refresh-<pid>.tmp`, a replaced file's mode given to it), then renamed into place in 0.13.1's order (the
index last, then the record and the command). A write that fails before the renames begin removes what was written beside; a folder made
for it stays, empty. A rename that fails in the middle leaves what was renamed before it: the index is renamed after every file it names, as
in 0.13.1.

**C.4.** `refresh --check --json` prints `{"conflicts":[…],"changes":[…]}`, exit 1 with a conflict. The install's `check` runs it by path
with `--no-warnings`, keeps standard error apart and shows it, and decides from the exit code and the JSON (`whole`, `changes`, `conflicts`,
`unread`). Before the package is touched only `conflicts` or `unread` stop the install (what is left to write is what it is for); after, a
manager is whole only when `whole`. Step 6 runs `node --experimental-strip-types --no-warnings "$PKG/src/cli.ts" refresh --state
"$M/instance/state.sqlite"`.

**C.5.** The relay is started by the commands in `ensureRelay`'s list; the install names one of them, `collect`, which `tests/v0.13.2.test.ts`
(C5) runs and sees start the relay, and says that `report` and `brief` do not (the same test runs both and sees nothing start). A watch is
named with the options it ran with (from `ps -o args=`), as a command to run from the manager folder, at the moment it is stopped ("if this
install does not finish") and again after `DONE`, `NOT DONE` or a stop. The report's relay line names the commands that start it.

## D. Smaller things

**D.1.** A task's `subagents_unknown` and `ended_without_result` keep up to 50 reasons (each a sentence naming a session), and a resolution
keeps up to 50 unread sessions; the report names five and the count with `./director brief --task`, and `brief` names them all (past 50, the
count of the others). **D.2.** The two skills, and the stops guide for B: `docs/evidence/v0.13.2/sentences.md`, read by D2.

## Seen by the review and left

A stop of the process between editing a request's description and recording that it was written sends the same description once more after
the restart: one request, the same final text, inherited from 0.12.2. Left, as the plan says; its live effect on GitHub is not known.

## Departures from the plan

1. **Rows that cannot arise are kept as rows** (A.2). 14 cells of the remedy table and 8 of the run table cannot be made (the reason is in
   each); they are generated as skipped tests with that reason, so the count shows them. None is a row that could be made and failed.
2. **Two rows end on the stop the new world calls for** (A.2, rows 3 and 7, no task open): a request merged with later work is `pr_merged`
   after the `deliver` that pushes that work (0.12.4's rule); the row asserts exactly that stop, and row 9 is its remedy.
3. **The table found a sixth stop that outlived its cause** (`abandoned_work`, R72); it is cleared by `deliver` once the tree is clean (a record
   change only; nothing is written to Git or GitHub).
4. **A.3's model covers the stops the gate property makes**, and liveness is asserted after a `deliver` that starts with gh working; a remedy
   op that builds the review's case was added, because random remedies did not reach it in 300 sequences.
5. **A.4 tells the owner the new facts** (a new notice), as a stop with new facts at completion always did, and the held task's sentence
   follows. The plan says the stop is rewritten; it does not say whether it is told: told is how every other new stop behaves.
6. **A.5 was not reproduced**; nothing changed for it.
7. **B.1 counts a task at the run limit as zero** (the plan names the repair limit; the run table's sibling rule: no run follows either).
8. **B.3: the manager's notice of an ended episode is not sent either** (the plan names the owner's notify command): it writes less, and a
   wake-up about a decision no longer open would be a move the engine would not take. The episode record is keyed by the plan's first hash;
   `spend` stays per hash (the lead's answer of 0.13.1). An episode begins where 0.13.1 noted the stop: the relay's hold.
9. **B.4 keeps the limit's stop** and adds `accept` to its exits (the plan: "where accept is offered under the manager's lead it is offered
   under the engine's"); the engine's lead does not stop short of the limit.
10. **C.2: read-only is a missing write bit as well as a refused `access`** (the tests run as root, where `access` always passes; the
    direction that writes less).
11. **C.3: a replaced file keeps its mode** (0.13.1 wrote in place, which kept it); a folder made for a failed refresh stays, empty.
12. **C.5: one command named** (`collect`): the plan asks that each command named be run in a test and shown to start the relay.
13. **D.1: a bound of 50** names kept, beyond which the count is said.

## Questions for the lead

1. **A.4:** a stop rewritten with new facts sends the owner a new notice. Should it be silent (rewritten on the record and the report only)?
2. **B.3:** the manager's notice of an ended episode is not sent (departure 8). Keep?
3. **A.5:** is there more to the review's case than the description gives (a relay that was not running, gh 2.46.0's exit code when signed
   out, the clock of the machine)? The lab's gh signed out and failing as gh 2.46.0 does did not reproduce it.
4. **C.2:** a file without a write bit is read-only even for root. Keep, or read `access` only?

## Second verification by the lead (10 December 2026)

- **The questions.** (1) A stop rewritten with new facts tells the owner again: the stop now says something else, and the same facts are
  never told twice. (2) The manager's notice of an ended shortage stays suppressed. (3) A.5 did not reproduce; nothing is changed for it,
  the guard stays, and the reviewers' own record of the case is asked for. (4) A file with no write bit is a conflict for any user.
- **The changed assertion of the engine's property** (a run the platform failed is not counted against the run limit) follows what the
  engine has counted since 0.9.0; accepted.
- **Departure 3** (`deliver` clears `abandoned_work` once the tree is clean) writes to the record only. Its other side had no test of its
  own (the stop stands while any of the abandoned work is in the tree); one is added. The lead's mutant on the clean-tree condition
  survives it too, and is equivalent: the branch before raises the stop again whenever that work is there.
- **The free step** of B.2 had a test for `retry` and none for `collect` (a report whose checks have not run). A test now holds it.
- **Read:** `publish` with a task open (the `delivered` judgement goes on to the clearing block and still returns before the door),
  `runs()` against the run table, the shortage episode (`runs-short` by the plan's first hash, `shortEnds`, `shortOver`,
  `ownerNoticeEnded`), the install's `check` (exit code and JSON; standard error shown, not read).

## Not verified

- The install script itself: the rehearsals are the lead's. The suite runs its `check` function and the command it prints for a stopped
  watch, and reads the rest; `bash -n` only on macOS's bash 3.2 is not run here.
- A.5 against the review's own setting (a real gh signed out, a relay of its own): not reproduced in the lab.
- A real gh: the host-qualified calls of 0.13.1 are unchanged.
- The tests run as the root user: a read-only file is known by its mode (C.2); `access` refusing a file of another user is not tried.
- A live run in T3 of a shortage episode, of `accept` at the run limit, or of a manager reading the new skill sentences.

## Figures (the builder's final runs, after the last change to `src/` and to any test)

Logs in `/home/claude/scratch/logs/v0132/`.

- Type check: clean (`10-typecheck.log`, exit 0).
- `npm test`: 771 tests, 739 passing, 32 skipped (the crash scenarios b to k, which `npm run test:crash` runs, and the 22 rows of the two
  tables that cannot arise, each with its reason), none failed; 12 min 2 s (`11-npm-test.log`).
- `npm run test:property`: three properties pass, 11 min 49 s (`12-property.log`). The engine's (300 sequences): 232 verified, 68 abandoned;
  16 shortage notices, 2 sequences with two episodes in one plan, 9 shortage notices told, 7 not sent because their episode had ended, 32
  sequences with `spend`. The map's (120): as before. The gate (300, seeded): 271 remedies, 689 delivers checked by the liveness assertion
  with gh working; 331 of them left a stop standing, each one whose cause the model said was present (`pr_base` 118, `pr_branch` 114,
  `pr_closed` 86, `push_destination` 7, `pr_merged` 6); 167 cleared a stop (`pr_base` 67, `pr_closed` 57, `pr_branch` 26, `pr_merged` 9,
  `push_destination` 5, `gh_unavailable` 3); 637 delivers with a task open, none writing; 1159 comparisons of `pushed` with the far side.
- `npm run test:crash`: 14 of 14 pass; 1255 single stops and 3188 pairs, none broke an invariant; 66 min 32 s (`13-crash.log`).
- Mutants: 54 (`docs/evidence/v0.13.2/mutation.md`), none survives after the second pass.
- After these runs only documents changed (this section, the README's evidence line, the execution log); the tests that read documents
  were run again: `tests/publish-clean.test.ts`, `tests/v0.12.0.test.ts` (M7), `tests/v0.13.0.test.ts`, `tests/v0.13.1.test.ts`, and
  `tests/v0.13.2.test.ts` (D2), in `/home/claude/scratch/logs/v0132/14-doc-tests.log`.
