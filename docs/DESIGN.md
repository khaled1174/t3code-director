# One project manager and its changing sessions — simplified design, revision 3

The owner approved the simplification and the start of execution on 1 December 2026. The previous version is saved in DESIGN-original.md.

## The contract

The manager is a session inside a separate management project in T3. Its scope is one execution project, **not a fixed execution session**. The owner directs it to one or more sessions in that project, and can close a session and choose another without losing the plan. The manager does not move anything to a different project or merge the projects' memory.

Its capabilities remain: reasoning and discussing the plan; choosing models, effort and the team within the plan's delegation; automatic sequencing; independent verification; repair; saving the state and the reports; and stopping and resuming. It does not require approval between the approved tasks.

The level of the first release is **guarded**: programmatic routing constraints, auditing and conflict detection. It is not a security isolation against processes that run with the device user's own permissions. 0700/0600 protect the files from other users; they are not proof of the owner's identity, nor a barrier against an agent with its own account.

## What we simplify

- Three skills: planning and distribution, follow-up and recovery, verification and reporting.
- One local SQLite database per manager; no multiple copies of the state and no cloud database.
- One small program for the binding, the state, the connector, the relay and the commands; no new platform or dashboard.
- All project commands pass through the guarded interfaces of the program. There is no claim that native T3 tools are prevented from going around them.
- We use the local T3 CLI when it is available, with a small replaceable interface if the platform changes.
- No parallel writing in the first release. The manager can choose several sessions and distribute tasks among them in sequence.
- No changing the model of a busy session. The choice is recorded in the task and matches the setting of a session that the owner selects or delegates. Creating sessions and configuring them is not a side effect of registering a session.
- No automatic restore of an old database backup. Old restores are not supported, and no guarantee of them is claimed. Recovery from restarting the program on the same database is supported.

## Parts and relationships

1. The owner approves the plan and selects the project's sessions. The local approval `director approve --state <DB> --hash <plan-hash>` is clear and explicit; it is not an identity proof that resists an agent that has the same shell.
2. The manager reads a short memory and chooses a suitable task and execution session from the active list.
3. The engine checks the projectId, environmentId, the actual root, the session's role and state, the dependencies, and the plan's limits.
4. It saves the send intent in the Outbox before connecting to T3, with taskId/attemptId and a unique marker in the prompt text.
5. The connector sends to the chosen session and saves the runId actually issued. It is not a latestRunId guessed at resumption.
6. Relay reads the registered run, saves the result once in the Inbox, and wakes the manager with a queued message. Waiting is not a model call.
7. An automatic check captures the exit code and stdout/stderr itself, for approved commands on the specified source workspace. Then a separate reviewer checks the acceptance criteria and what the commands do not prove.
8. After success, the task is approved and the manager sends the next one. A failure within scope goes back for repair and then verification. A real exception goes back to the owner.

The manager does not edit the execution project's code. The programmatic check runner works only inside the root that the plan approved, with its commands, and does not run a command that a worker's report invented.

## Dynamic binding

The binding is pinned for the project's scope: environmentId, targetProjectId and targetRoot. The manager session is an address for notifications that can be changed while its unprocessed events are kept. A separate Sessions record: threadId, projectId, workspace, role and active.

Each attempt keeps its session, its runId and its source hash, even after the session is retired. Adding a session verifies that it belongs to the project, the environment and its actual workspace. No UUID is assumed, and no discovery of all projects happens during the work.

Removing a session from the record blocks any new send to it; it does not mean killing a T3 process. If a run remains unsettled, the task is not moved to an alternative writer until the stop of the previous work and its child work is proven. Deleting the session in T3 leaves the task blocked_external until it is matched, and does not delete its history from the memory.

## What was observed about the platform

The official references are at the end of the document, and they are not a guarantee for the installed version:

- The local CLI is available. Reading the list of Doug's sessions succeeded without modifying them.
- The local `thread send` sends as queued when the session is busy, but it does not show a clientRequestId; we do not promise a safe repetition of an unknown send.
- `thread show --json` returns thread, messages and error, and the messages carry role, runId and text. The intended run can be read without relying on the text of another turn.
- The result of an old run is not inferred from the state of a newer turn. If the connector does not verify its state or the work of its children, it is unknown, neither completed nor false.
- The native wake-up for child tasks does not prove the waking of a manager in a separate project; Relay is essential until the platform proves otherwise.

## State, stopping and quota

Task states: ready → running → reported_done → verifying → verified_done, with needs_fix, blocked_external, delivery_unknown and awaiting_owner. pause/revoke is an independent control state; no state claims to cancel T3 work before its stop has been proven.

- No approval without a reviewer different from the executor, and independent machine evidence for every criterion that can be checked programmatically.
- Outbox/Inbox with unique keys. A send whose reply was lost remains delivery_unknown; searching for the marker helps matching, and not finding it does not prove that it did not arrive. No blind resend.
- Retirement and session changes do not erase old results. A report from an earlier attempt does not close a newer attempt.
- A per-database process lock during a tick prevents a second Relay from executing the same send. The local lock does not lock the T3 interface against the user.
- pause blocks new actions and does not claim to stop an external worker. resume matches first. Withdrawing the approval prevents completing the plan or a new dispatch.
- Quota exhaustion: blocked_external(reason=quota, retryAt if known). It does not consume repair attempts, and it does not change the provider automatically. An unknown does not turn into an invented date.
- Two repair cycles per task as the default limit in the plan. The run and parallelism limits are independent of any financial ceiling at the provider.

