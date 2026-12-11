# Simplified guarded version plan — review 3

Execution was approved on 1 December 2026. The binding reference is DESIGN.md and the owner's decisions: one project, changeable sessions, and no reduction in effectiveness. The original is kept in IMPLEMENTATION_PLAN-original.md.

## Modules

src/director.ts: contracts, state, routing, dependencies, and Inbox/Outbox in SQLite.
src/t3.ts: the local CLI connector, with a specific normalisation of outputs and reconciliation of unknown outcomes.
src/evidence.ts: source hashing, execution of the approved checks, and capture of the evidence.
src/cli.ts: initialisation, linking of sessions, plans, approval, reporting, stopping, resuming and the relay.
skills/: planning, running, verification. examples/demo.ts: a trial that can be re-run.

No framework layers or unnecessary runtime dependencies. TypeScript runs on the installed Node 22.22.3 with type stripping. The tests are node:test, and SQLite is real.

## 0 — Proving the platform

- [x] The installed CLI is available, and the send/read documentation was read.
- [x] Reading the metadata from the local T3 succeeded without changing Doug.
- [x] It was documented that the CLI does not show clientRequestId, and that show returns role/runId/text.
- [x] A send-and-return trial on a project and test sessions that we created only, without running any user session that was not selected.
- [x] Live platform results were separated from the protocol simulator.

## 1 — The dynamic record and state

Tests that precede the execution: a foreign project is rejected; an alternate session is accepted; the reviewer's role is independent; a source outside the root is rejected; reopening the database again keeps the history. Each manager has its own separate database. Re-binding a database that holds an existing project is not allowed.

## 2 — The reliable loop

An immutable plan with a local hash and approval, dependencies, an assignment recorded before the send, receipt without duplicates, a specific run, and reconciliation of unknown outcomes without re-sending. tick is protected by a process lock, and pause/revoke check before every external effect. Switching the session does not re-run a completed task, and does not turn the report of an old attempt into a new one.

Tests: a lost receipt, a stop after sending, a repeated event, two processes, a session retired during work, the owner's intervention, an exhausted quota with no repairs consumed, and a rejected review that leads back to a repair and then a verification.

## 3 — Real verification

The engine runs only the approved check commands, with no shell interpolation, inside the approved SourceIdentity. It captures the exit code, the outputs and the time limit. It prevents a pass with no independent evidence on the same source hash, or after the source has changed, or from the executor's own session. The file check excludes the cache and includes untracked code; the manifest policy is kept.

## 4 — Interface and skills

CLI commands: init, session add/retire, plan, approve, dispatch, tick/watch, verify, status/report, pause/resume/revoke. The status/report commands are read-only and do not launch a worker. Linking and verification run from live metadata at connection time. No global installation, no general T3 setting, and no automatic permanent service.

The manager chooses, from the available sessions, their models and roles according to the plan; it does not change the setting of a busy session, and it does not fabricate an available model. Three self-contained skills, and they do not load the memory of other projects.

## 5 — Acceptance and closure

- [x] The record, routing, state, repetition and recovery tests are green: 44/44, and TypeScript is clean.
- [x] A trial with three tasks, a session change, a failed verification and repair, and an interruption and resumption.
- [x] An independent run of the source checks, and rejection of the old evidence.
- [x] A trial of a real connector on two new T3 projects owned by the trial; no activation of an actual user project.
- [x] An independent review, then the findings were repaired and regression tests added; this is not a security certification or a second review of the code after the repair.
- [x] A README, a manager instructions template, skills, and a report that explains the limits of the guarded version and what was proven on T3.

The reference live task used 7 worker runs, because the check detected the failure before the first review. A later verification added two runs, so the total is 9. The trial of the different local limits used 8 simulated attempts, and they are not added to the platform figures. See REPORT.md to distinguish the results.

## Deliberately deferred

Enforced isolation, restoring an old database, parallel writing, rotating models during a run, a dashboard, cloud services, general hooks, and deployment. None of them counts as a proven capability in v0.1.

## Execution log

docs/EXECUTION_LOG.md records RED/GREEN, the commands, the decisions and the gaps. No Git mutation, no publishing, no SSSF. Only the temporary resources owned by the trial may be cleaned up.
