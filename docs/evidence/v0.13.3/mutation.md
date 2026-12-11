# v0.13.3: mutants

Each mutant was made on its own copy of the tree under `/home/claude/scratch/v0133-work/mut/<id>/` (the tree copied without `node_modules`,
which is linked), by one exact replacement in one file (`/home/claude/scratch/v0133-work/mutants/<id>.py`); the copy was checked to load
(`npx tsc --noEmit`, and `src/cli.ts help`) before its tests ran. The runner is `/home/claude/scratch/v0133-work/mutate.sh`; the tests a
mutant runs are in `mutants/<id>.tests` (a test file and a name pattern); each result is `/home/claude/scratch/logs/v0133/mutants/<id>.log`
(with the full test output in `<id>.log.full`), and the passes are `mutants-pass1.log`, `mutants-pass2.log`, and the third run of
`A7-engine-short-over` (`A7-engine-short-over.log`; the second is kept as `A7-engine-short-over.pass3.log`). The properties ran at
`PROP_RUNS=100` and `GATE_RUNS=100`. At least one mutant per numbered item of A to C, and the five the plan names for A (marked ★).

| Id | Item | The change | Caught by |
|---|---|---|---|
| A1-silent-return ★ | A.1 | the key without the occurrence (a returning stop made silent) | A1; N41, N42, N43, N44, N65 … N68 |
| A1-count-not-kept | A.1 | the occurrence always 1 | A1; N41, N65 |
| A2-diag-in-identity ★ | A.2 | the key's digest of the whole detail, diagnostics included | A2 |
| A2-tail-window | A.2 | `G.tail` as 0.13.2 (Node's lines inside the window) | A2 |
| A3-over-sent ★ | A.3 | `deliveryOver` false when no stop stands (a notice whose occurrence is over sent) | A3 (two stops then merged); N33, N35, N57, N59 |
| A3-manager-told | A.3 | `stale()` without `deliveryOver` (the manager told of an occurrence over) | A3 (the manager) |
| A4-missing-episode-ended ★ | A.4 | `shortOver` reads a missing episode as ended | pass 1: **survived** the fixture tests (an episode is made before every hand-over by `shortStep`); a test added (A4: a notice of 0.13.1 waiting with the plan paused, where no episode is made; red on 0.13.2, `red/03-red-A4-paused-untouched-0.13.2.log`); pass 2: caught by it |
| A4-adopted-sent-twice ★ | A.4 | `shortStep` makes a new notice even when an earlier version's stands | A6 (short-0.13.1-waiting, both leads) |
| A4-order-by-lead | A.4 | the episode made in the engine's hold only, as 0.13.2 | A6 (short-0.13.1 and short-0.13.2 under the manager's lead); N01 … N08 |
| A4-delivery-old-over | A.4 | a delivery notice of 0.13.2 always judged over | A6 (stop-0.13.2-waiting, both leads) |
| A5-late-not-owed | A.5 (departure 2) | 0.5.0's rule for every kind (a notice made before notifying was on is not owed) | N02, N26, N50 |
| A6-sent-not-adopted | A.6 | only a waiting notice of 0.13.1 is adopted (a sent one is not, so a new one is made and sent) | A6 (short-0.13.1-sent, both leads) |
| A7-gate-over-sent | A.7 | as A3-over-sent, run against the gate property only | the gate property: "delivery stopped" received while no stop stands |
| A7-engine-short-over | A.7 | `shortOver` false for a shortage (a notice of an ended shortage sent at hand-over) | pass 1 and 2: **survived** the engine's property: its cycle always ran a step first, which ends the episode and marks its notices, so the check at hand-over never decided. The property changed (test-changes.md): a hand-over without a step (as when a cycle's step fails), the `amendUntold` beat hands over with no step and notifying on, and `shortWithdrawn > 0` is required at 100 sequences; an example test added (A3: a shortage notice waiting when the owner accepts and no step runs). Pass 3: caught by the coverage requirement only (the random sequences did not meet the case); pass 4: caught by the example test, and by the property's receiver ("a shortage message received while no shortage stands") |
| A8-attention-once | A.8 (S01) | a task's stop never told again once its key exists | S01 (check_interrupted), S01 (source drift) |
| A8-ended-once | A.8 (S07) | `ended:` never told again | S07 |
| A8-unsure-once | A.8 (S08) | `unsure:` never told again | S08 |
| A8-idle-key | A.8 (S12) | the idle wait's start out of the key | S12 |
| B1-try-revoked | B.1 | `tryDue` without the plan's approval | B1 (authorization revoked) |
| B2-choice-skips-limit | B.2 | `acceptChoice` as 0.13.2's run line (a task at its repair limit passed over) | B2; B2r B23r, B23c |
| B2-rest-unsaid | B.2 | the run line's sentence on what stays short left out | B2 |
| C1-dir-unchecked | C.1 | a folder to make not checked | C1 (both) |
| C2-stopped-unread | C.2 | `stop_watch` does not read whether the process is gone | C2 (a watch that does not die) |
| C2-folder-launcher | C.2 | `stop_watch` through the folder's `./director` | C2 (a launcher without its execute bit) |
| C3-readme-wide | C.3 | README's wider claim back | C3 |
| C4-gnu-sed | C.4 | a `sed -i` without suffix in the install script | C4 |