## Evidence and context

The hash captures the tracked source and the untracked source that is not ignored by default, and excludes .git, the cache and build outputs. The plan can add build files that affect the result and are explicitly ignored, and it does not show the content of secrets. The manifest policy is saved with its hash. We do not re-label a test run on another branch as a verification.

Execution also records the execute permission, the symlink target and the list of files. It requires the same actual path between the executor and the reviewer, not merely two similar copies. Checks run inside a process group with a time-limited supervisor, with a PID record before the command starts. When the manager is disconnected, writing is blocked until the group's stop is proven; no reused PID is killed during recovery.

The manager's context is short, and the plan's state is outside the conversation. Each notice contains an event identifier, not the whole conversation record. Late notices are processed once, and the undelivered ones can be directed to a new manager session inside the approved management project.

## Acceptance

Three linked tasks, changing execution sessions in one project, and an independent reviewer. A deliberate failure that is repaired and then re-verified; a Relay interruption handled without repetition; and rejection of a session from another project. Reference path: 6 execution/review runs + repair and re-review = 8. The trial ceiling is 10 workers; the manager's runs are separate.

Local tests do not prove that the real T3 runs. The execution report distinguishes the local from the platform trial and the live accounts. The owner's projects or general settings are not changed merely to make a trial succeed.

## Observed execution — 1 December 2026

The independent project at `/Volumes/work/project/project-director`. The core modules, the three skills and a separate manager template now exist. The version passed 44 local tests and the TypeScript check; the demo without a connection also succeeded.

In T3, a new management project and a new target project were created for the trial only. Three tasks were completed; a synthetic error was found by the actual check and repaired; Relay was resumed from a new process; and the execution session was replaced within the same project. An additional verification task succeeded, and the session of the other project was rejected before sending. The total: 9 execution/review runs and 9 notices with an ACK from the lab manager. This is a connection trial and a verification loop, not an assessment of the quality of the manager's decisions, or of automatic model selection.

When worktreePath=null, the connector relies on resolving the root path through the CLI and on matching session membership, while rejecting a parent folder that resolves to the same project. This was verified on the installed CLI. A change in the platform's behaviour stops the path, and does not justify guessing the root.

No daemon is installed, and no real user project is bound. Changing the limits of a stopped plan, or rewriting it during the work, is not within v0.1. Do not edit the database manually to resume from an unknown state. The details of the execution and its limits are in `docs/REPORT.md`.

## References

- https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/docs/user/outside-agents.md
- https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/apps/server/src/mcp/OrchestratorMcpService.ts
- Local check of the installed CLI on 1 December 2026: help, thread list, thread show, without printing the content of the owner's messages.

## Review changes — 2 December 2026 (v0.1.1)

Added to the contract above, without changing its guarded level:

- **The unknown is not guessed, and the owner settles it.** `resolve`, `accept` and `abandon` are owner decisions recorded with their reason. There is no state without an exit, and a property test proves that on random sequences of failures.
- **No silent stop.** An unknown delivery, a task with no eligible session, and a notice whose arrival was not verified all generate `needs_owner` after a threshold.
- **The check is out of reach of what is checked.** `protectedPaths` with a hash taken at the task's first send, in the observe and enforce modes.
- **Verification is labelled by its method.** Machine checks + a reviewer, or a reviewer only. `inconclusive` is not a failure, and a source drift during review is not a repair imposed on the executor.
- **The manager is for exceptions.** In automatic sequencing, it is woken only for an exception or the completion of the plan.

The details, the evidence and what is not verified are in `docs/REVIEW_FIXES.md`.

## Course correction — 2 December 2026 (v0.2.0)

Versions 0.1.x implemented "the owner out of the loop" by also taking the manager out of it: the engine sends and moves on, and the manager is for exceptions. What was required was a manager that follows up, with the owner out of the loop. Corrected:

- **The manager leads.** It writes the prompt for each run (`--direction`), waits, reads the evidence, requests the review, and identifies the next task. The engine does not start a run on its own in this mode.
- **The engine is a ledger and a judge.** It records the send before executing it, runs the automatic checks with the source hash, blocks a task before verifying what it depends on, and keeps the recovery exits. What the owner approved (the goal, the criteria, the checks and the limits) is not changed by the manager's direction.
- **Two folders.** The manager folder (its instructions, skills, plans, and the record of one project) is created with `new`; and nothing is written into the execution project. The reviewer is a session in the project with a different model, and its method reaches it with the request.
- **Setup.** `adopt` reads the project, the environment and the models from T3.
- **Wake-up.** The manager either waits inside its turn with a T3 tool, or leaves `watch` to wake it at each decision. T3 0.1.13 does not wake a session when a session it did not create ends (from the report of a real manager session).

The earlier automatic sequencing remains an option: `watch --lead engine`.
