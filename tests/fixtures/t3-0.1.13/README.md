# Real output of T3 Code 0.1.13

Captured on 2 December 2026 during the first live run of Project Director 0.2.2 (one task, manager + executor + independent
reviewer, in a disposable lab project). Files 01-05 are `t3 thread show <id> --messages N --json` exactly as T3 printed
them; 06 is what the manager's `t3_thread_wait` tool returned. Nothing in them is edited. The tests replay them through
the adapter and change only identity (thread id, project id, link) so they fit the test binding.

| File | Moment | What it settles |
|---|---|---|
| 01-worker-running | executor working | `status: running`, `activeRunId` set, `pendingRequestCount: 0` |
| 02-worker-awaiting-answer | executor's native question card is open | **still `status: running` and `activeRunId` set; the only difference is `pendingRequestCount: 1`** |
| 03-completed | executor finished after the answer | `status: completed`, `activeRunId: null`, result in the last assistant message of the run |
| 04-failed | a separate agent process killed with SIGTERM | `status: failed`, top-level `error` text, no assistant message |
| 05-manager-blocked-on-thread-wait | manager inside `t3_thread_wait` | `blockedOnThreadWait: true` with `status: running`: waiting on a thread, not on the user |
| 06-thread-wait-timeouts | four waits while the question was open | `t3_thread_wait` returns `{status: running, timedOut: true}`; it does not hang and does not report the question |

Also visible in every file: ids of the form `mcp:<uuid>`, hosted links that percent-encode them, run ids
`run:thread:<encoded id>:ordinal:N`, `runCount` equal to the ordinal of the latest run, and `runId` on user messages.

## First live delegation, 3 December 2026 (files 07-10)

Captured by the manager during the second csvstat plan on Project Director 0.4.1: a coordinator (Claude Sonnet 5.5) handed
task T1 to one sub-agent with T3's `delegate_task`. Nothing in them is edited. They were taken after the task had finished,
so the moments in between (the coordinator's turn over, the sub-agent still working) are not captured; the tests cut those
from file 07 and say so.

| File | What it is | What it settles |
|---|---|---|
| 07-coordinator-reported-in-wake-run | `t3 thread show` of the coordinator after it reported | two runs; the user message is in run 1 only; **the result JSON is in run 2, which has no user message**: T3 started it when the sub-agent finished |
| 08-subagent-finished | `t3 thread show` of the sub-agent thread | T3 shows a sub-agent by id: `parentThreadId` is the coordinator, `relationshipToParent: "subagent"`, id `thread:delegated-task:…` |
| 09-thread-list-omits-subagents | `t3 thread list --project` at the same time | **the sub-agent thread is not listed**: only the coordinator and the reviewer |
| 10-delegate-task-call-and-schemas | the coordinator's `delegate_task` call and its response, and the tool schemas as the manager session sees them | the team `target` was passed unchanged; `mode` defaults to `async`; the response says "Completion wakes this thread. Do not wait on it or poll it."; `mode: "wait"` gives up after 45 s; `t3_thread_wait` has `untilDelegatedWorkSettled` |

Not captured, inferred from the record's own alert at 14:14:33Z (five seconds after run 1 ended): in the gap T3 reported a
status the adapter read as "asking" although no request was open. Which status string it was is not known. From 0.4.2 every
owner alert stores what T3 said (`seen`), so the next occurrence answers this by itself.

## The coordinator session at the end of that day (file 11)

`t3 thread show` of the same coordinator after three plans, saved by the manager once the last task was verified on Project
Director 0.4.2. Eleven runs, unedited.

| Runs | What happened | What it settles |
|---|---|---|
| 1 → 2 | the first delegation (file 07 is this session earlier) | — |
| 3 | repair sent on 0.4.1 with the manager's direction to wait | **waiting inside the turn works**: delegated, waited with `t3_thread_wait`, reported in the same run |
| 4, then 5 | a report that is not valid JSON (unescaped quotes inside its summary); the manager's `retry`; the same report again, valid | a real unreadable report, and how it was recovered |
| 6, 7 | two executions that reported in their own run | — |
| 8 → 9 | the first run on 0.4.2: `DELEGATED-THREAD: thread:delegated-task:…` on a line by itself, the turn ended, the report in the wake run | the coordinator writes the line when asked; the wake run again has no user message |
| 10 → 11 | the same, for a first execution | twice in a row |

Every run the director sent starts with its user message; the three runs T3 started by itself (2, 9, 11) have none.

These files also contain the owner's local project path and session ids. Remove them before any public release.

