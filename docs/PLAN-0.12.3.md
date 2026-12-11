# Plan for v0.12.3 — the fixes from the independent review of 0.12.2

**The owner's request (8 December 2026):** «نعم» [yes], in answer to the lead's question whether to write the plan and assign Opus to version 0.12.3, after the owner handed him a third independent review (of the 0.12.2 archive, SHA-256 `d5c403c9…59c1c4`) and the lead confirmed its findings in the code.

**Written by the lead. Built by Opus. Verified a second time by the lead, who also packages and rehearses the install.**

## What the review found, and what the lead confirmed

The review ran the 0.12.2 archive on Linux (473 tests, both properties, the whole crash sweep with the lead's counts, 26 real kills, an install from 0.12.1) and found what 0.12.2 set out to fix fixed as far as it was fixed. It then showed, with runs that reproduce them, three faults of one cause in the delivery of a pull request, one in the upgrade, one in the project map, and measured several limits. Its verdict: run under supervision in pull-request mode. Accepted.

The lead read the code for each and confirms:

| # | What the review showed | Where | Confirmed |
|---|---|---|---|
| R1 | A request recorded to `main`, then retargeted to `staging`: `deliver` passes, and the next description is written into the request that now targets `staging` | `publish` in `src/director.ts`: once `pr.url` is on record, the description is written to it and nothing about the request is read again | yes, by reading |
| R2 | A record made by 0.12.1 that had adopted a request to `staging`: the first relay step under 0.12.2 writes the description; `deliver` then reports `pr_base`, after the write | the same function: the base of an earlier record is looked up only `if(retry&&…)`, at an explicit `deliver` | yes, by reading |
| R3 | The recorded request closed, another opened for the same branch: the block clears, the report keeps showing the closed one, the new one is never taken | the same function: a recorded URL is never compared with what GitHub has now | follows from the code; the lead did not run it |
| R4 | An `adopt` of a new manager, waiting for T3 while `.upgrading` was written and the records were held, finished and created its record during the install | `src/cli.ts`, `adopt`: `new Director(state)` and `bind` after the wait; the mark is read only when a command starts, and the holder holds only records that exist | yes, by reading |
| R5 | A file with the same size and the same modification time in two worktrees, different content: the executor in the other tree got the note as `reviewed`, with no mark | `mapLook`: `if (s.size === e.size && s.mtimeMs === e.mtimeMs) return 'same'`, in whatever folder it looks | yes, by reading |
| R6 | 55 notes rejected by a reviewer: 50 removed, five stayed and were sent on | `judgeMap`: `r.mapWrong.slice(0,50)` | yes, by reading |
| R7 | A `gh` that gives no `baseRefName`: a request to `staging` is adopted and its description replaced | `findPr` gives `base: null`, and `publish` treats unknown as acceptable | yes; it is what PLAN-0.12.2 chose |

**Faults of the lead in this list.** R2 is a sentence of PLAN-0.12.2, part A ("looked up once, at the next explicit deliver"), which the builder implemented as written and the lead's own mutant then defended. R7 is a choice the lead made in the same part. R4 is a case the lead looked at in his second verification and left, having thought only of a record that exists and is held. R6 is the kind of silent cut that item E of 0.12.2 was about, in a place neither the builder's audit nor the lead's reading reached.

**The cause shared by R1, R2, R3 and R7.** The record of a pull request says what the engine saw when it adopted or opened it. Some paths then use the record as if it described GitHub now. The rule this version sets: *before the engine writes to a pull request, and whenever the owner asks for delivery, the request is read again, by its own address, and the engine acts on what it reads.*

## A — the pull request is read before it is written to

1. **One reading, used on every path.** A function in `src/delivery.ts` reads a request by its URL (`gh pr view URL --json …`) and gives one of: *as approved* (open, its head is the plan's branch in the same repository, its base is the plan's base); *another base* (open, base given and different); *closed*; *merged*; *base not given* (gh answered but without the base); *could not be read* (gh failed). `findPr` keeps looking by branch for an open request and says the same things.
2. **Before every write.** `publish` reads the recorded request before `gh pr edit`, whether the step comes from the relay or from `deliver`, and whatever the record already says about the base (present or absent, so a record from 0.12.1 or earlier is covered with no special case). The `if(retry&&…)` lookup of 0.12.2 goes away.
3. **At every `deliver`,** even when the description is not behind: the owner asked where delivery stands, and the answer is read, not remembered. A relay step with nothing to write does not call gh (no call per tick).
4. **What the engine does with what it read.**
   - *As approved:* writes, and the record keeps base, state and the time it was read.
   - *Another base:* no write; delivery is blocked `pr_base`, naming the request, the base on record and the base it has now, and the exits (change it back, or approve a plan for the other base).
   - *Closed:* no write to it, ever. If an open request from the plan's branch to the plan's base exists, it is adopted in the closed one's place (an event names both), and its description is written. If none exists, delivery is blocked `pr_closed`, naming the request and the exits (reopen it, or open one from the branch to the base: the next `deliver` adopts it). The engine does not open a new request over one the owner closed.
   - *Merged:* no write to it. If the branch has no commit the merged request lacks, nothing is blocked and the report says the request was merged. If it has (work verified after the merge), an open request to the plan's base is adopted as above when one exists; otherwise delivery is blocked `pr_merged`, saying that the later work is committed on the branch and which request was merged, with the exits. The engine does not open a second request by itself in this version.
   - *Base not given:* no adoption and no write; delivery is blocked `pr_unverified`, saying that this gh does not report the base and the engine therefore cannot tell that the request is the one approved, with the exit (a current gh). This replaces 0.12.2's "adopted as today".
   - *Could not be read:* no write in this step; counted and tried again exactly as a refused description is (the same interval, the same six tries, at once by `deliver`, the relay stays, the report says so). Not a block.
5. **What the owner sees.** `report`, `deliver --status` and the delivery line show the request with its state as last read (open, closed, merged) and never show a closed request as the plan's while an adopted replacement is on record.
6. **Every path to an outside write is listed** in the design note: for `gh pr edit`, `gh pr create` and `git push`, each caller, and the check that precedes it. (This rule exists because of R2: the check was at one door and the write had two.)

**Acceptance (red first on an untouched 0.12.2).** The review's four runs, as tests against the lab's gh (extended as needed: `pr view` by URL, state, retargeting, closing, merging): (a) recorded to `main`, retargeted to `staging`, a task added: nothing is written, `pr_base`, at a relay step and at `deliver`; (b) a record in the 0.12.1 shape (URL, no base) whose request targets `staging`: the first relay step writes nothing and blocks; (c) closed with an open replacement: adopted, described, the report shows the replacement; closed with none: `pr_closed`, nothing written, nothing created; reopened to the plan's base: delivery continues on the same request; (d) merged with nothing new: no block, the report says merged; merged with a later task: `pr_merged`, or the open replacement adopted; (e) gh without the base: `pr_unverified`, nothing adopted or written; (f) gh failing at the reading: no write, counted, tried again, bounded. And what must stay: a request as approved is written exactly as in 0.12.2, with one reading before the write; a relay step with nothing to write makes no gh call.

## B — a command that waited does not write during an upgrade

1. The mark (`.upgrading`, with its half-hour bound) and the version are checked not only when a command starts and when the record is taken for work, but **before the first write of any command that writes without taking the record for work**, `adopt`'s creation of a record included. The reading of the mark moves to where both `src/cli.ts` and the engine can use it.
2. A process that already holds the record for work is **not** stopped in the middle: it finishes what it began, and the install's holder, seeing it, refuses to hold (as today). A check at every transaction would turn an install into an unrecorded send; the design note says so.
3. `lease()` checks the mark as well as the version when it takes the record.
4. A refusal for an upgrade exits 3 with one sentence on every path, whether it came from the start of the command, from the first write or from the taking of the record.
5. The design note lists every command that writes outside the record's taking and where its check sits.

**Acceptance (red first).** The review's run: a manager with no record when the upgrade began; `adopt` waits for T3; the mark is written and the holder runs (`HELD 0`); the reply arrives: `adopt` exits 3, `state.sqlite` does not exist. And: `approve` that started before the mark and writes after it is refused and records nothing; a `dispatch` that holds the record when the mark appears finishes and records its send. The lead's rehearsal repeats the first with the real install script.

## C — the project map compares content where it has no earlier look

`mapLook` takes "same size and same time" as "the same" only in the folder the entry's look was taken in (the folder it was learned in, the root otherwise). In any other folder it compares content, within the hashing limit, and is `unknown` beyond it as today.

**Acceptance (red first).** The review's run: two worktrees, a file of equal size and equal time and different content, a note learned in one: the executor in the other receives it marked as changed, and the test reads the mark inside that executor's prompt.

## D — every rejection of a note that was shown is applied

`judgeMap` applies every valid `mapWrong` entry whose id was in the part shown to that reviewer; the bound is what was shown, not 50. What is not applied (an id that was not shown, a malformed entry) is counted and said in the event, as today for the others. The builder audits once more every `slice(0, N)` in `src/` on a list that code acts on, and names each in the design note: applied whole, or the rest said. The status line of a task that shows five of its details says how many more there are, not only `…`.

**Acceptance (red first).** The review's run: 55 notes shown and rejected with a reason: none is left and none is sent to the next task.

## E — the release

`install-0.12.3.sh` replaces `install-0.12.2.sh` (same steps); the seven test files that hold the version; the help line; `docs/expertise/engine.json` true and gaining what this version teaches; the guide (`README.md`) says what A changes for the owner in two or three sentences (what the engine reads before it writes to a request, and the four new stops and their exits), and what B now covers; the limits that stay are said where the guide lists limits.

## Not in this version

- A notice when the eleventh session asks a question, and the count of sessions past ten (measured by the review; far from the owner's use).
- The summary of a task keeping only the last fifty non-blocking findings of several review rounds.
- Opening a new pull request by itself after a merge.
- The recorded news-radar sample in `tests/fixtures` (the owner's decision before the repository is public).
- A live run with T3, a real GitHub and a real gh: the owner's machine.

## Method

1. Each fix has an acceptance test that fails on an untouched 0.12.2 and passes after; the red logs are kept in `docs/evidence/v0.12.3/`.
2. For every function changed, the function beside it that does the same kind of thing is read and named in the design note: fixed too, or not affected and why.
3. New since this review: for every check added, every path that reaches the same outside effect is listed, and the check is shown to precede each (A6, B5).
4. Mutants on separate copies, each checked to load: at least one per fix that takes the fix back out, one per new refusal, and one that moves each new check to only one of its doors.
5. `npm test`, `npm run typecheck`, `npm run test:property`, `npm run test:crash`, with full output saved. The crash sweep's counts will change (a reading before each write): the difference is explained against an untouched 0.12.2 run in the same place.
6. The lead verifies a second time, runs his own mutants, re-runs the suites, builds the patches, and rehearses the install: from 0.10.2, from 0.12.2 (with the review's waiting `adopt`), and from 0.12.3 to a copy of itself with the version raised.
