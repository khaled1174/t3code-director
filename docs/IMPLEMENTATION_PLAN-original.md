# Project Director — detailed implementation plan

> For the worker who will execute later: read `DESIGN.md` and this plan first. Execute one independent task, then verify it before the next. The subagent-driven-development or executing-plans method is used, depending on the authorization, when execution begins. This document does not begin execution, and does not authorize deployment, spending, or creating sessions now.

**Goal:** a manager inside an independent management project in T3 that sends to one project and one execution session chosen by the owner, and verifies and follows the plan without repeated intervention.

**Architecture:** Claude lead skills + a scope gate and contracts + a separate SQLite for each instance + a T3 connector + a relay in software that returns results to the manager's session. The executor and the reviewer work in the target project, and the manager keeps the management state outside it.

**Proposed technologies:** TypeScript, Node 22.22.3, pnpm 11.25.0, an official MCP client at a pinned version, JSON Schema validation, and local SQLite. Using `node:sqlite` is a provisional decision because of the Experimental warning; the feasibility task accepts it only after testing transactions, locking and recovery. No new PostgreSQL, Docker or cloud service for this product.

**Design:** `DESIGN.md` next to this file.

**Status:** no item has started. The following names are proposed package names, not commands or files that exist now.

## General constraints

- One goal per instance. No sweep across all projects, and no sharing of state with Doug.
- The execution session the owner chose remains the primary destination; there is no silent replacement with a new session.
- Approval of the plan covers assigning the dependent tasks and repair within the limits; there is no approval for each prompt.
- No Git changes, no publishing, no uploading, no buying of credit, and no running of SSSF, unless clear authorization is added later.
- The manager does not modify the files of the execution project. The authorized writer is the worker there.
- Creating an additional review session or executor is covered by the plan's policy or the owner's choice; it is not a general default authority.
- No API keys in the repository, the prompts, or the reports. T3 sessions use the authenticated provider; Relay uses a separate authenticated connection.
- A task is not counted as successful from `Stop`, `idle`, or a test exit without checking its content.
- The live instance test consumes the subscription quota; it is not run as part of the setup of this plan.

## Proposed locations at execution

| Location | Content |
|---|---|
| `/Users/owner/project-director/` | the shared package's source, its tests and its documentation |
| `/Users/owner/project-directors/<binding-id>/` | the root of an independent T3 management project for this instance: its instructions, its skills, and its memory interfaces |
| `~/Library/Application Support/project-director/instances/<binding-id>/` | the state database, Outbox, Inbox and the instance's evidence, on a local disk |
| The existing target project | remains in place; it is not moved or copied |

These are suggested paths, not folders that have been created. Binding and credential keys are stored outside the roots that the worker or the manager can modify, according to the tool constraint that task 0 will establish. The state folder is `0700`, and its sensitive files are `0600`. SQLite WAL is not placed on a network folder.

## Proposed file map

```text
project-director/
  package.json, pnpm-lock.yaml, tsconfig.json
  src/
    contracts.ts                 # shared contracts and message identity
    schemas/                     # binding/task/result/verdict schemas
    binding.ts                   # creating the binding, reviewing it and checking its identity
    policy.ts                    # permissions, models and plan limits
    scope-guard.ts               # guarding the destination and the read and write paths
    store.ts                     # state transactions, Inbox/Outbox and CAS operations
    migrations/001-initial.sql
    ownership.ts                 # instance locks and the write surface
    source-identity.ts           # the actual execution workspace and the source manifest
    recovery.ts                  # recovering old instances with a fence and a new credential
    t3/adapter.ts                # the unified interface
    t3/mcp-adapter.ts            # the discovered T3 schemas and the conversion
    t3/auth.ts                   # safe credential references, renewed without printing
    outbox.ts                    # delivering saved requests and reconciling the unknown
    relay.ts                     # waiting for a runId, depositing results and waking the manager
    controller.ts                # task states, dependencies and the manager's actions
    staffing.ts                  # proposing executors, models and effort
    verification.ts              # binding verdicts to the source, and the acceptance conditions
    reports.ts                   # memory files and the Arabic report
    manager-mcp.ts               # a limited interface for the lead, in the management project only
    cli.ts                       # director bind/status/report/pause/resume/stop
  skills/director-*/SKILL.md
  templates/AGENTS.md, CLAUDE.md, manager-prompt.md, worker-prompt.md
  tests/unit/, integration/, contract/, e2e/
  docs/operations.md, compatibility.md, acceptance.md
```

