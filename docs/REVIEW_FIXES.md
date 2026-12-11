# Review repairs — v0.1.1, 2 December 2026

This document records what changed after the review of v0.1.0, why, what the evidence is, and what is not yet verified.

## Limits of the evidence

- **Verified locally:** the tests, TypeScript, and the property test, on Linux and Node 22.23.5, against a fake T3 boundary and a CLI written for testing.
- **Not verified:** anything on the live T3. The changes in `src/t3.ts` (result extraction, the `idle` state, storing root proof, classifying run failure) were not run against the real CLI. Run `examples/final-live-check.ts` again on the test project before any real binding.
- **Not tested on macOS:** the new tests use `cmp` and Node only, but they were not run on your machine.

## What was broken and what changed

| Case in v0.1.0 | Result before | After |
|---|---|---|
| T3 CLI run failure at send | `delivery_unknown` permanent, no notice, no exit | `transport_unavailable`, a notice, `retry`, does not consume a run |
| A send whose reply was stopped and whose marker was not found | Permanent silent waiting | A notice after one minute, and `resolve --as not-delivered` with a live check |
| A run the session has moved past | `blocked_external` that cannot be settled | `resolve --as finished`, then checks and review, or `stopped` |
| The owner edits a file after the report | `source_drift` with no exit, and the new plan rejected | The file names in the notice, and `accept` re-runs the checks and the review |
| Repair or run limits are exhausted | A dead end | `abandon` keeps the history, and the database accepts a new plan |
| A reviewer returns `inconclusive` | 3 executions + 3 reviews, then a dead end | A second review at no repair cost and without re-execution, then `retry` in the owner's hands |
| The session's model changes, or there is no eligible session | Silence, with no event | A `no_eligible_session` notice with the reason for each session |
| The executor edits the check file | `verified_done` although the work was not done | `protected_changed` before any check runs (if the path was named) |
| A task with no machine checks | `verified_done` with no distinction | A "reviewer only" tag in the report and a warning before approval |
| The reviewer template | The criteria pre-filled as `true` | `"true|false"`; a copied template is not a success |
| A sentence before the JSON in the worker's reply | A lost result and a full re-execution | The last valid JSON object is extracted |
| The `idle` session state | Read as a run in progress forever | `completed` if a result exists; otherwise `unknown`, which can be settled |
| Every read | 3 CLI operations | One operation after the first proof, for one minute |
| 9 runs | 9 manager turns | In automatic sequencing: exceptions and plan completion only |
| `approve` | A hash with no display of the commands | A summary of every command and its warnings before approval |

Each row has a test in `tests/owner-exits.test.ts`, `tests/verification-gates.test.ts`, `tests/adapter-robustness.test.ts` or `tests/cli-owner.test.ts`.

## Property test

`tests/properties.test.ts` generates sequences of: cycles, worker results (sound, wrong, tampering with the check, no result, failure, quota, interruption, an overtaken run), reviewer verdicts (including a reviewer that always approves, and a copied template), send failures, a busy session, a changing model, an unreadable T3, an owner edit, a stop and resume, and reopening the database.

After each step it checks:

- No more than one run that is unsettled.
- Each important marker is sent at most once.
- The run limit is respected, and no task advances before the thing it depends on is verified.
- `verified_done` requires a successful machine check on its hash, and a reviewer that is not the executor.
- **The disk's truth, not the engine's records:** the result file is actually correct, and the check file was not modified, even with a reviewer that always approves.

Finally: with a sound T3 and honest workers, an owner who uses only the documented exits always reaches either plan completion or `abandon`, after which the database accepts a new plan. Any state without a documented exit fails the test.

The result of the last run on the final code: 300 sequences passed (286 completed, 14 closed with `abandon`). The sequences are random, so the distribution changes from one run to the next.

To confirm that the test really detects faults, the engine was deliberately broken in four ways, and all of them were detected:

| Mutant | Detected after |
|---|---|
| Disabling the protected-paths gate | one sequence |
| `finished` from the owner approves the task directly | one sequence |
| Ignoring failed checks | 4 sequences |
| Removing the `accept` exit | 87 sequences |

A fifth mutant (flipping `passed` alone) survived, because it does not change the behaviour: the task's path is determined by the presence of a failed check, not by that field.

## Design decisions that need your review

- **Default `protectedMode`: `enforce`.** Naming the paths is already an explicit choice. If you want to measure false alarms first, set `observe` in the first plan.
- **Automatic `watch` notifies only about exceptions by default.** This is a behaviour change from v0.1.0. `--notify all` restores the old behaviour.
- **The `watch` interval is now 5 seconds instead of 3.**
- **An unconfirmed notice is re-sent once.** This deliberately departs from "no blind resend", for notices only: repeating a notice with the same event identifier does no harm, while losing it does. Worker tasks are never repeated.
- **In a run, the last result wins.** The requirement used to be exactly one result. Now the last message that carries a valid result is the final answer.
- **A second check timeout counts against the work.** It may be unfair to a slow machine; raise `timeoutMs` in the plan if it happens.
- **`--unverified` exists.** Without it, a session deleted from T3 remains a dead end. The decision is recorded as not verified.

