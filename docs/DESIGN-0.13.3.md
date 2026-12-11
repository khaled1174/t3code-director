# Design 0.13.3 — the owner is told once when a decision is his, and not when it is no longer

The plan is `docs/PLAN-0.13.3.md` (A to D, "Seen by the review and left", "Not in this version", Release, Method). This file records the
three tables the Method asks for before any change to `src/` (the notice table of A.5, the sibling table of A.8, the facts and diagnostics
of A.2), the external commands of the install (C.4), how the build meets each item, the departures with their reasons, and the questions.
The tables below were written, and their tests generated from them in `tests/v0.13.3.test.ts`, before `src/` was changed; the first run of
those tests on an untouched 0.13.2 is under `/home/claude/scratch/logs/v0133/red/` and indexed in `docs/evidence/v0.13.3/README.md`.

## A.5. The notice table

What the owner's notify program receives (the receiver is the oracle: its log, then the record). One generated test per cell
(`N01` … `N72`): the need is made, the event applied, and the relay's cycle run as `watch` runs it (`tick` under the lead, then the notify
pass of `src/tell.ts`, which `watch` calls), with a notify program that appends every message to a log. The count is of messages that
speak of that need (a delivery stop: text starting «التسليم متوقف»; a shortage: «الخطة واقفة: الباقي من التشغيلات»).