26 mutants. First pass: 24 caught, 2 survived, each of which led to a test (and, for the second, a change to the engine's property);
both are caught since. None survives.

## The lead's mutants (second verification)

On separate copies of the lead's tree (the builder's tree with the lead's three changes), each checked to load, each run against
`tests/v0.13.3.test.ts` and `tests/v0.13.2.test.ts`. Logs: `/home/claude/scratch/v0133-verify/R*.log`.

| Id | The mutant | First run | Now caught by |
|---|---|---|---|
| R2 | a notice of 0.13.2 whose facts are not those on the record is sent all the same | **survived** | A4 (lead): a stop notice of 0.13.2 waiting, the stop standing with other facts |
| R3 | a notice of 0.13.1 is not adopted: a new one is made beside it | caught | A6 (five tests) |
| R4 | a shortage or a stop noted before notifying was switched on is never owed | caught | the notice table (30 cells) |
| R5 | a stop that stands is given a new key at every call | caught | S08 |
| R6 | the builder's S01: every task stop told at every return | caught | S01 (lead): a run that cannot be read |
| R7 | the wait of an ended turn is not reset when the run is seen running | caught | S07 (lead): moments between turns |
| R8 | nor when sub-agents are at work again | **survived** | S07 (lead): a moment before the sub-agents were at work |
| R9 | the occurrences are not counted on the record | caught | A1; the notice table (ten tests) |
| R10 | only a whole diagnostic line is taken out of the facts, not a part of a joined line | **survived** | A2 (lead): a diagnostic joined to a fact |
| R11 | a next try is promised with the plan's approval revoked | caught | B1 |
| R12 | what stays short after an accept still counts the accepted task | **survived** | B2 (lead): what stays short after an accept |
| R13 | a folder to make is not asked whether its parent can be written | caught | C1 |
| R14 | the notify pass does not check a notice when it hands it over | caught | A3; A6 (fourteen tests) |
| R15 | the manager is told of a delivery stop that is over | caught | A3 (the manager's notice) |
| R17 | the install says the watch stopped without reading the process | caught | C2 (a watch that does not die) |
| R18 | the manager's idle wait is not reset while nothing waits for it | caught | S12 |
| R19 | Node's diagnostics are counted inside the window of the last lines | caught | A2 |
| R20 | a delivery notice with an occurrence is never over while any stop stands | **survived** | A3 (lead): raised, cleared and raised again before any hand-over |
| R21 | `shortStep` makes an episode while the plan is paused or not approved | **survived** | none: see below |
| R22 | an `ended_without_result` that stands is given a new key at every cycle | **survived** | S07 (lead): while it stands, cycle after cycle |
| R23 | the report's sentence for a description an earlier version wrote for this commit is the old one ("describes X, not the last commit X") | caught (made after the change) | delivery (lead) |

21 mutants: 13 caught at once, R23 made with its change and caught; 7 survived. Six of them were statements of the plan that no test held: a test was written or extended for each
(of the nine tests named "(lead)": three hold the lead's changes to the notices, and with them R8 and R22; four are for R2, R10, R12 and R20), and each is caught since (`R2b`, `R8b`, `R10b`, `R12b`,
`R20b`, `R22b`). **R21 is not caught and is left as it is.** The lead looked for a case in which it differs for the receiver and found
none: while a plan is paused or not approved no review is taken and no check is run; a run that fails then for the provider's reason is
not counted, so no shortage begins; and a waiting notice of an earlier version is sent once either way (the builder's A4). The guard
stays in the code, held by no test.