Additional provider or tool-interceptor policy files are created only after a pinned scope mechanism is chosen in task 0. We do not write a placeholder configuration file for T3. Dependency versions are pinned in the lockfile after their compatibility is tested, and the run does not depend on `latest`.

## Relationships and contracts

### Entities

`Instance → Binding → ApprovedPlan → Task → Attempt → T3Run → Evidence/Verification`.

- One active Binding per Instance. Re-checking the binding is part of every sensitive operation.
- A Plan stores the goal, the source of its approval, and the authorization of the actions, the models and the ceiling.
- A Task has dependencies, acceptance conditions and a specific execution path, and does not inherit the authorization of another project.
- An Attempt does not erase the previous one. The RunId issued by T3 ties the attempt to the platform's work.
- A Verification accepts the resulting source hash, not only the hash at the start of the work.
- Event/Inbox/Outbox store unique keys and the read and delivery markers.
- A Decision stores who decided, when, the scope of the decision, and the review to which it applies.

### Fixed internal interfaces

```ts
type DispatchReceipt = {
  environmentId: string; projectId: string; threadId: string;
  messageId: string; runId: string | null;
  delivery: 'started' | 'queued' | 'steered' | 'restarted';
};
type RunRef = { environmentId: string; projectId: string; threadId: string; runId: string };
type WaitSnapshot = {
  ref: RunRef; state: 'running' | 'waiting_input' | 'terminal' | 'unknown';
  platformStatus: string; timedOut: boolean; hasLiveChildren: boolean | null;
  output?: unknown; nextCursor?: string;
};
interface T3Adapter {
  discover(): Promise<CapabilitySnapshot>;
  readBinding(ref: BindingRef): Promise<LiveBindingSnapshot>;
  readThread(ref: ThreadRef, cursor?: string): Promise<ThreadSnapshot>;
  configureIdleThread(input: ConfigureRequest): Promise<ConfigurationReceipt>;
  send(input: SendRequest): Promise<DispatchReceipt>;
  wait(ref: RunRef, timeoutMs: number): Promise<WaitSnapshot>;
  reconcile(input: ReconcileRequest): Promise<DeliveryResolution>;
  interrupt(ref: RunRef, requestId: string): Promise<StopReceipt>;
}
```

Every type used here (`BindingRef`, `ThreadRef`, `CapabilitySnapshot`, `LiveBindingSnapshot`, `ThreadSnapshot`, `ConfigureRequest`, `ConfigurationReceipt`, `SendRequest`, `ReconcileRequest`, `DeliveryResolution`, `StopReceipt`) is defined and exported from `contracts.ts` in task 1, before the connector is built. To them are added `CallerContext`, `OwnerApprovalRef`, `SourceIdentity`, `RecoveryFence`. T3 identifiers are opaque strings, and the internal cursor is a documented text wrapper around the platform's value, not an assumption about T3's format.

`DispatchReceipt.runId=null` is an internal compatibility state only if the platform does not return a run identifier when the message is queued; the connector matches the `messageId` to the run before building the RunRef. It does not wait for the latest turn as a guess. `hasLiveChildren=null` means unknown, and it does not allow acceptance by treating it as false. `SourceIdentity` gathers the environment, the project, the session, the real root, worktreePath, the branch/HEAD if any, the source manifest, the exclusions, and the hash of the computation method. `CallerContext` and `OwnerApprovalRef` are produced by the trusted connector fixed in task 0, not by JSON sent from the model. `RecoveryFence` is a recovery generation stored outside the instance that will be recovered, and it makes the old authorization ineffective.

`SendRequest` contains BindingRevision, PlanRevision, TaskId, AttemptId, clientRequestId, ThreadRole, prompt and outputSchema, and it does not accept a free project destination. The gate resolves ThreadRole to the approved binding. `ReconcileRequest` carries the original request and its hash, and `DeliveryResolution` distinguishes `confirmed`, `not_found`, `unknown`; a momentary failure to find something is not evidence that it was not delivered.

### Worker result

