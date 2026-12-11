# Design 0.13.1 — what an independent review of 0.13.0 found

The plan is `docs/PLAN-0.13.1.md` (A to F, "Not in this version", Release, Method). This file records how the build meets it, the four
sibling tables the Method asks for (C.3, D.1, D.2, B.3), the departures with their reasons, and the questions for the lead. The findings
are numbered as the plan numbers them: R1 to R6, and T2 to T7 for the review's table of what remains from 0.12.5.

## What was built

| File | What |
|---|---|
| `src/furnish.ts` (new) | A: what `new` and `refresh` place, moved out of `src/cli.ts`. `decide()` reads the folder and the package, decides every op (a folder to make, a file to write, a copy of the manager's to keep) and checks every path; `furnish()` refuses with every conflict named (`Refused`) or writes in the order of A.2; `pending()` says what a refresh would change |
| `src/cli.ts` | `refresh --check` (A.3); `spend --owner-said` (B.2); the report's run line names `spend` and shows the owner's words (B.1, B.2); the owner's notice for `runs_short` (B.3); the report promises a next try only where a step will make one (C.4); the help lines; version 0.13.1 |
| `src/director.ts` | B: `runsSaid` (the one sentence), `spent`, `runsHeld`, `spend`; the refusal in `sendTask`; the engine's lead holds in `step` and notes the stop once. C: `publish` reads with a task open what a step at completion reads, and C.2's rules (`keepStop`); `OBSERVED_STOPS` gone; a remote that names no github.com repository is not read through gh. C.4: `nextTry` only where a step will try. D: `nextStep` rewritten (sibling table D.1); `brief`'s `resolutions`, `runs()` and the owner-notice twins take the current plan only (D.2) |
| `src/delivery.ts` | C.5: `GH_HOST`, `hosted()`; every `gh` call names its host (`--repo github.com/OWNER/NAME`, `auth status --hostname github.com`); `listOpenPrs`, `viewPr`, `createPr`, `editPr` do not call gh without a named repository (`UNNAMED`) |
| `tests/delivery-lab.ts` | C.5 only: the lab's gh refuses `--repo` without its host (and takes `github.com/OWNER/NAME`). `GIT_ALLOW_PROTOCOL`, the ssh script and the empty Git configuration are unchanged |
| `templates/manager/AGENTS.md` | E.2: the sentence above the index; the map guide's row gains its moment. 12,130 bytes (bound 14,000); no new instruction |
| `templates/manager/guides/map-and-skills.md` | E.1: a note of a task verified by its checks alone was seen by no reviewer; `./director map` shows which were. E.2: the first line |
| `templates/manager/guides/stops.md` | B: one sentence added after the run limit's: until the owner chooses nothing spends a run, and `spend` records their choice |
| `skills/director-run/SKILL.md` | E.1: the plan-complete account reads the kind of verification from the record (checks only included) |
| `templates/manager/tool-docs.md` | C: deliver with a task open and gh's host, in "Delivery"; a section "Refresh and the run limit (v0.13.1)" (`refresh --check`, `spend`) |
| `docs/install/install-0.13.1.sh` (replaces `install-0.13.0.sh`) | A.4: the new version's `refresh --check` from the tested copy for every manager, before the package is touched; every manager refreshed even when one fails, then checked; `DONE` only when all are whole, else `NOT DONE` with their names and exit 1. F: what it stopped (relay or watch, by `ps -o args=`), named per manager with what brings it back, after `DONE` and on every stop after it |
| `tests/v0.13.1.test.ts` (new) | 39 tests (A1 ×2, A2, A3, A4; B1, B2, B3 ×2; D1, D2; T2, T3, C1, C2, 17 × C3, T4, T5; E1, E2, E3 ×2; F) |
| `tests/properties.test.ts`, `tests/delivery-crash.test.ts` | the gate property gains a task left open and finished later, and a judgement (C); the crash sweep gains scenario k (deliver while T2 is open) |
| earlier tests | `docs/evidence/v0.13.1/test-changes.md` |
| `docs/evidence/v0.13.0/rules.md` | one phrase: the corrected sentence of the map guide (E.1) is the home of a row of the 0.12.5 run skill |
| `docs/evidence/v0.13.1/` | red logs, `sentences.md`, `test-changes.md`, `mutation.md` |
| `docs/expertise/engine.json`, `README.md`, `package.json`, `package-lock.json` | the release |

## A. A refresh is whole or it does not begin (R2)

`furnish` was a sequence of writes with checks inside it. It is now two steps: `decide()` makes the whole list of ops from what is in the
folder now (the same rules as before: a file whose hash is on record is replaced with no copy, any other that differs is kept beside it;
`CONSTRAINTS.md` and the notebook as before), and checks every path an op touches, the copy it would keep and the temporary file of the
record included: each folder on the way is a folder or absent, the file is a file or absent (a folder, a link to nothing or a special
file is a conflict). `furnish()` refuses with all the conflicts or writes. A name for a kept copy that is taken by something that is not a
file is passed over like a kept copy that differs (0.13.0 would have failed on it in the middle).

The order (A.2): `CONSTRAINTS.md` (or `CONSTRAINTS.md.new`) and `notes.md` when absent, then the guides, the prompt forms, `prompts/skills/`,
the four skills, `tool-docs.md`, `README.md`; then `AGENTS.md` and `CLAUDE.md`; then the record of what was furnished (whole, by rename) and
the command. A2 runs `furnish` with a writer that logs each call, and stops one at the write of `README.md`: the old `AGENTS.md`, `CLAUDE.md`,
record and command are byte for byte as they were, the guides written before the stop are this version's text, and the next refresh is
whole with no `.before-refresh` copy.

`refresh --check` writes nothing: the conflicts with exit 1, else each change it would make ("create the folder", "write", "replace", "keep
the manager's … as …"), or "refresh has nothing to write" after one that succeeded.

## B. A run limit that cannot cover the plan (R1)

`runsSaid()` is the decision in one sentence, used by `nextStep` (so by `brief`, `collect` and the wake-up) and by the refusal of a send.
Its exits are read from the plan, not from the task asked about (the third exit names the plan's task in `needs_fix` whose finding the owner
may accept, wherever the question is asked). The report says the same in Arabic under its run line, with the same commands and the stops
guide.

`spend --owner-said "<words>"` records `{ownerSaid, at, left, needed, max}` under the current plan hash and an event `runs_spend_chosen`.
Refused when the runs are not short, when no run is left (0: the limit itself, whose exits are the report's), when already recorded for this
plan, and without words. The report shows «words» and the time.

`runsHeld()`: short, at least one run left, no choice recorded. While it holds, `sendTask` refuses before it records anything (the same
sentence, then "Nothing was sent."), and `step` with `advance` sends nothing: it records one `needs_owner` notice (`runs-short:<hash>`, reason
`runs_short`; the relay tells the manager once and the owner once, by the rules every notice follows) and one event `runs_short_held`. At
zero runs left the limit itself acts as in 0.13.0 (`run_limit`, its exits unchanged); `abandon` and `accept` are the other exits as before.

### Sibling table B.3: every place that spends a run by itself

| Place | Spends a run? | 0.13.1 |
|---|---|---|
| `Director.sendTask` (the only place an attempt is recorded and a run sent) | yes | refused while `runsHeld()` (`eligible`, checked before the send is recorded and again in its transaction) |
| `dispatch`, `verify` (the manager) → `sendManaged` → `sendTask` | yes | refused with the decision (B3) |
| `step` with `advance` (`watch --lead engine`, `tick --advance`) → `sendTask` | yes | holds before choosing a session; notes the stop once, tells once (B3) |
| `watch` (the manager's lead, the default) → `step` with `collect` | no | gathers results and runs checks; never sends a run |
| `deliverNotifications` (a notice to the manager's session) | no | not an attempt; `counted()` counts attempts only |
| `retry`, `resolve`, `accept`, `abandon`, `checks`, `deliver`, `amend`, `approve` | no | unchanged (machine checks are not runs) |

## C. Delivery stops that can be left (T2, T3, T4), and gh's host (T5)

**C.1.** In `publish`, `observe` (deliver with a task open) no longer skips the remote's branch (`git ls-remote`, read when no request is
open from it) and the push destinations (`git remote get-url --push --all`, read when the branch is not read at the engine's head or the
remote names no repository): the same conditions as a step at completion. It writes nothing: the door is reached only after `observe` has
returned. The relay's steps with a task open do not call `publish` at all, as in 0.13.0.

**C.2.** From that reading, with a task open: a failed reading (gh, or the remote's tip) proves nothing: it notes the time on a standing
stop and raises none (at completion the step reads again); a stop of the cause that stands leaves it word for word (`keepStop`: only a
failed-reading note on it is removed); a stop of another cause replaces it; any judgement that is not a stop (create, write, adopt,
delivered, merged) clears a stop a reading raised (`PROVEN_STOPS` and `gh_unavailable`) and gives the held sends back, except `pr_merged`
under the judgement `merged` (merged with work still to come). Stops that are not a reading's (commit, hook, secret, files, branch, error,
push and create failures) are cleared by the rest of `deliveryStep` as in 0.13.0. 0.12.5 cleared on write, adopt and delivered only, because
the remote's branch and the destinations were not read with a task open; that limit is gone, and the tests that asserted it are changed
(`test-changes.md`).

**C.4.** `deliveryStatus` gives `nextTry` only when a step will try: no stop stands and every task is settled. The report's line for an owed
description says, when there is no such time, that nothing tries by itself now.

**C.5.** `--repo github.com/OWNER/NAME` on `pr list`, `pr view`, `pr create`, `pr edit`; `gh auth status --hostname github.com`. A request is
viewed by its URL as before. With no github.com repository named, gh is not called: `publish` reads where a push goes and stops
`push_destination` (departure 6). Not verified against a real gh.

### Sibling table C.3: every delivery stop, what removes its cause, what reads it again

"Reads it again" is `./director deliver` in every row; the column says which part of it. A relay step never reads under a stop.

| Stop | Raised by | What removes its cause (the owner) | With a task open | With none open | Test (task open) |
|---|---|---|---|---|---|
| `preflight` | the first send (before the branch exists) | a clean tree, an identity, the base, the remote | the preflight again; the held task released | — (no task settled yet) | C3 preflight |
| `branch_failed` | the first send | what made `git switch -c` fail (a lock, a name) | the preflight again; the next send creates the branch | — | C3 branch_failed |
| `head_moved` | a send or a step | the branch and HEAD put back | the local checks after the reading | the same | C3 head_moved |
| `commit_failed` | a step after a task settles | the hook fixed | the commit again | the same | C3 commit_failed |
| `secret` | the commit | the file moved out or ignored | the commit again | the same | C3 secret |
| `hook_changed_files` | the commit | the files the hook left, settled | the local checks | the same | C3 hook_changed_files |
| `unattributed` | a send or a step | the files no task owns, moved | the local checks | the same | C3 unattributed |
| `abandoned_work` | a step after `abandon` | — | cannot stand with a task of its plan open: `abandon` closes every open task, and a new plan has its own record (its sends meet `unattributed`) | deliver writes nothing; the record keeps it | crash scenario f |
| `error` | any exception in a step | its cause | the whole step again | the same | C3 error |
| `push_failed` | the push at completion | the remote accepts (a hook, a permission, GH007) | the reading, then the local part clears it; the push at completion | the push again | C3 push_failed |
| `pr_failed` | `gh pr create` at completion | GitHub accepts | the reading (`create`), then the local part clears it | the create again | C3 pr_failed |
| `gh_unavailable` | a failed reading where gh cannot act | gh installed and signed in | the reading | the same | C3 gh_unavailable |
| `pr_base` | a reading | the request retargeted (or merged where approved) | the reading (C.2) | the same | C3 pr_base; T2 |
| `pr_closed` | a reading | the request reopened, or another opened | the reading | the same | C3 pr_closed |
| `pr_merged` | the step at completion after a merge with later work | another request opened from the branch | the reading (`adopt` clears it; `merged` leaves it) | the same | C3 pr_merged; C2 (guard) |
| `pr_branch` | a reading (a request's head, the remote's branch, a fork) | the branch put back or removed, the other request closed | the reading, the remote's branch included (C.1) | the same | C3 pr_branch; C1 |
| `pr_unverified` | a reading | a current gh | the reading | the same | C3 pr_unverified |
| `push_destination` | a reading with destinations, or no github.com repository | the push URL set right | the reading reads the destinations (C.1) | the same | C3 push_destination; T3 |

## D. A next move the engine would refuse is not printed (R3); this plan only (T6)

### Sibling table D.1: every state in which a move is printed

`nextStep` is read by `brief`'s `next`, `collect` (with no run open), and the relay's wake-up ("Your move:"). In order:

| State | Move printed | Guide | Test that runs the command and shows the engine taking it |
|---|---|---|---|
| no plan | draft and `plan --file` | start | (no task to ask about: `nextStep(undefined)` only; `setPlan` is the command, every test takes it) |
| the plan abandoned | a new plan, `plan --file`, approved | start | D1's sibling: `abandon` then `setPlan` (D2 takes it) |
| the plan not approved (new) | `plan-show`, then `approve --hash H --owner-said` | start | D1: `approve(H)` taken |
| delivery blocked | tell the owner; `deliver` after the fix | stops | C3 (17 stops): `deliver` taken, the held send goes out |
| paused (new) | the owner's `resume` | run | D1: `resume()` taken |
| every task settled, tasks added and waiting (new) | `approve --hash <amendment>` | start | D1: `approve(am)` taken; then the send of T3 is the move |
| every task settled | the final account from `report` (read the kind of verification) | run | E1; `report` is read-only |
| `input_required` | the plan's answer, or the owner's question | stops | `tests/v0.13.0.test.ts` C1 (the move names no command the engine refuses) |
| a stop of the task (needs_owner, `awaiting_owner`, `blocked_external`, `delivery_unknown`) | the report names the exit (with the run decision when it holds) | stops | `tests/v0.13.0.test.ts` C1; `retry` and `resolve` tests of earlier versions |
| a run in flight, its task stopped (new) | that task's recovery | stops | as above |
| a run in flight (new) | wait for it (`t3_thread_wait runId=…`), then `collect --task` | run | D1: `collect` (tick with collect) taken |
| a report in, its checks not run (new) | `collect --task` runs them | run | `collect`/`checks` tests of earlier versions (B1 runs `collect` on the CLI) |
| the runs cannot cover the plan, not chosen (or none left) (B) | the decision: `spend`, `abandon`, `accept` | stops | B2: `spend` taken; B3: the send refused until then; B3 (guard): at zero left, `spend` refused and the limit stops the send |
| `reported_done` with evidence | `verify --task` | verify | B2 (after `spend`): `dispatchReview` taken; D1 |
| `needs_fix` | the repair, `dispatch --direction-file` | run | D1: the repair `dispatch` taken |
| another task waits for its review or repair (new) | that task's `verify` or repair | verify / run | D1: `dispatch` of the other task refused ("another task pending verification"), the repair taken |
| another task's work in the tree, unsettled (new) | settle that task first; the report names its exit | stops | `tests/v0.10.0.test.ts` D6 (red): the send waits (D6) |
| a task ready | `dispatch --task --direction-file` | run | D1: `dispatch` of T3 after the amendment |
| nothing to start | `report` | — | read-only |

### Sibling table D.2: every reading in `src/` that picks attempts or events by a task's id

| Reading | Where | Verdict |
|---|---|---|
| `brief`'s `resolutions` (attempts by task id) | `Director.brief` | was every plan's: now `a.planHash===t.planHash` (D2) |
| `runs()`'s run in flight per task (attempts by task id) | `Director.runs` | was every plan's: now the current plan's. Unreachable before: `setPlan` refuses while an attempt is unsettled, and an amendment moves its attempts to the new hash; filtered for the rule |
| the owner-notice twins (inbox events by task id and reason) | `Director.markOwnerNotified` | was every plan's: now the same plan (`planOf`) (D2) |
| `checkMs` (evidence by task id) | `Director.checkMs` | already the plan's chain |
| `resolve --task` (attempts by task id) | `src/cli.ts` | already `planHash` |
| `collect`'s open run, the report's open runs (attempts) | `src/cli.ts` | already `planHash` |
| `step`'s unsettled attempts → `task(a.taskId)` | `Director.step` | unsettled attempts are the current plan's (as for `runs()`) |
| `attention`, `eventOnce` ids | `Director.attention` | the id carries the plan hash |
| `deliverNotifications` → `nextStep(e.taskId,e)` | `Director.deliverNotifications` | `stale(e)` leaves out a notice of a replaced plan |
| `teamFor(id)` | `Director.teamFor` | the plan's own team record |
| the delivery record's `tasks[id]` | `brief`, `deliveryStep` | the record of the plan's chain |

## E. Texts (R4, R5) and every sentence (R6)

E.1: the map guide (a note enters when its task is verified; a task verified by its checks alone had no reviewer; `./director map` shows
which notes a reviewer read; where there is a reviewer it keeps a false one out), the run skill's step 5 and `nextStep`'s plan-complete move
(read the kind of verification from the record before describing a result). E.2: the map guide's row and first line gain "when
`./director report` says a file a map note relies on changed"; the sentence above the index says that the four guides and the run skill
begin with their `Read when:` line and that the other rows are files of their own form. E.3: `docs/evidence/v0.13.1/sentences.md` (27 rows:
the lead's 25 and the two sentences E.1 changes), read by `tests/v0.13.1.test.ts` E3 with the lead's cut ported from `lost.py`.

## F. The install says what it stopped (T7)

Step 4 records, for every manager whose relay file names a live process, which it is (`ps -o args=`: `watch --relay` is the relay; any other
`watch` was started by someone) and its pid, then stops it as before. After `DONE` (and after `NOT DONE`, and in every `STOPPED:` after step
4) it says per manager: the relay comes back with the next `./director` command; a watch is started again by whoever ran it. It starts
nothing itself.

## Departures from the plan

1. **`furnish` moved to `src/furnish.ts`.** The plan names "the `furnish` function in `src/cli.ts`". Deciding whole needs the decision as
   a value (for `--check` too), and A.2's order is proven by stopping a write in the middle, which needs a writer the test can pass.
   `src/cli.ts` keeps `furnish(dir)` as a one-line call.
2. **`CONSTRAINTS.md` and `notes.md` are written first.** A.2 lists the guides, forms, skills, `tool-docs.md`, `README.md`, then the index;
   it does not name these two. The index names both, so they come before it.
3. **`spend` is recorded per plan hash.** An amendment is a new hash (and brings its own runs): the choice is asked again. It is refused at
   zero runs left (nothing to spend; the limit's own exits apply), and the hold applies only while a run is left: at zero the limit stops a
   send as before (`run_limit`), which the plan keeps unchanged.
4. **The decision is one sentence for the plan.** Its third exit names the plan's task the owner may accept, also when another task is
   asked about. `tests/news-radar.test.ts` item 28 asserted "does not apply" under T3; changed (test-changes.md).
5. **With a task open a failed reading raises no stop.** C.2 speaks of judgements; a reading that failed is not one. It notes the time on a
   standing stop and changes nothing else; the step at completion reads again before anything is written.
6. **No gh call without a github.com repository.** C.5 says every call names its host; with no repository named there is nothing to name,
   and 0.13.0 called gh without `--repo` there (gh chose the repository and the host). Now gh is not called: the stop is `push_destination`
   (the remote names no GitHub repository), which 0.12.5 already raised for such a remote before any write. Two tests of 0.10.0 asserted the
   older stop in that case (`pr_branch` with the remote removed; `gh_unavailable` with a local remote and no gh): changed.
7. **More states in `nextStep` than D.1 names** (the sibling rule): no plan, an abandoned plan, a report whose checks have not run, a run in
   flight whose task is stopped, another task waiting for its review or repair (the engine refuses another send then), another task's work in
   the tree (the delivery gate refuses then).
8. **`docs/evidence/v0.13.0/rules.md`, one phrase.** A row of the 0.12.5 run skill's second table quoted the map guide's sentence that E.1
   corrects ("…`verified_done`, after the reviewer has seen it"); the phrase now quotes the corrected sentence. The test that reads the table
   is unchanged.
9. **The install's check before the package is touched runs the copy's `src/cli.ts` with node directly** (`--state "$M/instance/state.sqlite"`):
   the manager's own `./director` is pinned to the installed package, which is the old version at that point.

## Questions for the lead

1. **A task stopped at its repair limit counts two runs in `needed`** (`runs()`, unchanged). With 0.13.1 that can hold every send until the
   owner chooses, although accepting that task costs no run (`tests/v0.10.0.test.ts` D6 met it). The owner's decision is needed for that task
   anyway. Count it as zero runs when its finding is acceptable?
2. **`gh pr view URL --repo github.com/OWNER/NAME`** (and `gh pr edit URL --repo …`): 0.13.0 passed `--repo` with the URL too; whether a real gh
   accepts the host-qualified form beside a URL is not verified here.
3. **`spend` per plan hash** (departure 3): or per plan chain (an amendment keeps the choice)?

## Second verification by the lead (9 December 2026)

- **Question 1, answered by a change:** a task stopped at its repair limit needs no run, whatever the owner decides for it, so `runs()`
  counts none for it (it counted two). With the default run limit (tasks x (maxRepairs + 1) x 2) and `maxRepairs: 0`, two tasks, T1 at its
  repair limit: 2 runs left, and 4 "needed" as built, so the hold of B stopped T2 until the owner ran `spend`. That is a stop the owner did
  not choose: his rule is that the default limit stops only a task that needs more repairs than allowed. Now 2 left, 2 needed, nothing held.
  The two tests of 0.10.0 changed by the build for it are back, with the count asserted.
- **Question 2:** tried by hand with gh 2.89.0 here: `pr view URL --repo github.com/OWNER/NAME`, `pr list --repo github.com/OWNER/NAME`
  and `auth status --hostname github.com` are taken by gh and sent to github.com's API. This environment's proxy refused the calls there,
  so gh's answers were not seen. Not verified: an enterprise host configured in gh's environment.
- **Question 3:** per plan hash stays. An amendment changes what is needed; the owner's choice was about what he was shown.
- **The departures are accepted.** Departure 6 (no gh call when no github.com repository is named) and what was "seen and left" (with such
  a remote, `deliver` with a task open stops `push_destination` before the commit step) both write less, and are the limit the owner was
  told in 0.12.5: pull-request delivery needs a remote on github.com.
- **C.2 read closely.** With a task open the door is never reached (the step returns before it); a judgement that is not a stop clears a
  standing stop only after the readings it rests on were made in that step (the remote's branch when no request is open; the push
  destinations whenever the branch is not at the engine's head). Where the destinations are not read because nothing is to be pushed, the
  next step that has something to push reads them before it pushes.

## Not verified

- Against a real gh: the host-qualified `--repo`, `--hostname`, and that gh then reads github.com with an enterprise host configured.
- The install script on macOS (bash 3.2, `ps -o args=` there): `bash -n` and the suite's reading only. The rehearsals are the lead's.
- A live run of the run limit's hold with a manager in T3.
