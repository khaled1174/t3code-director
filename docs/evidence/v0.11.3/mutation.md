# Mutants for 0.11.3

Each mutant is one exact replacement in its own copy of the finished tree (`/home/claude/scratch/v0113-work/mutants/<id>`, outside the package), followed by the tests named for it; it is caught when they fail. Runner: `/home/claude/scratch/v0113-work/mutants.py`. Log: `/home/claude/scratch/logs/v0113/14-mutants.log`. 26 mutants: 24 caught, 2 survived (M22, M23; both explained below as equivalent in what they can change).

| Mutant | What was changed | Caught | By which test |
|---|---|---|---|
| M1 | F1 part 1 out: the check reads the rows before its wait, the holder after it (0.11.2) | yes | F1: the check reads the holder and the rows together after its wait |
| M2 | F1 part 2 out: `--hold` ignored (read as the check mode) | yes | F1: --hold holds every named record; F1: --hold lets go …; F1: --hold refuses and holds nothing …; F1: SIGKILL … |
| M3 | F2 out: `checkResultsReport` as in 0.11.2 | yes | F2: 75 checks; F2: a failing check among 75; F2 property |
| M4 | F3 out: `bodyFor` moves to the head whether or not the edit succeeded | yes | F3: a refused description update is told …; F3: one failure event per head; and the crash sweep's scenario g (its run without a stop: the description is not the final report) |
| M5 | F5 out: `refresh` copies the skills over the manager's copies | yes | F5: refresh keeps a changed SKILL.md |
| M6 | guard: `--hold` does not look for the lease table | yes | F1: --hold refuses a record without a lease table and creates nothing |
| M7 | guard: `--hold` does not let go of the records it took when a later one is refused | yes | F1: --hold refuses and holds nothing when one of two managers … |
| M8 | refusal: `--hold` does not refuse a live relay | yes | F1: --hold refuses and holds nothing … (the relay case) |
| M9 | refusal: `--hold` does not refuse a live holder | yes | F1: --hold refuses and holds nothing … (the live holder case) |
| M10 | guard: `--hold` does not let go when its stdin ends | yes | F1: --hold lets go when its stdin closes and on SIGINT |
| M11 | guard: `--hold` does not catch SIGTERM (killed by it, its rows stay) | yes | F1: --hold holds every named record … after SIGTERM |
| M12 | F2: the failed checks not first | yes | F2: a failing check among 75; F2 property |
| M13 | F2: no line naming the checks left out | yes | F2: 75 checks; F2 property |
| M14 | F2: a section shown in part does not say so | yes | F2 property |
| M15 | F3: the failure told at every try, not once per head | yes | F3: one failure event per head |
| M16 | F3: `deliver --status` does not say the description is behind | yes | F3: a refused description update is told … |
| M17 | F3: the report does not say it | yes | F3: a refused description update is told … |
| M18 | script: the records let go only on exit, not before the refresh | yes | F1: the install script … |
| M19 | script: no EXIT trap | yes | F1: the install script … |
| M20 | script: step 5 run with the holder's pipe open in its commands | yes | F1: the install script … |
| M21 | script: the holder not confirmed alive before the patch | yes | F1: the install script … |
| M22 | own choice: `--hold` takes the record with a deferred `BEGIN` instead of `BEGIN IMMEDIATE` | no | — |
| M23 | own choice: the check reads holder and rows after the wait, but in two statements without a transaction | no | — |
| M24 | own choice: the failed checks share one share with all the others | yes | F2: a failing check among 75 |
| M25 | own choice: the guide's loop with an inline `--direction "..."` again | yes | D3: the guide's manager loop runs as written |
| M26 | own choice: `AGENTS.md` back to "line 3" | yes | D5: AGENTS.md says where the marker and the contract are |

## The two that survived

**M22 (deferred `BEGIN` in `--hold`).** The record is in WAL mode (the engine sets it). A deferred transaction that has read and then writes fails with "database is locked" if another connection committed after its read began; it cannot write over a row another command wrote in between. So the mutant changes the outcome of a race from "wait, then decide" to "refuse as unreadable (exit 3)", never to a wrong hold. A test would have to put another process's commit between two statements inside the holder process; there is no deterministic way to do that from outside it. No test was added. `BEGIN IMMEDIATE` is kept because it waits (busy timeout) instead of failing.

**M23 (no read transaction in the check).** The engine records an attempt inside the lease and removes the lease row afterwards, in a later commit. The check reads the holder first and the rows second. If it sees no live holder, any attempt written while the record was held is already committed, and the rows read after it include it; if it sees a live holder, it refuses. So with the engine's order of writes, the two statements reach the same decision as the transaction. The transaction is kept because it does not depend on that order. No test was added: no interleaving of the engine's own writes tells the two apart.

## Mutants of the first batch that were not valid

The first run of the batch (stopped, not counted above) had an M4 that left an `else` without its `if`: the file did not load, so its "caught" meant nothing. It was corrected (the edit's success no longer guards the record, the failure branch kept) and run again. The same run showed that a test failing while a `--hold` process was alive left the test file waiting for that process; the F1 tests now kill, when the file ends, every process they started.