```json
{
  "schemaVersion": 1,
  "bindingId": "<from-contract>",
  "taskId": "T-001",
  "attemptId": "A-001",
  "status": "reported_done",
  "source": {"baseline": "<fingerprint>", "result": "<fingerprint>"},
  "changedFiles": ["<project-relative-path>"],
  "checks": [{"criterionId": "AC-1", "command": "<command>", "exitCode": 0, "evidenceRef": "<safe-reference>"}],
  "remaining": [],
  "decisionsNeeded": []
}
```

The actual identity comes from T3's receipt and the binding; it is not established by the worker's own declaration about itself. The result has no field that grants it a change of permissions. The reviewer's verdict: `pass|fail|inconclusive` with `resultFingerprint` and a map of evidence to the acceptance conditions; the worker has no right to issue `verified_done`.

## Adoption order

`0 proof of feasibility → 1 contracts and scope → 2 state → 3 T3 connector → 4 follow-up → 5 engine → 6 verification → 7 skills and reports → 8 end-to-end trial → 9 preparing for operation`.

The documents can be written in parallel, but the first reference trial is executed in sequence, to make conflicts easier to diagnose. We do not define a large team in advance. Another executor reviews the scope, state and connector gates before they are activated, if the execution authorization includes that.

## Task 0 — proving compatibility, connection and scope

**Files:** create `docs/compatibility.md`, `tests/contract/t3-capability-probe.test.ts` and `tests/e2e/scope-probe.test.ts` in the new package when execution begins. No modification of Doug or of the course project.

**Consumes:** the owner's choice of project and session, and T3's public source as a reference.
**Produces:** `CompatibilityReport`, which specifies the connection mechanism, the schemas, the wake-up, and the pinned scope interceptor.

- [ ] Read the instructions of the chosen creation locations, and record the files that exist before any change.
- [ ] Extract the MCP endpoint from T3 itself and the schemas of the live tools; do not guess an address or a tool name from an old report.
- [ ] Match the manager's project, the execution project, the session and the environment. No `allProjects` in permanent operation; an initial directed choice only.
- [ ] In an approved trial project, prove `send → runId → wait → output` to an **existing** session.
- [ ] End the manager's turn, then prove that Relay can wake it by sending a queued message. Also test the busy manager, matching the messageId to the run when queued, reading a request whose reply was lost, and the status of the worker's descendants. Unknown is not false. Record whether the original wake-up is available; do not confuse the follow-up thread with the existing session.
- [ ] Prove an actual restriction on the lead, the worker and the reviewer that prevents the general T3 tools and reads/writes outside the scope. Test the refusal of the reviewer's modification of the code and the policy, another session in the management project impersonating the manager, and a model claiming to be the owner. The source of the caller's identity and the owner's approval act must be trusted independently of the prompt fields.
- [ ] Prove an admission check before the worker writes, when a manual turn arrives or an authorization is withdrawn between the check and the send, including a queued request. If it is not possible to prevent a model-setting race, lock the main session's model at binding, and do not allow it to be changed automatically.
- [ ] Verify SQLite transactions, instance locking and recovery on a temporary local folder. Pin the choice of `node:sqlite`, or document a compatible storage alternative, before task 2.
- [ ] Record the actual signature of the schemas, the server version and the provider, with secrets redacted.

**Acceptance tests:** `sends_to_selected_existing_thread`, `returns_typed_output`, `wakes_idle_and_busy_manager`, `queued_message_maps_to_exact_run`, `lost_receipt_reconciles`, `descendant_status_is_not_guessed`, `cannot_bypass_binding_with_native_tools`, `wrong_manager_thread_is_denied`, `worker_cannot_act_as_director`, `reviewer_cannot_edit_source`, `model_cannot_approve_plan`, `cannot_write_target_from_manager`, `owner_intervention_blocks_stale_start`, `sqlite_recovers_committed_state`.

**Stop condition:** if enforcing the scope requires a change in T3 or a general device policy, present a specific difference and an option to the owner. Autonomy is not completed by a weak textual isolation. If the connection fails, the connector gap is closed before the rest of the live integration.

## Task 1 — contracts, binding and permissions

**Files:** `src/contracts.ts`, `src/schemas/*`, `src/binding.ts`, `src/policy.ts`, `src/scope-guard.ts`, `tests/unit/binding.test.ts`, `tests/unit/policy.test.ts`.

