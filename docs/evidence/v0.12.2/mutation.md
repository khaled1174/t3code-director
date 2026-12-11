# v0.12.2: mutants

Each mutant is a separate copy of the tree (`/home/claude/scratch/v0122-work/mut/<id>`, `node_modules` linked) with one change, applied only when its text occurs exactly once. Before its tests run, `src/director.ts` and `src/delivery.ts` are imported and `src/cli.ts help` is run (a mutant of the install script is checked with `bash -n`); a mutant that does not load would be reported as such, and none was. Then the test files named for it run, filtered to the tests about the item. The runner is `/home/claude/scratch/v0122-work/mutants.py`; the batch log is `/home/claude/scratch/logs/v0122/14-mutants-batch1.log`. The final batch, run after the last change to any file, is in the report to the lead (`14-mutants.log`).

One per fix that takes the fix back out (A, B version check, B upgrade file, C1, C2, C3, D hash, D relay bound, E, F refresh), one per new refusal or block (`pr_base`: A1; `Upgraded`: B1; the exit 3 of `.upgrading`: B3), and three of my own aimed where I thought the work weakest (O1 to O3).

| Mutant | What was changed | Result | Caught by |
|---|---|---|---|
| A1 | publish adopts a request whatever its base (the base check taken out) (`src/director.ts`) | caught | A: an open pull request from the branch to another base is not adopted and no other is created; the block names both bases; A: a pull request to the plan's base is adopted as before, with its base on record; one retargeted by the owner is adopted at deliver |
| A2 | an earlier record (URL, no base) is not looked up at deliver (`src/director.ts`) | caught | A: a recorded pull request with no base is looked up at the next deliver: another base blocks, the plan's base is written |
| A3 | findPr ignores baseRefName (base always unknown) (`src/delivery.ts`) | caught | A: an open pull request from the branch to another base is not adopted and no other is created; the block names both bases; A: a pull request to the plan's base is adopted as before, with its base on record; one retargeted by the owner is adopted at deliver; A: a recorded pull request with no base is looked up at the next deliver: another base blocks, the plan's base is written |
| B1 | lease() does not compare the versions (`src/director.ts`) | caught | B1: an engine whose loaded version differs from the package on disk refuses a dispatch and a tick and records nothing; B1: a relay running the old code ends when the package on disk is upgraded, without writing |
| B2 | the relay does not end on Upgraded (records a relay error and goes on) (`src/cli.ts`) | caught | B1: a relay running the old code ends when the package on disk is upgraded, without writing |
| B3 | the CLI never reads .upgrading (`src/cli.ts`) | caught | B2: .upgrading naming a live process refuses approve, dispatch and watch (exit 3, nothing recorded); a dead one or garbage is ignored |
| B4 | a .upgrading naming a dead process still refuses (`src/cli.ts`) | caught | B2: .upgrading naming a live process refuses approve, dispatch and watch (exit 3, nothing recorded); a dead one or garbage is ignored |
| B5 | the install script does not remove .upgrading on exit (`docs/install/install-0.12.2.sh`) | caught | F1: the install script: relays stopped, hold, backup, patch, compare, release, refresh; the holder ends on every exit; B2: the install script: .upgrading written, hold, backup, patch, compare, .upgrading removed, release, refresh; removed on every exit |
| B6 | the install script removes .upgrading only after the release (refresh then runs with it) (`docs/install/install-0.12.2.sh`) | caught | B2: the install script: .upgrading written, hold, backup, patch, compare, .upgrading removed, release, refresh; removed on every exit |
| C1a | learnMap hashes the file in the root, not the worker's workspace (`src/director.ts`) | caught | C1: a note learned in a worktree is kept and hashed in the worktree, and the entry says where it was learned; C1: a note about a file in both folders, learned in the worktree, carries the worktree file's hash; C1: each send judges the map in its own session's folder; an entry is marked gone only when no authorized folder has its path |
| C1b | mapOffers checks a path in the root (`src/director.ts`) | caught | C1: a note learned in a worktree is kept and hashed in the worktree, and the entry says where it was learned; C1: each send judges the map in its own session's folder; an entry is marked gone only when no authorized folder has its path |
| C1c | a send judges entries in the root, not the receiving session's folder (`src/director.ts`) | caught | property: the map learns only from verified work, never sends a path that is gone, and its part stays within its bound (12 sequences, seeded); C1: each send judges the map in its own session's folder; an entry is marked gone only when no authorized folder has its path |
| C1d | an entry is marked gone when absent from the receiving folder alone (`src/director.ts`) | caught | C1: each send judges the map in its own session's folder; an entry is marked gone only when no authorized folder has its path |
| C2 | a rejected id that is offered stops there (the stored entry stays) (`src/director.ts`) | caught | C2: a rejected id that is both offered and stored removes the offer and the entry, with both events; the verdict is unchanged |
| C3a | a different size is not checked first (`src/director.ts`) | caught | C3: a file that grew past the hashing limit is changed; one that cannot be compared is unknown, shown and counted as such |
| C3b | a file that cannot be compared is called the same (`src/director.ts`) | caught | C3: a file that grew past the hashing limit is changed; one that cannot be compared is unknown, shown and counted as such |
| C3c | unknown is not counted (`src/director.ts`) | caught | C3: a file that grew past the hashing limit is changed; one that cannot be compared is unknown, shown and counted as such |
| D1 | the description is judged by the head again (bodyFor), not by its text (`src/director.ts`) | caught | D1: a task that adds no commit still enters the pull request's description; D2: a record in the 0.11.2 shape, whose refused update was stored as done, is behind and is corrected by its next delivery step |
| D2 | no bound on the relay's tries (`src/director.ts`) | caught | D3: delivery steps try a refused description again at most six times for the same text; then only deliver, and the report says so |
| D3 | the relay does not stay for a refused description (`src/cli.ts`) | caught | D3: the relay stays while a refused description will be tried again, and ends when six tries were refused |
| D4 | the report promises a next try with no relay running (`src/cli.ts`) | caught | D3: delivery steps try a refused description again at most six times for the same text; then only deliver, and the report says so |
| D5 | a refused try is not counted (bodyTries stays at 1) (`src/director.ts`) | caught | D3: delivery steps try a refused description again at most six times for the same text; then only deliver, and the report says so |
| D6 | an adopted request's description is not written (bodyHash set at adoption) (`src/director.ts`) | caught | A: a pull request to the plan's base is adopted as before, with its base on record; one retargeted by the owner is adopted at deliver |
| E1 | failedChecksReport cuts its list again (a third of the limit) and the whole message (`src/director.ts`) | caught | 17: the repair prompt names every failed check, however long their output; E: 75 failed checks: every check is named with its exit status, and each has its output or is named as left out for room; E property: 1 to 200 failed checks: each named with its exit; each has output or is named left out; partial output says so; bounded |
| E2 | a partial output is not said (`src/director.ts`) | caught | E property: 1 to 200 failed checks: each named with its exit; each has output or is named left out; partial output says so; bounded |
| E3 | reviewFindings keeps the reviewer's order past 50 (blocking ones can be dropped) (`src/director.ts`) | caught | E: a fail whose only blocking finding comes after 50 others is a fail; the repair names it and says how many were left out |
| E4 | a secret-path list is cut at 20 silently again (`src/director.ts`) | caught | E: a delivery block names 20 paths and how many more; the description counts the advisories past ten; the reviewer is told of responses past 20 |
| F1 | refresh keeps a copy of a file still as shipped (`src/cli.ts`) | caught | F: refresh replaces a file still as shipped without a copy, keeps a changed one under the next free name, and never overwrites a kept copy |
| F2 | a kept copy is overwritten (no numbered names) (`src/cli.ts`) | caught | F: refresh replaces a file still as shipped without a copy, keeps a changed one under the next free name, and never overwrites a kept copy |
| F3 | a copy is written although a kept copy has exactly that content (`src/cli.ts`) | caught | F: refresh replaces a file still as shipped without a copy, keeps a changed one under the next free name, and never overwrites a kept copy |
| F4 | the record of what was shipped is not written (`src/cli.ts`) | caught | F: refresh replaces a file still as shipped without a copy, keeps a changed one under the next free name, and never overwrites a kept copy; F: with no record of what was shipped, or an unreadable one, every file that differs is kept; the record is then written; F: the skill warning says an amendment adds new tasks with the new text and an approved task keeps its approved text |
| F5 | the skill warning says amend again for the approved tasks (`src/director.ts`) | caught | F: the skill warning says an amendment adds new tasks with the new text and an approved task keeps its approved text |
| O1 | .upgrading is read only for a manager that has a record (moved after the record check) (`src/cli.ts`) | caught | B2: .upgrading naming a live process refuses approve, dispatch and watch (exit 3, nothing recorded); a dead one or garbage is ignored |
| O2 | a gone mark is never cleared when another authorized folder has the path again (`src/director.ts`) | survived the first batch; caught after a test was added | C1: a gone mark is cleared at a send when another authorized folder has the path again |
| O3 | prBody varies: it carries the time it was made (`src/director.ts`) | caught | F3: a refused description update is told, not recorded as done: deliver updates the same pull request afterwards, and only one exists; F3: one failure event per head, however many times the edit is tried and refused; F3: a refused description update is not tried at every delivery step: again after the interval, at once by deliver; A: a pull request to the plan's base is adopted as before, with its base on record; one retargeted by the owner is adopted at deliver |

