# What T3 Code 0.1.16 prints, derived from its source (not captured live)

Written on 15 December 2026 for Project Director 0.13.6. **None of these files was printed by a real `t3`.** Each was built field
for field from T3 Code's source at the tag `v0.1.16` (commit `64fe9a63cd58b36bf61ef950796c1a2f7fcfcbff`, also tagged
`v0.1.16-nightly.20261212.6106`), read only, never built or run. The ids, titles, times and texts are made up; the field names, their
order, and which fields are left out are the source's. Compare `tests/fixtures/t3-0.1.13/`, which is real output.

The live check that would replace these with captured output is `docs/live-check-t3-0.1.16.md`.

| File | What it is | Source it follows (T3 0.1.16) |
|---|---|---|
| `version.txt` | `t3 --version` on a pipe (no colour) | `apps/server/src/binMain.ts` 8-12, `apps/server/src/cliVersion.ts` 6-17 |
| `01-coordinator-idle-new` | `t3 thread show <id> --json` of a session that has never run: `status: idle`, no run | `apps/server/src/mcp/OrchestratorMcpService.ts` `threadDetail` 1166-1236; `cli/thread.ts` 1212-1250 |
| `02-coordinator-completed` | the same after one run that reported | as above |
| `03-coordinator-command-pending` | a run completed, a background command (not awaited) still open: the status stays `completed`, the field is present | `threadStatus` 1088-1094; `backgroundWorkHoldsCompletion` (`packages/shared/src/orchestrationV2PendingBackgroundWork.ts` 102-108) |
| `04-coordinator-subagent-pending` | a run ended, a sub-agent still open: `status: waiting` (held), the field is present | as above; `activeRunId` null is assumed here (`detailActiveRunId` 1140-1152 may name the run) |
| `05-coordinator-running` | a run in progress: `blockedOnThreadWait` (false) and `pendingBackgroundTasks` (empty) both left out | `threadDetail` 1232-1233 |
| `06-manager-blocked-on-thread-wait` | the same, inside `t3_thread_wait`: `blockedOnThreadWait: true` is printed | `threadDetail` 1232 |
| `07-send-started` | `t3 thread send <id> - --json`, a new run | `cli/thread.ts` 1191-1205; `OrchestratorMcpThreadSendResult` (`packages/contracts/src/orchestratorMcp.ts` 637-647) |
| `08-send-answered` | the same to a thread with a question open: the message answers it, no run | `cli/thread.ts` 1173-1188 |
| `09-thread-list` | `t3 thread list --project <dir> --json`: the list still prints both background fields, always | `listItemFromShell` 1104-1138 |

What 0.1.16 leaves out of `thread show --json` when empty or false, where 0.1.13 always printed it: `blockedOnThreadWait`,
`pendingBackgroundTasks`, `pinned`, `lastTitleRegeneration`, and `pullRequests`/`pullRequestCount`/`openPullRequestCount` for a thread
with none. What it adds when it applies: `pendingQuestionRequestIds`, `readOnly`, `group`. The full table, with lines in both versions,
is `docs/T3-0.1.16-COMPAT.md`.