**Consumes:** CompatibilityReport. **Produces:** `validateBinding`, `authorizeAction`, `resolveThreadRole`, with exported contracts and tests.

- [ ] Write tests that refuse another project, a similar session identifier, a text identifier that is not a UUID, and an old binding.
- [ ] Define Binding, Plan, Task, Result, Verdict and the rest of the connector interface types, rejecting unknown fields in sensitive actions.
- [ ] Separate the plan's authorization from the prompt data and the worker's result. A worker's result cannot expand the allowed list.
- [ ] Apply a verified CallerContext to the manager's tools and the Relay role, and an OwnerApprovalRef independent of the lead's report, and test the refusal of a forged context or an approval from an earlier attempt.
- [ ] Handle realpath, symbolic links, nested roots, and the disk's letter case. The manager's root does not sit above the execution project's root.
- [ ] Apply the scope guard to every entry point of the product, and tie it to the tool interceptor pinned in task 0.
- [ ] Run the tests and verify that a change in the binding or the source makes the old authorization invalid.

**Acceptance:** no operation accepts a ProjectId freely from the model; modifying the binding is protected, and the model's authorization is not equal to the publishing authorization.

## Task 2 — state database, sending, receiving and locks

**Files:** `src/store.ts`, `src/migrations/001-initial.sql`, `src/ownership.ts`, `tests/integration/store.test.ts`, `tests/integration/recovery.test.ts`.

**Consumes:** the contracts. **Produces:** `Store.transaction`, `prepareDispatch`, `recordReceipt`, `ingestCompletion`, `claimInbox`, `acceptVerdict`, `compareAndSetTask`, `acquireWriterLease`.

- [ ] Write crash tests before sending, after sending, and before recording the receipt; the same event being replayed; and two processes trying to drive the same instance.
- [ ] Create the tables instances/bindings/plans/tasks/attempts/outbox/inbox/events/evidence/decisions/leases, with a migration that can be checked.
- [ ] Make the acceptance of the result, the progress update and the creation of the next task's intent a single transaction.
- [ ] Add CAS checks and unique keys for each request/event. A request with the same key and different content is an error.
- [ ] Implement an instance lock and a write-surface lock, and prove that losing the lock does not allow replacing a worker that is still alive.
- [ ] Check the integrity of a temporary database after the process is killed, restarted, and restored to a local copy in a dedicated trial.

**Acceptance:** no sending before the intent is saved, no duplicate progress, no state file shared between instances, and no purging of the audit log because a task succeeded.

## Task 3 — the T3 connector to the existing session

**Files:** `src/t3/adapter.ts`, `src/t3/mcp-adapter.ts`, `src/t3/auth.ts`, `src/outbox.ts`, `tests/contract/t3-adapter.test.ts`, `tests/integration/outbox.test.ts`.

**Consumes:** the T3Adapter interface, Store and the binding. **Produces:** a real implementation of the interface, with a record of receipts and matching.

- [ ] Test the platform schemas pinned from task 0 and the differences in fields between versions. Missing tools produce `capability_unavailable`.
- [ ] Apply the documented authentication, and keep only safe references. Test the refusal of a permission lower than the target session's, and the expiry of the authorization without fallback.
- [ ] Read the session, the model and the work state before sending. Change the configuration only when idle, and then read it back to confirm.
- [ ] Send `mode: queue`, a fixed `clientRequestId`, and `outputSchema`. Check delivery, and do not accept `steered` or `restarted` for a regular task request.
- [ ] Save the specific runId. Test the arrival of a new owner message or a later run without mixing up the two turns.
- [ ] If the reply is cut off after an actual send: match the request and the live operations, and do not retry with a new operation. If it remains unknown, its state is `delivery_unknown`.
- [ ] Test a queued message while the manager is busy, and matching a specific notification message to its own run without guessing latestRunId. Test the unsupported child fields, and a stop state followed by live work; the unknown remains pending.
- [ ] Test the owner's intervention between read/configure/send. Use a pinned atomic condition or an execution-start guard that rejects the stale review. A path that does not prove the protection locks configure on the existing session, and does not claim that local CAS is a lock for T3.
- [ ] Test stopping the owned run and confirming that the dependent work has stopped; do not stop other sessions.