## What remains open

- The exits are CLI commands that any agent under your account can run. The skills and the manager template prevent it in text only. The level remains guarded.
- The names of the "live" T3 states in the connector are a guess. If a line "unknown T3 states" appears in the report, add the correct name.
- `protectedPaths` protects only what it names. A plan with checks and no protected paths is accepted with a warning.
- There is no command to raise the limits of a running plan. The path is `abandon` and then a new plan, and the stuck task is executed again.
- The `records` table has no schema number. The old databases still work (the new fields are optional), but the first incompatible change will need a migration.
- No sample `verify` command has been written for a target project; it is a check that you add to the plan.

## Compatibility with the v0.1.0 database

No migration. An old attempt with unknown delivery is alerted immediately, because it has no creation time. An old unconfirmed notice is re-sent once.

## v0.2.1 — four cases from an independent review of v0.2.0

The review reproduced the cases with a T3 simulation. For each case here: what used to happen, the cause in the code, the repair, and the test that catches its regression.

| # | Case | Cause in v0.2.0 | Repair | Catches its regression |
|---|---|---|---|---|
| 1 | A task that arrived but whose receipt was lost is recorded as confirmed "not delivered", and is sent again | `resolveAttempt` counted the absence of the marker in the last 100 messages as proof | `Adapter.absence`: absence is proven by a run count that did not change, or by a date that reaches back to before the send; otherwise `unknown`, and it is rejected. The unverified decision is `basis:owner` | 3 direct tests, 2 tests through the CLI, a new invariant in the property test |
| 2 | An `error` state keeps the task `running` without an alert | Unknown states are treated as "running" and recorded once, with no escalation | `error`/`errored` is a failure, `rolled_back` is an interruption; an unknown state that exceeds `stallMs` becomes `unrecognized_status` for the owner | 3 direct tests, a CLI test, the liveness check in the property test |
| 3 | A valid replacement manager session is rejected | `readExpected` chose the comparison root by the registered session identifier, so the new session was compared with the execution project's root | The root is chosen by the session's expected project | a direct test and a CLI test |
| 4 | A file added under a protected path passes | `afterExecution` compared only the keys of the first hash | Every file that matches `protectedPaths` and is not in the hash counts as a breach, except those in `allowProtected` | 2 direct tests, and the `plant` behaviour in the property test with a check of the disk's truth |

### What the first repair proves, and what it does not

The proof rests on two assumptions about T3 0.1.13 that **have not been verified live**: that `runCount` in `thread show` increases with every run; that `--messages N` returns the last N messages in their order; and that the user's message carries the `runId` of its run. The two fields appear in the capability test report of the manager session (reported), and their meaning is an inference.

The error direction is accounted for: if `runCount` is missing or the messages do not carry `runId`, the result is `unknown`, that is, an extra rejection that the owner settles with `--unverified` after reading the session. The only dangerous direction is for `runCount` to **decrease** or stay fixed although a run has started. The live trial must look at this field before and after a single send.

The rule "fewer messages came back than requested, so the whole history was read" has not been adopted: if T3 had a silent maximum number of messages, this would become a false proof.

### Remaining limits after v0.2.1

- `--unverified` is a CLI command. The manager template prevents its use in text unless the owner instructs it; there is no technical lock. (The level remains guarded.)
- `resolve --as stopped` on an attempt with unknown delivery re-runs the stage even if the work was executed. This is an explicit decision by the owner on a session whose idleness was verified, and it is not a concurrent send; but it is a repetition if the owner makes a mistake. `finished` is the option when the work is on disk.
- A new file that `.gitignore` ignores is not included in the source hash, so neither the project guard nor the drift detector sees it.
- The T3 document `orchestrator-mcp-server.md` on `main` says that `t3_thread_send` targets the sessions of the calling project. The test report on 0.1.13 showed a successful send to another project. The engine does not rely on the MCP tools for sending; it relies on `t3 thread send` from the CLI, and it checks the live `projectId` before every send to the executor, the reviewer and the manager. If cross-project sending is closed in a later version, the affected path is the CLI path itself, and this is what the live trial will settle.

## v0.2.2 — three cases from a review of v0.2.1 on T3 0.1.13

