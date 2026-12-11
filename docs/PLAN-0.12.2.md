# Plan for v0.12.2 — the fixes from the independent review of 0.12.1

**The owner's request (8 December 2026):** «نعم» [yes], in answer to the lead's question whether to assign Opus to version 0.12.2, after the owner handed him a second independent review (of the 0.12.1 archive) and the lead confirmed its findings in the code.

**Written by the lead. Built by Opus. Verified a second time by the lead, who also packages and rehearses the install.**

## What the review found, and what the lead confirmed

The review ran the 0.12.1 archive on Linux (439 tests, the property tests, the whole crash sweep, 26 real kills, an upgrade from 0.11.3) and found the suite sound and the approved text of a skill held as designed. It then showed, each with a run that reproduces it, three faults in the project map built the day before, and seven that are older. The lead read the code for seven of them and found each as described. The verdict of the review, that the package runs under supervision until these are fixed, is accepted.

**Faults of the lead in this list:** P4 is the same cut that 0.11.3 fixed in one function and left in the function beside it, which the lead did not look at. P7 is a promise the lead added in 0.11.3 without checking who keeps it.

## A — the pull request must be the one the owner approved

`findPr` (`src/delivery.ts`) adopts an open pull request from the plan's branch without looking at where it points. A plan approved for `main` adopted a request that targets `staging`, and the director showed `main`.

**Fix.** The lookup reads the request's base. A request whose base is not the plan's base is not adopted and not created over: delivery is blocked, and the reason names both branches and says what the owner can do (close or retarget that request, or approve a plan for the other base). The record keeps the base of the request it adopted or created. A record from an earlier version, which has no base written, is checked once at the next `deliver`.

**Acceptance.** Red first on 0.12.1 with the lab's GitHub stand-in holding a request to another base; nothing is adopted, nothing is created, the block names both branches; a request to the right base is adopted as before; the crash sweep passes with the new lookup.

## B — nothing old keeps running across an upgrade

Two gaps were shown. A manager folder that had no record when the install began is not held, and could approve a plan and start a task while the records were held. And a process that was already running the old code (a command waiting for the record, a relay started during the hold) went on with the old code after the files were replaced: one execute contract was sent in the old form.

**Fix, in two parts, both small.**

1. **A process acts only for the version it loaded.** Each time the engine takes the record for work (`lease()`), it compares the version it loaded with the version of the package on disk. If they differ it takes nothing, changes nothing, and ends with one sentence: the package was upgraded from X to Y while this process ran; run the command again. A relay that meets this ends, and the next command starts a relay of the new version as it does today.
2. **No command begins while the package is being replaced.** The install script writes a file `.upgrading` at the root of the package (its own process id and the time) before it takes the hold, and removes it after the installed package has been compared with the tested copy, and on every exit. The CLI refuses every command at its start while that file names a live process, with one sentence that says an upgrade is in progress. A file left by a process that no longer runs is ignored, so nothing is ever locked for good. The file is not part of the package (`.gitignore`, the backup, the publish guard).

**What this does not cover, said plainly in the guide:** both parts live in the engine, so they protect upgrades *from* 0.12.2 onward. The upgrade *to* 0.12.2 from an older version is still protected only by the hold. The remedy for that one upgrade is the instruction already given: no work in the managers while the install runs.

**Acceptance.** Red first on 0.12.1: (a) an engine object whose loaded version differs from the package's refuses to dispatch and records nothing, and the same for a relay tick; (b) with `.upgrading` naming a live process, `approve`, `dispatch` and `watch` are refused and nothing is recorded, for a manager with a record and for one without; with the file naming a dead process the commands run; (c) the install script is read for the order (file written, hold, backup, patch, compare, file removed, release, refresh) and for removal on every exit; (d) a real run of the script's hold path shows a command refused for the upgrade and working after it.

## C — the project map tells the truth about which files it speaks of