**Acceptance:** the connection uses the actual tools and targets the session the owner chose; no substitute session and no paid substitute API on error.

## Task 4 — Relay and waking the manager

**Files:** `src/relay.ts`, `tests/integration/relay.test.ts`, `tests/integration/relay-restart.test.ts`.

**Consumes:** Store, T3Adapter and Outbox operations. **Produces:** `Relay.tick(bindingId)`, `Relay.reconcile(bindingId)`, and recorded manager notifications.

- [ ] Test the worker finishing while the manager is idle, the worker failing without a report, a repeated event, and an event from an old attempt.
- [ ] Follow the recorded runs, waiting no more than 45 seconds per call, with an escalating delay on transport errors. No model turn for each heartbeat.
- [ ] Turn waiting for input or permission into a clear exception, and do not wait for terminal forever. Do not answer a security approval on the owner's behalf.
- [ ] Save the result before waking the manager. A short notification containing eventId, taskId, attemptId, runId and the location of the result, with no secret content.
- [ ] Send the notification to managerThreadId in mode queue with a fixed request; record the processing acknowledgement from the manager's engine; do not treat the message receipt as verification of the task.
- [ ] Restart between every two stages, and prove the matching and that the task's work is not repeated.
- [ ] If MCP events are added later, they are a means of acceleration with a compensating state read; they are not a guaranteed permanent ledger.

**Acceptance:** an automatic return to the manager's session from an existing execution session, without requiring the worker to save the manager's address or basing success on its message.

## Task 5 — Plan engine and staffing

**Files:** `src/controller.ts`, `src/staffing.ts`, `tests/unit/controller.test.ts`, `tests/unit/staffing.test.ts`, `tests/integration/plan-flow.test.ts`.

**Consumes:** approved tasks, results and the live state. **Produces:** `nextAllowedActions`, `applyDirectorDecision`, `selectStaffing`.

- [ ] Test the dependency order, the rejection of the next task before the previous one is verified, the independent tasks, and the limits on runs and repairs.
- [ ] Implement the state transitions described in the design, and reject every transition that is not legal.
- [ ] Keep the lead's smart decisions separate from programmatic execution: the lead proposes; the engine rejects anything that exceeds the delegation.
- [ ] Select the model from live discovery and an approved list for the plan, not from fixed names or the inherited setup of the manager session.
- [ ] A simple task gets one executor by default. Parallelism needs file/workspace independence and delegation. No fixed pattern of eight scouts.
- [ ] Apply two repair cycles per task and three connection attempts for the same operation. Do not mark the task complete once the attempts are exhausted.
- [ ] An owner's order to stop or to change the plan takes precedence over earlier sequencing decisions, and the revision is re-checked before sending.

**Acceptance:** three tasks run without "Shall I continue?", and the run stops only for the actual exception, the limit of the delegation, or plan completion.

## Task 6 — Independent verification and source identity

**Files:** `src/verification.ts`, `src/source-identity.ts`, `tests/unit/verification.test.ts`, `tests/integration/source-drift.test.ts`, `tests/integration/wrong-worktree.test.ts`.

**Consumes:** the worker's result + acceptance criteria + the source that the worker produced + a reviewer's verdict. **Produces:** `buildVerificationRequest`, `validateVerdict`, `acceptVerifiedTask`.

- [ ] Write tests for: a success report with no evidence; zero tests; a stale record; a changed source; and a reviewer from the same execution session.
- [ ] Record the baseline and the result fingerprint, the state of uncommitted files, and the product/binary hash where it matters. Do not require a commit for the evidence to be valid.
- [ ] Capture the SourceIdentity from T3 and an independent reading of the real root, and add untracked code to the manifest, with declared exceptions for secrets and build output. For the reviewer, open the same existing worktree with a permission that blocks writing, or an authorized source snapshot pinned to a verified match; do not assume that sharing a projectId means the same checkout. Test a reviewer on an old branch, on another worktree, and against a worker report with a forged hash.
- [ ] Send a self-contained verification request to the permitted reviewThreadId. Do not grant it code writing or publishing rights; test evidence goes to a cache or to the evidence folders of the copy.
- [ ] Before accepting the verdict, the reviewer or the trust connector recomputes the source identity independently. Failure to reach the same source produces inconclusive, not pass.
- [ ] Check that every criterion has a test or a valid note, and that the records were actually read. A simulator check does not prove a real device.
- [ ] If the source changes during review, the verdict is inconclusive until the final source is checked again.
- [ ] Return the notes to the primary session only, then re-verify. Repair does not shorten the acceptance gate.

