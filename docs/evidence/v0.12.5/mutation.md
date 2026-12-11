# v0.12.5: mutants

Each mutant is one textual change on a separate copy of the working tree (`/home/claude/scratch/v0125-work/mut/<id>`, `node_modules`
linked), made by `/home/claude/scratch/v0125-work/mutate125.py`, which refuses a change whose text does not occur exactly once. Each copy was
checked to load (both `src/delivery.ts` and `src/director.ts` imported) and type-checked, then the test files named were run in order until
one failed. "Caught" means a test failed. Full output of every run: `/home/claude/scratch/logs/v0125/mutants/<id>--<file>.log`; the results:
`/home/claude/scratch/logs/v0125/14-mutants-final.jsonl` (the final tree) and `14b-mutants-after-fixes.jsonl` (the two run again, below).
`GATE` is the gate property with 60 seeded sequences.

| Id | The change | Tests run | Result |
|---|---|---|---|
| A1-back | `back()` always false: a head before the last push proves | v0.12.5 | caught (A (a) moved back; A2; A (a) with no open request) |
| A1-tip-back | the remote's tip before the last push not checked | v0.12.5, GATE | caught (A (a) with no open request) — survived the first run, before that test was added |
| A3-one | several push destinations allowed (only "none" refused) | v0.12.5 | caught (A (c) two destinations) |
| A3-same | the repository not compared | v0.12.5 | caught (A (c) another repository) |
| A3-github | a destination that is not a GitHub repository allowed | v0.12.5 | caught (A (c) another host) |
| A3-unread | a destination that could not be read allowed | v0.12.5, GATE | caught (A (c) where a push goes cannot be read) |
| A3-notread | the destinations never read | v0.12.5 | caught (A (c), three tests) — first run "not applied" (its text was out of date after the change for an unnamed remote); run again on the final tree |
| A3-unnamed | destinations not read when the remote names no GitHub repository and nothing is to be pushed | v0.12.5 | caught (A (c) a remote that names no GitHub repository) |
| A3-case | owner and name compared with their case | v0.12.5 | caught (A (c) guard: ssh:// with other case) |
| A4-kept | a proven stop not kept under a failed reading (`proven` false) | v0.12.5 | caught (A (d) pr_base stands) |
| A4-tip-unread | a failed reading of the remote's tip replaces a proven stop | v0.12.5 | caught (A (d) from the remote's branch) |
| A4-second-notice | a failed reading over a proven stop records it again with a note (a second notice) | v0.12.5 | caught (A (d): one notice in all) |
| A4-observe-clear | a good reading with a task open does not clear the stop | v0.12.5 | caught (A (e) corrected) |
| A4-observe-overclear | a reading with a task open clears on `create` and `merged` too | v0.12.5, v0.12.4, GATE | caught (A (e) cannot prove the stop gone) — survived the first run; the test added for it found the next one |
| A4-bottom-clear | the end of a step with a task open clears a stop a reading raised (as 0.12.4 did) | v0.12.5, v0.12.4 | caught (the same test) |
| A4-observe-dest | a reading with a task open clears `push_destination`, which it did not read | v0.12.5, GATE | caught (the same test, its push_destination case) — survived the first run, before that case was added |
| A2-status | `pushed` from the record of the last push | v0.12.5 | caught (A (a) moved back: pushed false) |
| A2-owed | what is owed from the record of the last push | v0.12.5, GATE | caught (A2: owed push after the reading) — survived the first run, before that assertion was added |
| A2-push-decision | the push decided from the record, not the head read | v0.12.5 | caught (A (a) a push whose record a stop lost: not pushed again) |
| A2-seen-not-recorded | the head read not recorded | v0.12.5, GATE | caught (A2) |
| B1 | the closing sentence of 0.12.4 | v0.12.5 | caught (B1) |
| B2-field-ignored | a count field of 0 ignored (the list parsed) | v0.12.5 | caught (B2 a list of 0.12.4) |
| B2-sentence-back | the sentence put back into the list as its last item | v0.12.5, v0.12.4 | caught (0.12.4's D: 30 protected files) — v0.12.5's own tests did not catch it: with the count field present the sentence reads as a 21st name only in the report's count, which 0.12.4's test checks |
| B2-report | the report's line ignores the count field | v0.12.5, v0.12.4 | caught (0.12.4's D) — v0.12.5's own tests did not: their one protected file leaves no count to ignore |
| B3 | brief without `resolutions` | v0.12.5 | caught (B3) |
| B4-quote | the commands not quoted | v0.12.5 | caught (B4) |
| B4-link | the branch name not encoded in the link | v0.12.5 | caught (B4) |
| B5-exclusive | the record file opened without exclusive creation (`'a'`) | v0.12.5 | **survived the final run**; caught after the B5 test gained the case of a mark that appears after the first check and before the binding (`14b`) |
| B5-check-first | no upgrade check before the file is created | v0.12.5, v0.12.4 | caught (B5) |