1. **A worktree.** The engine lets a task run in an authorized worktree, but the map looked at the project's root in every case: a note learned in a worktree was stored with the hash of the root's file, and a note about a file that exists only in the worktree was dropped. **Fix:** an offer is checked, and its file hashed, in the workspace of the session that did the work; a send compares each entry with the file in the workspace of the session it is sent to (absent there: not sent; different there: sent with the words that say so). An entry is marked gone only when its path is absent from the root and from every authorized workspace. `map` shows where an entry was learned when that is not the root.
2. **A rejected id.** When a reviewer's `mapWrong` named an id that was both offered again and already stored, the offer was dropped and the stored entry stayed and was sent again. **Fix:** a rejected id removes the offer and the stored entry, in the same transaction, with both events. The verdict is untouched, as before.
3. **A file that grew.** A file whose size changed was called the same when the new size was over the hashing limit. **Fix:** a different size is `changed` before anything else; when content cannot be compared (no stored hash, or over the limit with the same size) the answer is a fourth one, `unknown`, shown as such by `map` and sent with words that say the engine could not compare.

**Acceptance.** Red first on 0.12.1 for each; the map property test gains a second workspace; the 0.12.0 and 0.12.1 map tests pass unchanged except where they asserted the old answer, each such change listed.

## D — the pull request's description follows its text, not the commit

The engine decides that the description is up to date by comparing a commit id. Three faults follow: a task that adds no commit (checks only) never enters the description; a record written by 0.11.2, where a failed update was stored as done, stays wrong; and the report promises another try "after ten minutes" when the relay has already ended with the plan.

**Fix.** The engine keeps the SHA-256 of the description it last wrote successfully and compares that with the description it would write now. A record with no such hash is behind by definition, so every older record is corrected by its next delivery step. The retry rules of 0.11.3 stay (at once by `deliver`; otherwise no sooner than ten minutes after the last try), keyed by the text. **The promise is made true:** a relay does not end while a description is behind after a refused update, until six tries have been refused; then it ends, and the report says that no further try will be made by itself and gives the command.

**Acceptance.** Red first on 0.12.1 for the three faults (the second with a record written in the 0.11.2 shape); the description is deterministic (the same record gives the same text and hash); the crash sweep passes, with the refused-update scenario; the relay's stay is bounded and tested with a moved clock.

## E — the repair message names every failed check

`failedChecksReport` cuts its list of checks to a third of the limit and then the whole message to the limit, silently: with 75 failed checks the worker was told of 50. **Fix:** the same rule as the reviewer's section since 0.11.3: every failed check is named with its exit status; outputs share the room; a check whose output is left out is named in a line that says so. The builder also reads every other place in `src/` that cuts a text to a length, and lists in the design note which ones cut silently and what was done about each.

**Acceptance.** Red first on 0.12.1 with 75 failed checks; a property over 1 to 200.

## F — smaller things

- **The skill warning** (`skillDrift`, the report line): it says that an amendment adds new tasks with the new text, and that a task already approved keeps the text approved with it.
- **`.before-refresh`.** A later upgrade replaced a manager's kept customization with the previous shipped text. **Fix:** `refresh` records the hash of every file it writes (one small file in the manager folder). A file that still has the hash of what was shipped is replaced with no copy kept, because there is nothing of the manager's in it. A file the manager changed is kept beside the new one, and an existing kept copy is never overwritten: the next free numbered name is used. A manager folder from an older version, which has no such record, is treated as changed.
- **The guide's examples:** the folder after `--dir` and the folder after `cd` in double quotes.
- **The install script** says "this machine", not "this Mac".

## Not in this version

- The recorded news-radar sample, which the review names again: whether to replace it before the repository is public is the owner's decision.
- Live runs (T3 sessions, a real pull request, a notification on the phone): they come after this version is installed.

## Method

1. Each fix has an acceptance test that fails on an untouched 0.12.1 and passes after; the red logs are kept.
2. For every function changed, the function beside it that does the same kind of thing is read and named in the design note: fixed too, or not affected and why. (This rule exists because of P4.)
3. Mutants on a separate copy: at least one per fix that takes the fix back out, one per new refusal.
4. `npm test`, `npm run typecheck`, `npm run test:property`, `npm run test:crash`, with full output saved.
5. `docs/expertise/engine.json` stays true and gains what this version teaches.
6. The lead verifies a second time, runs his own mutants, re-runs the crash sweep, builds the patches, and rehearses the install: from 0.10.2, from 0.12.1, and from 0.12.2 to a copy of itself with the version raised, so that part B is exercised by a real upgrade *from* a version that has it.
