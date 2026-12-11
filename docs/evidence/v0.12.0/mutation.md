# v0.12.0: mutants

Each mutant is one or two exact text replacements in a fresh copy of the finished tree under the scratch folder (never in the tree), made by a driver that refuses a replacement whose text does not occur exactly once and that reports a copy which does not load as invalid rather than caught. The copy is then run against the tests named for it: `tests/v0.12.0.test.ts`, the map property (`tests/properties.test.ts`, 40 sequences in the first batch, 12 after), or the crash sweep of scenario c (`CRASH_SWEEP=all`, single and double stops). Log: `/home/claude/scratch/logs/v0120/14-mutants.log` (three batches).

**Result: 19 mutants; 18 caught; 1 survived, explained below as equivalent for every input a report can carry.** Two survivors of the first batch showed real gaps and were closed with assertions; the first batch's "learned from an accepted task" was an invalid kill and was redone.

| # | Mutant | What was changed (`src/director.ts` unless named) | Result | Caught by |
|---|---|---|---|---|
| 1 | M2: learned before verification | the execute branch of `completeAttempt` calls `learnMap` as soon as the report is collected | caught | A1 (learned when verified), A1 (nothing from a task that needs a fix …), A1 (collect) |
| 2 | M2: learned from an accepted task | `acceptFindings` calls `learnMap` on the task it accepts | caught (batch 2 and 3) | A1 (nothing from a task that needs a fix, failed, or was accepted); the map property, after the accept beat was added (batch 3, 12 sequences) |
| 3 | M2: learned twice after a crash | learning taken out of the verifying transaction: the tick learns, then delivery runs, then the offers are cleared in another transaction | caught | crash sweep c: a stop at `git symbolic-ref #16`, `git status #14`, `git rev-parse #24` (and others) leaves T1's entries with `count` 2 |
| 4 | M3: a rejected offer learned anyway | `judgeMap` writes `map_offer_rejected` but keeps the offer | caught | A1 (mapWrong) |
| 5 | M3: mapWrong changes the verdict | a pass that names any note in `mapWrong` becomes `needs_fix` | caught | A1 (mapWrong) |
| 6 | M4: a gone path is sent | `mapForSend` marks a gone entry but still sends it | caught | A1 (gone/changed), A1 (bounds), the map property |
| 7 | M4: a changed file is not marked | `mapForSend` passes `changed: false` always | caught | A1 (gone/changed), the map property (it requires sends with a changed mark) |
| 8 | M5: the part's bound exceeded | `projectMapPart` no longer checks the 3000-character room | caught | A1 (bounds), M4 (pure part) |
| 9 | M5: the entries' bound exceeded | the 300-entry eviction never runs | caught | A1 (bounds: 300 entries, the gone ones first) |
| 10 | M1: a malformed `learned` changes a task (combined) | the list guard removed and the catch rethrows: a non-list `learned` throws inside the collecting transaction | caught | A2 (the run's states and counts differ; the report is not taken) |
| 11 | M1: the list guard removed | `learned` that is not a list is read as one; the catch swallows the error | **survived in batch 1**, caught in batch 2 | A2, after the assertion added for it: each of the four malformed reports is told once in `map_offer_dropped` |
| 12 | M1: the catch rethrows | `mapOffers`' `catch` rethrows instead of keeping nothing | **survived** | equivalent; see below |
| 13 | own: a link that leads out is accepted | `mapStat` keeps only the `.git` test | caught | A1 (collect: `node_modules/link-out`) |
| 14 | own: mapWrong from a review the engine did not use | `judgeMap` acts on any review, inconclusive included | **survived in batch 1**, caught in batch 2 | A1 (mapWrong), after the assertion added for it: an inconclusive review's `mapWrong` removes nothing |
| 15 | own: offers not replaced by a later report | `afterExecution` keeps the earlier `mapOffer` when the new report offers nothing | caught | A1 (collect: "a report without the field leaves none") |
| 16 | own: checks-only marked reviewed | the checks-only branch learns as `reviewed` | caught | A1 (learned when verified) |
| 17 | own: line references allowed | the line-reference test removed from `mapOffer` | caught | A1 (collect) |
| 18 | own: the part after `<protocol>` | `renderPrompt` puts `<project_map>` after `<protocol>` | caught | A1 (learned when verified), M4 (pure part) |
| 19 | M7: the engine's map stale | in `docs/expertise/engine.json`, a name changed to one that occurs nowhere | caught | M7 |

The three marked "own" first (13, 14, 15) are where I thought the work was weakest: link handling (a symlink is the one way a path that looks inside the project is outside it), my own decision that a review the engine sets aside does not act on the map (the plan does not say it, so nothing tested it), and the plan's "a later report replaces them", whose failure would silently teach the map from an earlier, rejected round. Number 14 did survive, as did 11.

## The first batch's invalid kill

Number 2 as first written replaced `this.saveTask({...` with `this.saveTask(this.learnMap({...` and left a parenthesis open: the copy did not load, so every test failed and the driver recorded it as caught in one second. I found it by its time, rewrote the mutant to insert a whole call, and made the driver report a copy that does not load as invalid. Batch 2 ran it again: caught by A1. The map property did not catch it in 40 sequences (the path "offers waiting, a reviewer fails the work, the owner accepts" was rare in its generator); an accept beat was added to the property, and batch 3 shows it caught with 12 sequences.

## The survivor

**12, the catch rethrows.** `mapOffers` wraps its work in `try … catch { return []; }`. Every shape JSON can give `learned` (absent, null, a number, a string, an object, a list of anything) is handled by explicit tests before any operation that could throw: `Array.isArray` before `slice`, `typeof` before every string method, and `mapStat` catches its own file-system errors. No report reaches the catch, so making it rethrow changes nothing observable; the mutant is equivalent for every input a report can carry. The catch is kept because the plan's rule is that learning never costs a run or fails a task, and number 10 shows what happens when the guard and the catch are both gone: the report is never taken.