The needs. **S**: a shortage of runs (two tasks, the runs left cannot cover them, nothing spent until the owner chooses). **D-pr**: the
delivery stop `pr_base` (a reading: the plan's request retargeted to `staging`), no task open. **D-local**: the delivery stop `unattributed`
(a file no task owns in the project, branch delivery), no task open.

The events (each run through at least two relay cycles after its last step):

1. **arises**: the need is made; cycles.
2. **stands**: as 1, then three more cycles.
3. **ends before hand-over**: the need is made and ended (S: the owner accepts the task with the reviewer's finding; D-pr: the request put
   back on `main`, `./director deliver`; D-local: the file moved out, `deliver`) before any cycle; cycles.
4. **ends after hand-over**: as 1, then ended as in 3; cycles.
5. **arises again with the same facts**: as 4, then made again exactly as before (S: a new episode: the next task's review fails and
   the runs are short again; D-pr: retargeted to `staging` again; D-local: the same file put back); cycles.
6. **facts change while it stands**: as 1, then the facts change without the need ending (S: a task added by amendment, the runs still
   short; D-pr: retargeted from `staging` to `release-candidate`; D-local: a second file no task owns); cycles.

Notifying is switched on **from the start** (before the need is made) or **late** (after the need was made and before any cycle; for 3,
after it ended).

Expected, read against the title: told once per occurrence of a need for his decision, and not when it is no longer one.

| Event | S | D-pr | D-local | Why |
|---|---|---|---|---|
| 1 arises | 1 | 1 | 1 | one occurrence, told once |
| 2 stands | 1 | 1 | 1 | the same occurrence across cycles: once |
| 3 ends before hand-over | 0 | 0 | 0 | over when handed over: not sent (A.3; for S, 0.13.2's B.3) |
| 4 ends after hand-over | 1 | 1 | 1 | told while it stood; nothing when it ends |
| 5 arises again, same facts | 2 | 2 | 2 | a new occurrence (A.1), told again even with the same facts |
| 6 facts change while it stands | 1 | 2 | 2 | delivery: once more per change of the facts he must act on (A.1, 0.13.2's A.4); a shortage is one decision per episode whatever its numbers (B.3 of 0.13.2: the numbers are read in the report) |

The same in all four columns of lead (manager, engine) × switched on (from the start, late): 18 rows × 4 = 72 cells, every one of which
can arise (none skipped). Two cells of this table change what 0.13.2 did beyond the findings, and are departures 1 and 2 below: under the
manager's lead a shortage is told to the owner (0.13.2 told it only when the engine led, as its relay's hold), and a notice of a need that
still stands is sent when notifying was switched on after it was made (0.5.0's item 18: nothing made before the owner turned notifying on
is announced late).

Test ids: `N` + two digits, in the order S, D-pr, D-local; events 1 to 6; columns manager/start, manager/late, engine/start, engine/late.

## A.2. Facts and diagnostics

The identity of a delivery notice within an occurrence is `delivery:<plan's first hash>:<occurrence>:<cause>:<digest of the facts>`. The
facts are the stop's detail lines (cause first) with every **diagnostic** taken out. A diagnostic is a line, or a part of a line, that Node
writes about the process it ran rather than anything the process or the world said: `spawnSync <program> <ERRNO>` and `spawn <program>
<ERRNO>` (Node's `error.message` for EPIPE, EAGAIN, ETIMEDOUT, ENOBUFS and the like, which `G.run` appends to standard error), and a line
that is only a signal name (`SIGTERM`, `SIGKILL`; `G.run` writes none today). A part of a joined line (`a / spawnSync gh EPIPE`) is taken
out with its separator. Diagnostics stay in the record's `blocked.detail` and in the `delivery_blocked` events, as 0.13.2 kept them.
`G.tail` keeps the window of the last N lines for what the process said and puts Node's diagnostics after it: 0.13.2 counted them inside
the window, so one diagnostic line pushed the first fact out (the review's D7/D9: 25 lines of a hook, one reading with `spawnSync git
EPIPE`, two different windows, two notices for one decision).

| Cause | Lines (all facts unless said) | Diagnostics |
|---|---|---|
| `preflight` | the problems of the repository, one per line; three of them end with a joined tail of `git fetch`, `git ls-remote`, `git status` | Node's lines inside those tails |
| `branch_failed` | the sentence; the tail of `git switch -c` | Node's lines |
| `head_moved` | the sentence (branch, the two commits) | — |
| `commit_failed` | the sentence; the tail of `git add` or `git commit` (the hook's own verdict is a fact) | Node's lines (the review's `spawnSync git EPIPE`) |
| `secret`, `hook_changed_files`, `unattributed`, `abandoned_work` | the sentence with the paths | — |
| `error` | the exception's message | the message when it is only a Node line |
| `push_failed` | the sentence; the tail of `git push` (the remote's refusal); GH007's remedy | Node's lines |
| `pr_failed` | the sentence; the tail of `gh pr create` | Node's lines |
| `pr_base`, `pr_closed`, `pr_merged`, `pr_branch`, `pr_unverified`, `push_destination` | the request, its base, its state, the branch, the destination: the judgement's own sentences | — (no process output) |
| `gh_unavailable` | why gh cannot act (`gh auth status failed: <tail of 2, joined>`, cut at 120 characters), the two commands | Node's part of the joined tail |

A network error a process prints (`HTTP 503`, `Connection refused`) is the process's own answer and stays a fact: two readings that differ
there are told as two sets of facts (the bias: told).

## A.8. The sibling table

Every key `src/` gives `eventOnce`, with what makes it unique, whether its need can come back under the same key after it ended (a decision
**lost**: the owner is not told the second time), and whether it can be handed over after its need ended (a **stale** message). One
receiver test per row (`S01` … `S13`; S10 and S14 are the notice table's rows, and S01 has two tests) records what happens now; a lost row was first made red on an untouched 0.13.2 (`red/01-red-all-0.13.2-with-tell-move.log`).

| # | Key (where) | Unique by | Comes back under the same key? | Handed over after its need ended? | Verdict |
|---|---|---|---|---|---|
| S01 | `<plan>:<task>:<review or execution>:<reason>` (`attention`, every stop of a task: `source_drift`, `check_interrupted`, `repair_limit`, `run_limit`, the T3 readings `receipt_unavailable`, `run_unavailable`, `run_unknown`, `unrecognized_status`, …) | the task's last run and the reason | **yes**: a stop the owner cleared (accept after `source_drift`, retry after `check_interrupted`, T3 readable again) that comes back before the next run of the task has the same key; 0.13.2 told nobody | yes (the owner acted before the relay's notify pass) | **lost: fixed** for a stop that waits for the owner (an occurrence suffix, as A.1). **Left** for a stop the engine clears by itself at its next good reading (`receipt_unavailable`, `run_unavailable`, `run_unknown`, `unrecognized_status`, `check_process_unresolved`): one notice per run, as in 0.13.2 (the lead's second verification, below) |
| S02 | `transport:<attempt>` | the attempt | no: every send is a new attempt | yes | stale: left |
| S03 | `check-environment:<evidence>` | the evidence | no: every run of the checks is new evidence | yes | stale: left |
| S04 | `evidence:<evidence>` (needs_fix, verified, evidence_ready) | the evidence | no | not the owner's (routine) | neither |
| S05 | `stalled:<attempt>` (`delivery_unknown`) | the attempt | no: once a receipt is read the run is never reconciled again | yes | stale: left |
| S06 | `attention:<attempt>[:<waits>]` (`input_required`) | the attempt and its count of waits | no: the count is already an occurrence number | yes (answered before the notify pass) | stale: left |
| S07 | `ended:<attempt>` (`ended_without_result`) | the attempt | **yes**: T3 wakes the coordinator (the task goes back to `running`) and its turn ends again with no report: the same key | yes | **lost: fixed**, and the wait of an ended turn now starts over when the run is seen at work again (the lead's second verification, below) |
| S08 | `unsure:<attempt>` (`subagents_unknown`) | the attempt | **yes**: the run shown running again clears the stop; a later turn whose sub-agents cannot be read raises it under the same key | yes | **lost: fixed** |
| S09 | `plan-complete:<hash>` | the plan's hash | no: tasks added make a new hash | no: not owed while tasks are open (0.6.2) | neither |
| S10 | `runs-short:<first hash>:<episode>` | the episode | no (0.13.2's B.3) | no (0.13.2's B.3, A.3 here) | done in A.4 |
| S11 | `no-session:<plan>:<task>:<role>:<since>` | the wait's start | no: a session found resets the wait | yes | stale: left |
| S12 | `manager-idle:<plan>:<runs>:<states>` | the plan, the count of runs, every task's state | **yes**: the same states with no run between (a task held by a delivery stop and given back) and the idle wait never reset while no task waited | yes | **lost: fixed** (the wait's start in the key, and the wait reset while no task waits, as `no-session`) |
| S13 | `<attempt>` (a run's result: `awaiting_owner`, `blocked_external`, …) | the attempt | no: a run completes once | yes | stale: left |
| S14 | `delivery:<first hash>:<occurrence>:<cause>:<facts>` | the occurrence and the facts | no (A.1) | no (A.3) | done in A.1, A.3 |

The fix of S12 changes the key of a manager-idle notice: on a record of 0.13.2 whose manager was idle and told under the old key, the same
idle wait is told once more after the upgrade (a nuisance, in the direction that tells). The stale rows are listed in the README's limits: a notice of those kinds that was made before the owner (or the manager) acted, and that
the relay's next notify pass hands over after, is still sent. None has a one-line use of the check of A.3 (which reads the delivery record
and the shortage episode), so none is changed.

## A. Telling the owner

**A.1** (`deliveryBlock`): a stop raised while none stands begins an occurrence (`occurrences` on the delivery record, `blocked.occurrence`,
the notice's `occurrence`); a stop of another cause or other facts while one stands is the same occurrence; clearing the stop ends it. The
key carries the occurrence, so a stop that returns with the same facts is told again. **A.2**: the key's digest is of the facts (above).
**A.3** (`deliveryOver`, `ownerNoticeEnded`, `stale`): a `delivery_blocked` notice whose occurrence is over (no stop stands, or a later
occurrence began) is not sent, to the owner or to the manager; it is marked `ended`, with the event `owner_notice_withdrawn` (or
`notification_ended`); a record that cannot say (no delivery record) sends. Checked inside the notify pass, one notice at a time.
**A.4** (`shortStep`, one function, called at the same point of every relay cycle under both leads, before any notice is handed over):
the episode ends when the runs cover the plan; while they are held, an episode is made when none is open, and the notice it is told by is
a notice of an earlier version still standing (0.13.1's `runs-short:<hash>` with no episode, attached with its receipt) or a new one. A
missing episode record is never read as "ended". A delivery notice of 0.13.2 (`delivery:<root>:<cause>:<digest>`, no occurrence) is the
occurrence standing now when its cause and its digest are those of the stop on record (then it is attached, its receipt kept); otherwise it
is over.

## B. What the report promises and offers

**B.1.** The review's exact case (a failed first reading before the request exists, gh then signed out, the clock moved past the time
shown, two real `watch` cycles under either lead) did not reproduce: each time the relay's step read again, counted the try and showed a
later time (`docs/evidence/v0.13.3/README.md`). A state of the same finding did: with the owner's authorization revoked (`revoke`) the
step tries nothing, and `deliver --status` and the report still named the time, past, and `bodyRetryPending` kept the relay alive. The
build takes the second of the plan's two ways, which changes less: `tryDue()` is the one condition (the plan approved, no stop, every task
settled, no run or check in flight: what `deliveryStep` needs to reach `publish`), and `nextTry` is shown, and `bodyRetryPending` is true,
only under it.

**B.2.** `acceptOffer()`: the one function that says whether `accept` (with the reviewer's finding) is offered for a task, used by the
task's line, the run line (`runLines`) and the decision (`runsSaid`). When it is offered while the others stay short, the run line says so
in its own sentence with what stays short after it.

## C. Install and refresh

**C.1** (`decide`): a folder refresh would make is a conflict when its nearest existing ancestor cannot be written, named with
`chmod u+w <that folder>`; the message of a folder a file is written in names its folder the same way. **C.2**: the install stops a relay or
a watch with the installed package's `src/cli.ts watch --stop`, run by path, then waits up to ten seconds for the process to be gone; it
says "stopped" only then; otherwise it names the pid, what it tried and what it found, and stops before the package is touched. **C.3**:
README's two sentences narrowed to the design note's. **C.4**: `tests/v0.13.3.test.ts` reads the install script and `preinstall-check.mjs`.

### C.4. The external commands of the install (not run on a Mac)

`bash` (3.2 or later), `node` (`-v`, `-p`, `-e`, `--no-warnings`, `--experimental-strip-types`), `date +%Y%m%d-%H%M%S`, `date -u
+%Y-%m-%dT%H:%M:%SZ`, `mkdir`, `tar -cf - --exclude … -C … …`, `tar -xf - -C …`, `tar -czf … --exclude … -C …`, `ln -s`, `patch -p1
--dry-run`, `patch -p1 -E`, `patch -p1 -R -E`, `npm test`, `grep -E`, `grep -qxF`, `grep -q`, `head -20`, `cat`, `sed 's/^/    /'`, `sed
'$d'`, `tail -n 1`, `ps -o args= -p PID`, `kill -0`, `kill -TERM`, `wait`, `sleep 0.5`, `sleep 2`, `mkfifo`, `rm -f`, `rm -rf`, `diff -r`,
`printf`, `basename`, `dirname`. Every one is named here as the script runs it; none was run on macOS's own tools by the builder or the
lead.

## D

A part "Your first real run" in README.

## Departures from the plan

1. **A shortage is told under the manager's lead too.** The plan (A.4) asks that the episode be made by one function called from both
   leads, and (A.6) that a shortage that ends and arises again be told once more under either lead; 0.13.2 made episodes and their notices
   only in the engine's relay hold. `shortStep` makes the episode, and its notice, in every relay cycle under both leads. The direction
   that tells.
2. **A notice of a need that still stands is sent when notifying was switched on after it was made**, for the two needs whose standing the
   notify pass can read (a shortage, a delivery stop). 0.5.0's item 18 (nothing made before the owner turned notifying on is announced
   late) still holds for every other kind. The plan's property (A.7) asks for a message for every occurrence that stood at a hand-over;
   without this, an owner who turns notifying on while the plan waits for him would not hear of it.

3. **The denial of `accept` names the accept it denies** (B.2). The run line said «`accept` does not apply to this state» while a task
   stopped for drift had `accept` (of the drift) in its own line: the generated comparison of the two lines over the run table would find
   one denying what the other offers. It now says `accept` with the reviewer's finding on record does not apply (sentences.md rows 1, 3);
   `tests/news-radar.test.ts` follows (test-changes.md).
4. **The notify pass moved to `src/tell.ts`** (A.5), unchanged, so that the tests call the very function `watch` calls. The red runs that
   need it in-process ran on a copy of 0.13.2 with that move alone (`docs/evidence/v0.13.3/README.md`).
5. **`G.tail` changed** (A.2): its window of the last lines is of what the process said, Node's diagnostics after it. Without this the
   identity could not be made deterministic: one diagnostic line pushed a fact line out of the window, so two readings had different facts.
6. **The install treats a process that ended and was not yet collected by its parent (`Z` in `ps -o stat=`) as gone** (C.2): such a
   process has stopped; `kill -0` alone answers yes for it. Found by the test that starts the watch from the test process.
7. **The `delivery_blocked` event keeps the diagnostic lines** in a field of their own (`diagnostics`, up to five): the event's `detail` kept
   the first five lines only, and a diagnostic comes after the window (5 above).
8. **B.1 takes the plan's second way** (nothing shown, nothing pending, while nothing will try), for the state that reproduced; the
   review's exact case did not reproduce and nothing was changed for it beyond what the one condition covers.

## Seen and not changed

- `help` and `tool-docs.md` (its 0.13.1 section) still say refresh is "whole or not begun"; the plan narrows README's wording (C.3), and
  `tool-docs.md` gains a 0.13.3 section with the exact guarantee; `help` is left as it is.
- A delivery stop whose facts go A → B → A within one occurrence is told for A and for B, not again for A (the identity of A.2); listed in
  the README's limits.
- A notice of 0.13.1's shortage that 0.13.2's bug already marked `ended` while the shortage stood is not adopted (no fixture makes it: each
  fixture is made by one version); the next episode is told.
- With the owner's notify switched on late, a shortage or a delivery stop that stands is told (departure 2); other kinds keep 0.5.0's rule.

## Questions for the lead

1. Departure 1: keep the shortage told to the owner under the manager's lead (the manager is told too, as it was), or restrict it to the
   engine's lead with the fixtures' "arises again" asserted only there?
2. Departure 2: keep, or restore item 18 for these two kinds and assert in the property only occurrences that arose after notifying was on?

## The lead's second verification (after the builder's final runs)

The lead read every change against the plan, ran his own mutants (`docs/evidence/v0.13.3/mutation.md`, the lead's part) and changed three
things in the engine, one sentence of the report and the fixtures' form, each with a test that fails on the builder's tree (`/home/claude/scratch/logs/v0133/lead/red-lead-tests-on-builder-tree.log`):

1. **S01 only for a stop that waits for the owner.** As built, every task stop was told again at each return. A stop that waits for the
   owner (`source_drift`, `check_interrupted`, `repair_limit`, `run_limit`, …) is cleared only by a command of his, so its return is a new
   decision: told again, as built. A stop the engine clears by itself (a run T3 could not show: the task goes back to `running` at the next
   good reading) returns whenever a reading fails: on the builder's tree four failed readings between good ones sent the owner four
   messages for one run. Those keep 0.13.2's one notice per run (README's limits say so). `attention`: the occurrence suffix only when
   `quiescent`.
2. **S07 with the wait reset.** `attempt.quiet` (since when a coordinator's turn has been over with no report and nobody at work) was never
   reset in any version: after the first stall, every later moment between two turns of the coordinator was "ended without result" at
   once. 0.13.2 then changed the task's state and told nobody (the same key); with S07's telling-again each such moment would have been a
   message to the owner about a run that is going on. The wait now starts over when the run is seen running, or its sub-agents at work,
   so each end gets the stall threshold of its own, and a notice needs an end that lasted it.
3. **`help`** no longer says a refresh is "whole or not begun" (C.3 narrowed README only; the builder left `help`).

4. **The fixtures as text.** The builder kept the six earlier-version records as `.tgz` files. An installed package is upgraded by a
   text patch (`diff -ruN`, applied with `patch -p1`), and a binary file does not travel in one: the patched copy the install tests would
   have had no fixtures, the eighteen A6 tests would have failed there, and the install would have stopped on every machine. They are
   kept as base64 text (`<case>.tgz.b64`, decoded by the test before `tar`), and a test (`release (lead)`) fails if any file of the
   package holds a NUL byte.

5. **What the report says of a description an earlier version wrote.** The lead opened copies of the owner's two real records (made
   by 0.10.2, both plans complete; staged copies, never the files in place) with this version. Every command read them, and nothing is
   owed to the owner on either. One of them holds a pull request described for its last commit with no hash of the text (versions before
   0.12.2 kept none, and 0.11.2 could store a refused update as done). Since 0.12.2 the engine holds such a description to be unproven
   and writes it again at its next delivery step, after reading the request (tests D2 of 0.12.2 and A (b) of 0.12.3). That is kept: the
   lead first made the engine take such a description as written, and those two tests failed for the reason they exist; the change was
   taken back out. What was wrong is the sentence: the report said «وصف طلب الدمج يصف التثبيت 6733a934028e، لا آخر تثبيت 6733a934028e»
   (the same commit twice). It now says the description was written for this commit by an earlier version that kept no record of its
   text, and that the next delivery step reads the request and writes it again. **For the owner's upgrade this means:** on the record
   that holds that request, the first relay step (or `./director deliver`) after the install reads the request on GitHub and, if it is
   open on the plan's base, edits its description once. No upgrade rehearsal before this one used a record that held a plan.

And in README's first-run part: the guides named are the four that exist (`run.md` was named and is not one), and the relay line of the
report is said to appear once a plan has open tasks.

The builder's two questions: both departures are kept. (1) Under the manager's lead the owner hears of a shortage from the engine too:
the direction that tells, and the owner's own rule («أي حد ثاني ممكن يوقف علي، اعرضه علي كقرار»). (2) A shortage or a delivery stop that
still stands when notifying is switched on is told: an owner who turns notifying on while the plan waits for him must hear of it.

## Figures (the builder's final runs, after the last change to `src/` and to any test)

Logs in `/home/claude/scratch/logs/v0133/final/` (each ends with its exit code and seconds).

- Type check: clean (`10-typecheck.log`, exit 0).
- `npm test`: 954 tests, 914 passing, 40 skipped (the 10 crash scenarios that `npm run test:crash` runs, the 22 rows of 0.13.2's two tables
  that cannot arise, and the 8 rows of the run table that cannot arise in B.2's comparison), none failed; 17 min 9 s (`11-npm-test.log`).
  Run as root: the two C.1 tests drop to user `ubuntu` through `setpriv` for the command line they test.
- `npm run test:property`, three runs (`12-property-1.log`, `-2`, `-3`): the three properties pass each time (781 s, 772 s, 748 s). The
  engine's (300 sequences, random): late switch-on in 150, 151, 156 sequences; shortages handed over while they stood 57, 61, 38, each
  received once; withdrawn at hand-over 13, 13, 7. The gate (300, seeded, the same each run): 144 sequences with notifying switched on late;
  146 stop occurrences, 106 handed over while they stood, 104 "delivery stopped" messages received (none while no stop stood, none twice
  for one occurrence with the same facts); 224 remedies; 557 delivers checked for liveness.
- `npm run test:crash`: 14 of 14 pass; 1255 single stops and 3188 pairs, none broke an invariant; 78 min 35 s (`13-crash.log`).
- The permission tests as the unprivileged user: `setpriv --reuid 1000 --regid 1000 --clear-groups`, the two C.1 tests, both pass
  (`14-unprivileged-C1.log`).
- Mutants: 26 (`docs/evidence/v0.13.3/mutation.md`), none survives after the second pass.
- After these runs only documents changed (this section, the README's evidence line, the execution log); the tests that read documents
  were run again (`15-doc-tests.log`).

## Figures (the lead's final runs, on the lead's tree, after his last change to `src/` and to any test)

Logs in `/home/claude/scratch/logs/v0133/lead/`.

- Type check: clean (`40-typecheck.log`, exit 0).
- `npm test`, with every Git command traced and a refusing `ssh` first on the path: 963 tests, 923 passing, 40 skipped (the same 40), none
  failed; 16 min 11 s (`41-npm-test-traced.log`). The trace: 2782 connections, all to the lab's own `ssh` script; no `git-remote-http`
  ran; the refusing `ssh` was never reached. (The seven `https://` strings in the trace are remote URLs and `insteadOf` settings the tests
  write, not transfers.)
- `npm run test:property`, once: the three properties pass; 11 min 56 s (`42-property.log`). The engine's (300 sequences): notifying
  switched on late in 152; 83 shortage episodes, 47 handed over while they stood and each received once, 12 withdrawn at hand-over. The
  gate (300, seeded): 146 stop occurrences, 104 "delivery stopped" messages received, none while no stop stood; 224 remedies; 557
  delivers checked for liveness.
- `npm run test:crash`: 14 of 14 pass; 1255 single stops and 3188 pairs, none broke an invariant; 72 min 46 s (`43-test-crash.log`).
- The lead's mutants: 21 (`docs/evidence/v0.13.3/mutation.md`): 20 caught, one left with its reason.
- After these runs only documents changed (this section, README's evidence line, the execution log). The whole suite then ran again on
  the packaged files, as an ordinary user, inside each install rehearsal (the rehearsal logs delivered beside the archive).

## Not verified

- A live run in T3, a real GitHub or gh with this version, the install script and the suite on macOS (bash 3.2 and BSD tools: only read
  by the portability test; the fixtures are opened with `tar -xzf`), and a notification reaching the owner's device.
- The review's own setting of B.1 (its evidence files were not available); the lab's gh signed out did not reproduce it.
- The fixtures are records of 0.13.1 and 0.13.2 made in the lab; a record of the owner's own (a real project's history) was not opened.
- The stale sibling rows are recorded as they are, not changed.