## The survivor

O2 (a gone mark not cleared when another authorized folder has the path again, while the send goes to a folder that does not) survived the first batch: no test sent a task to a folder without the path while another folder had it again. It is not equivalent: the mark is what the map's bound removes first, so a stale mark can push out an entry that is still true in a worktree. The test "C1: a gone mark is cleared at a send when another authorized folder has the path again" was added; it fails on an untouched 0.12.1 (`01-red-C1.log`) and catches O2 (the line appended to the batch log).

## Not covered by a mutant

- `upgrading()` counting a permission error as alive: making it count as dead cannot be told apart here (every process the tests can name belongs to the same user).
- The audit fixes of item E other than E3 and E4 (the lists of the drift and protected details, the brief's changed files, the errors that name who is still at work, the advisories past ten and the responses past twenty): the last two are asserted by a test; the others are not each tested.

## Second verification (the lead): 17 more mutants

Different from the 35 above, each on its own copy, each checked to load, run against `tests/v0.12.2.test.ts`, `tests/v0.12.0.test.ts` and `tests/v0.11.3.test.ts`. Twelve were caught as the tree stood; five survived, a test was added for each, and all seventeen are caught now.

| # | The fault put in | First run | Caught by |
|---|---|---|---|
| L1 | where an entry was learned is ignored when it is looked at now (`mapLookAny`) | caught | C1: a note learned in a worktree is kept and hashed in the worktree |
| L2 | the version is read once, before the wait, not at each try to take the record (`lease`) | **survived** | B1 (lead): a command waiting for a busy record is refused when the package changes while it waits |
| L3 | a package.json that cannot be read passes the version check | caught | B1: an engine whose loaded version differs from the package on disk refuses |
| L4 | one try more than the bound (`<=` for `<`) | caught | D3: at most six times for the same text |
| L5 | refused tries of an earlier text are carried to a new text | **survived** | D3 (lead): refused tries are counted for the text refused; a new text starts at one |
| L6 | an earlier record's base is looked up at every delivery step, not only at deliver | caught | A: a recorded pull request with no base is looked up at the next deliver |
| L7 | a base gh does not give blocks the delivery | caught | A: a gh that does not give baseRefName: adopted as today |
| L8 | `upTo` says nothing of the rest | caught | E: a delivery block names 20 paths and how many more |
| L9 | a confirmed entry keeps the folder it was first learned in, with the new folder's hash | **survived** | C1 (lead): a note learned in a worktree and confirmed from the project folder is then judged in the project folder |
| L10 | the interval between tries is not kept | caught | F3 (two tests of 0.11.3) and D3 |
| L11 | the upgrade mark exits 1, not 3 | caught | B2: .upgrading naming a live process refuses (exit 3) |
| L12 | a kept copy is compared only under its first name (a content kept as `.2` is copied again) | caught | F: refresh replaces a file still as shipped without a copy |
| L13 | a constraints file on record as shipped is not replaced | **survived** | F (lead): a constraints file on record as shipped is replaced by a later version's text |
| L14 | a refused edit is recorded as written | caught | six tests (F3 of 0.11.3, D3) |
| L15 | a request adopted by a delivery step has no base on record | **survived** | A (lead): a request adopted by a delivery step, not by deliver, has its base on record at once |
| L16 | `mapPlaces` is the root alone | caught | three C1 tests |
| L17 | the opened request's description hash is not recorded | caught | D: the hash on record is the hash of the text last written |

L15 was close to harmless (the base would be written by the next `deliver`), and is tested because the plan says the base is on record from the step that adopts. The others changed what the owner sees or what the engine does.

The same run showed one test that could fail for a reason of its own: `B1: a relay running the old code ends...` wrote the copy's package.json in place, and a relay that read it half-written ended with the other sentence ("is being replaced") while the test expected "was upgraded". The engine was right both times; the test's helper now puts the file in place whole (written beside, renamed).