**Totals.** 30 mutants. On the final tree as first run: 28 caught, 1 survived (B5-exclusive), 1 not applied (A3-notread, its anchor text
out of date). After the B5 test was strengthened (the only change after that run, to `tests/v0.12.5.test.ts`) and the anchor fixed, both were
run again: both caught. 30 of 30 caught. Earlier development runs had four survivors (A1-tip-back, A4-observe-overclear, A4-observe-dest,
A2-owed); each one led to a test, and A4-observe-overclear also led to a fix in the engine (the end of a step with a task open no longer
clears a stop that a reading raised: 0.12.4 did, which cleared `pr_merged` with nothing proven).

**Typecheck.** All copies type-check except B3, whose change (`[]||this.all(...)`) TypeScript flags as an unreachable operand; it loads
and runs.

## Second verification by the lead (9 December 2026)

Fourteen mutants of the lead's own, none of them among the thirty above, each on its own copy of the tree (`/home/claude/scratch/v0125-verify/t-NAME`),
each checked to load, run against `tests/v0.12.5.test.ts` and `tests/v0.12.4.test.ts`. First run, against the build's tests: 8 caught, 6
survived. Each survivor led to a test (named "(lead)" in `tests/v0.12.5.test.ts`); run again on fresh copies (`t-NAMEb`), all six are caught,
each by its own test. 14 of 14 caught.

| Id | The change | First run | After the lead's tests |
|---|---|---|---|
| L2 | the branch's head is taken from a fork's request of the same branch name too | **survived** | caught (A2 (lead): a fork's request) |
| L5 | a push is skipped when the record says pushed, whatever was read (a branch read absent is not pushed again) | **survived** | caught (A1 (lead): the branch gone from the remote) |
| L6 | the destination is not checked before a push to the plan's own recorded request | caught (A (c), three tests) | |
| L7 | the destination is not checked before the push that follows a merge with later work | **survived** | caught (A (c) (lead): after a merge) |
| L8 | the destination is not checked when another open request is taken instead of the recorded one | **survived** | caught (A (c) (lead): taken instead) |
| L9 | a push to a GitHub repository is allowed when the requests were read in no named repository | caught (A (c): repoOf and destinationProblem) | |
| L10 | `pr_merged` is not among the proven stops | caught (A (e): cannot prove the stop gone) | |
| L11 | `push_destination` is not among the proven stops | caught (the same test) | |
| L12 | a good reading with a task open does not clear `gh_unavailable` | **survived** | caught (A (e) (lead): gh_unavailable) |
| L13 | a record of 0.12.4 (no reading on it) is not read by its last push | **survived** | caught (A2 (lead): a delivery record of 0.12.4) |
| L15 | a push that succeeded is not recorded as a reading | caught (A: one pr list; A2; A (b) guard) | |
| L16 | a list of 0.12.4 of any length whose last item reads "and N more" is taken as cut | caught (B2: a list written by 0.12.4) | |
| L18 | a task the owner accepted is said to have passed checks and review | caught (B1) | |
| L25 | "after the last push" read the wrong way round | caught (A (a), four tests) | |

L7 and L8 were real gaps of the sibling rule: with either change the engine pushed verified work to another repository on that path, and no
test of the build said so (the build's tests cover the first push and the push to the recorded request). The engine itself was right on
both paths; only the tests were missing.