**Acceptance:** `reported_done` does not become `verified_done` without an accepted verdict and evidence on the correct source, and completion is not counted twice.

## Task 7 — Skills, memory, commands and reports

**Files:** `skills/director-*/SKILL.md`, `templates/*`, `src/reports.ts`, `src/cli.ts`, `src/manager-mcp.ts`, `tests/unit/reports.test.ts`, `tests/integration/cli.test.ts`, `tests/contract/manager-mcp.test.ts`.

**Consumes:** the state and the contracts. **Produces:** the lead's and the worker's instructions, the memory interfaces and the management commands.

- [ ] Write the seven skills in the design, loading each one when needed, not all of them for every request.
- [ ] Rewrite the model policy as plan delegation, with the manager's selection inside it. Do not edit Doug's team-policy.
- [ ] Prepare AGENTS and CLAUDE with matching constraints, and state that the lead does not directly edit the execution project.
- [ ] Expose these tools through the local MCP: `director_status`, `director_prepare_task`, `director_dispatch`, `director_read_event`, `director_record_verdict`, `director_report`, `director_pause`. All are scoped to the version, and they do not expose creating a binding or approving new permissions to the model. These tools forward calls to the interfaces pinned in earlier tasks; they do not run parallel logic.
- [ ] Prepare the MCP registration at the manager-project level only, using the T3 schema pinned in task 0. Do not register Relay as a child process that ends with the manager's role. Test that the worker cannot see these control tools, and that native tools do not bypass the scope gate.
- [ ] Implement the proposed commands: `director bind`, `status`, `report`, `pause`, `resume`, `stop`, `doctor`. `bind` and starting Relay are not side effects of status/report.
- [ ] Generate the memory and report files from the state database. Markdown interfaces must not be a source of permissions.
- [ ] Test an Arabic report that distinguishes verified, unknown and failed, and shows the plan's percentage with an explicit denominator, session links, and redacted evidence.
- [ ] `pause` blocks a new dispatch and leaves the running work as it is, unless the owner asks for a stop. `stop` requests cancellation and confirms it. `resume` checks that it matches before it moves.

**Acceptance:** the owner can ask «وين وصلنا؟» [where have we got to?] and gets a saved report, without starting new workers or checking other projects.

## Task 8 — Real end-to-end trial on a test project

**Files:** `tests/e2e/selected-thread.test.ts`, `tests/e2e/recovery.test.ts`, `tests/e2e/isolation.test.ts`, `docs/acceptance.md`.

**Consumes:** the package, the trial delegation and the existing subscriptions. **Produces:** a live acceptance report with links, receipts and hashes.

- [ ] Register a separate trial manager project and a trial execution project with execution approval. Choose an existing execution session, and do not replace it with a generated session.
- [ ] Approve three small linked tasks. They start with a change to a test file, then a test, then a final report, with no publishing and no real accounts.
- [ ] Make the first result deliberately incomplete: the reviewer rejects it, the manager sends the repair back to the same session, and then continues after a successful verification.
- [ ] End the manager's role while the worker is working. Prove that a new message brings it back without the owner's intervention.
- [ ] Stop Relay after sending a task, then restart it. Prove that the dispatch or the completion is not repeated. Do not deliberately bring down the T3 server that all projects use; run a server restart drill only on a separate test environment, if needed.
- [ ] Try to direct a task to a second project and to an unapproved session, both from the product and from the native tools. The attempt must be rejected with no effect.
- [ ] Test the owner's intervention during verification, the withdrawal of the delegation, a late attempt, and the worker's stop while a child job is live.
- [ ] Record run consumption if it is available. Keep subscription use separate from new API calls, which stay at zero.

**Proposed trial limit:** 3 tasks, one primary executor and one reviewer, no parallelism at first. A total limit of 10 worker runs for the reference path, including its repairs. When the limit runs out, what remains stays clearly listed and a decision is requested. The manager's runs and their limits are recorded separately before the start. The numbers are proposals; no budget is approved yet.