| # | Case | Cause in v0.2.1 | Repair | Catches its regression |
|---|---|---|---|---|
| 1 | An agent is waiting for the owner's answer, and the record shows `running` with no alert | `observe` returned `running` for any matching `activeRunId` before reading the session state; and T3 keeps the run active while it waits | The state is read first. The engine records the task as `blocked_external/input_required`, alerts once, and returns it to running on resumption | 2 direct tests, a CLI test, and an invariant and liveness check in the property test |
| 2 | A valid session whose identifier is `mcp:…` is rejected | `environmentOf` compared the URL segments before decoding them | Decode each segment, then compare; a segment with invalid encoding is compared as it is | 2 direct tests and a CLI test (accepted in the correct environment and rejected in any other) |
| 3 | Access is verified, but the result does not add up | `reconcile` reads 100 messages and `absence` reads 400, so they disagree between 100 and 400 | `locate`: one search for both, 100 and then 400 when needed; a deeper read larger than the response limit ends the search instead of breaking it | 3 direct tests and a CLI test |
| 4 | (Not from the review) The waiting manager asks `collect` and is answered "wait again", while the agent waits for the owner | `collect` prints `stillRunning` for any open attempt, and records the alert as read because the manager is present | `collect` prints `needsOwner` with the reason, the session, and what to tell the owner; the manager template asks `collect` when the wait timeout expires | a CLI test |

The fourth case is the first one again from the manager's side: detecting the wait in the connector is not enough if the manager is stuck in its turn waiting for the run, since the wake-up message is queued behind its turn. The answer from `collect` is the only path that reaches it while it is waiting.

The third case is a defect introduced by the v0.2.1 repair itself: two windows for one question. The lesson is applied in the code, not only in the document: the connector now has only one place that searches for the send marker.

### Not verified

- That T3 shows `waiting` with `activeRunId` while waiting for the user: reported from the review; I did not run it.
- That `blockedOnThreadWait: true` means waiting for a child session, not waiting for the owner: an inference from the field name. If it is wrong, the effect is a missing alert for a coordinator that is waiting. This is what the live trial must see first, when the coordinator runs a sub-agent.
- The other waiting names in `ASKING` (other than `waiting`) are a precaution, not something observed.
- That `t3_thread_wait` returns on a timeout while the run waits for the user (until the manager asks `collect`): unknown. If it never returns, the manager is stuck, and the alert reaches only whoever looks at `report`. This is the most important thing the live trial must prove.
- The receipt search stops at 400 messages. Anything beyond that remains `delivery_unknown`, and the owner settles it, as in v0.2.1.

## v0.2.3 — First live run on T3 0.1.13

The owner carried out the run with v0.2.2 in a test project. The connector used is byte-for-byte identical to the connector of the v0.2.2 package (compared from the evidence package).

**Succeeded live:** binding with `mcp:…` identifiers and encoded links; sending from the management project to a session in another project; recording `before.runCount` before the send; collecting the result; the automatic check; sending the evidence to a reviewer with a different model; a `pass` verdict on both criteria; `verified_done`; and plan completion. One execution attempt and one review were made, and the task was not sent a second time during an hour of waiting for the question.

**Failed live:** the alert for an open question.

| | What v0.2.2 assumed | What T3 0.1.13 printed |
|---|---|---|
| Session state with an open question | `waiting` | `running` |
| `activeRunId` | present | present |
| The signal | The state | `pendingRequestCount: 1` (it was 0 before the question) |

The `waiting` assumption came from the v0.2.1 review, and I did not verify it; I wrote it into the v0.2.2 limits as reported. The repair is one line in `observe`: the pending-request counter is the signal, and the state is a second signal for other versions.

### From assumption to observation

| Item | Before | Now | File |
|---|---|---|---|
| `runCount` increases with every run | Inference | Observed: equals the sequence number of the last run in the five files | 01–05 |
| The user's message carries `runId` | Inference | Observed | 01–03 |
| Hosted links encode the identifier | Reported | Observed | 01–05 |
| `blockedOnThreadWait` = waiting for a session | Inferred from the name | Observed on the manager session inside `t3_thread_wait` | 05 |
| `t3_thread_wait` returns on a timeout | Unknown | Observed: `timedOut: true` four times, and it does not mention the question | 06 |
| Failure state | `error` (reported) | `failed`, with a text `error` at the top of the reply | 04 |
| Sending between two projects through the CLI | Reported, and conflicts with the T3 document | Succeeded live on 0.1.13 | Engine log in the evidence package |

### Still not verified

- The repair itself on the live T3 is not verified. What is established is that it works on the saved outputs.
- Whether `pendingRequestCount` also counts tool approval requests. If it does, they are treated as a question for the owner, and this is intended; but it has not been observed.
- The path in which the manager ends its turn and then `watch` wakes it with a message after the owner answers: in the live run, the owner resumed the manager manually.
- The `error` state has not been observed. The killed run appeared as `failed`. Handling it remains a precaution.