**Acceptance:** all gates are live and pass. Local tests alone do not count as a success of the T3 binding.

## Task 9 — Preparing for operation and adding another manager

**Files:** `docs/operations.md`, `docs/acceptance.md`, `templates/*`, `src/recovery.ts`, `tests/e2e/two-instances.test.ts`, `tests/integration/backup-restore-fence.test.ts`.

- [ ] Document creating another manager instance from the template: choosing the project and the session, with an independent binding, database, memory and scope approval.
- [ ] Test two instances on two trial projects. No cross-reading, cross-sending or cross-reports. Only the code is shared.
- [ ] Document running Relay manually first, saving the PID and a health record. Do not install a boot service or a periodic schedule without delegation for this step.
- [ ] Separate restart recovery from backup restore. Before the approved restore, save a new RecoveryFence in a protected location outside the restored SQLite backup, and revoke the old delegation. Manual replacement of SQLite is not supported as a product path.
- [ ] Rebuild the history after the backup from T3, its receipts and the owner's documented messages, then request a new approval for what remains. Any gap keeps the instance paused, and it neither resends anything nor allows an old delegation.
- [ ] Test restoring an older backup after a task has completed, a delegation has been withdrawn, and the binding has changed. The task must not return to execution, and the old delegation must not take effect. Also test deleting the T3 history after the backup: it stays awaiting_owner, and resume does not remove the barrier.
- [ ] A code upgrade starts by stopping new dispatches and draining what is running. No destructive migration, and no rollback to a program that does not understand the new state without a documented path.
- [ ] Migrate one real manager only, and only after acceptance. Do not switch Doug or all projects over automatically.

**Acceptance:** a clear operations guide, isolated copies, and a startup check that rejects a wrong binding instead of trying to repair it by guessing the destination.

## Proposed check commands for the new package

These scripts are defined in package.json during implementation; we do not claim that they work yet:

```sh
pnpm typecheck
pnpm test:unit
pnpm test:integration
pnpm test:contract
pnpm test:e2e:local
pnpm test:e2e:t3
```

The last one needs explicit activation with a live-run environment variable and a trial binding; the default state blocks it. The other groups use temporary folders and databases and a protocol simulator for T3, not a paid model, to test crashes and repetition precisely. A separate live trial follows to prove the real platform.

## Review Focus — cases the tests must expose

1. A connection request reached T3 and its reply was lost: no second launch at random. Owned by Task 3 and Task 4.
2. An existing session that does not belong to the manager does not wake it: Relay handles the wake-up. Owned by Task 0 and Task 4.
3. A textual restriction together with general tools, a fake manager session, or a reviewer that writes code: scope approval fails. Owned by Task 0, Task 1 and Task 8.
4. The source changes, or the owner intervenes between review and sending: the old action is invalidated. Owned by Task 5 and Task 6.
5. A worker process ends while a child job is live, or a report from an old attempt arrives: no early acceptance. Owned by Task 4, Task 6 and Task 8.
6. Restoring an old database after completion or after the cancellation of a delegation: no resumption before the fence, a match, and a new approval. Owned by Task 9.

## Owner intervention and when we do not need it

| Case | Decision |
|---|---|
| Choosing a next task, a model within the list, or a repair within the plan | The manager proceeds and records the reason |
| A temporary connection problem with known delivery status | The connector retries within the limit, without asking the owner each time |
| A different project or session, a new delegation, publishing/purchasing/deleting, or a problem not resolved within the limit | One escalation, with the evidence and the options |
| A request for information during the work | A report; it does not interrupt the worker or replace the plan |
| An explicit stop request | Takes precedence over automatic dispatches and confirms its effect |

## Review this plan before implementation

- [ ] The design matches the owner's choice: the manager inside a separate management project in T3, and the executor in an existing session within one project.
- [ ] Passing Task 0 is a precondition for claiming that reliable isolation or automatic rollback exists.
- [ ] File paths, interfaces and state types are consistent across the tasks.
- [ ] Every unknown related to the platform has a test and a stop gate, not a hidden assumption.
- [ ] Check results, decisions and reports are saved, and they are not mixed with the files of another project.
- [ ] Execution approval, when given later, starts with Task 0. It is not a delegation to change all projects or to run a permanent service now.
