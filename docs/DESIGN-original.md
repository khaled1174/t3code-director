# A single project manager across T3 Code sessions — proposed design

Date: 1 December 2026, Riyadh time.

Status: design and a plan for review before implementation. Neither the product nor any connection, session or follow-up service has been created.

## 1. The decision we agreed on

The owner chose to run the manager **inside T3 Code, in a separate management project**. This manager is dedicated to one execution project only. The owner selects the execution session that exists in that project. The manager discusses the goal, plans, and sends prompts to that session; then it reviews the results and follows up the tasks automatically within the approved plan and permissions.

Another manager for another project means a separate instance: a management project, a manager session, a binding, memory, a state database, and separate reports. Sharing the program's code does not mean sharing the projects' memory or their permissions.

This document adopts this choice. Running from a conversation outside T3 is not part of the first release.

## 2. Goals of the first release

- Bind a manager located outside the execution project to an existing execution session that the owner chooses.
- Discuss the plan once, then follow up on the tasks without asking for approval of each prompt.
- Select models, effort and the number of executors within the plan's delegation, while checking what is actually available.
- Return the result to the manager even if its role has ended, or the connection dropped and later came back.
- Independent verification tied to the actual source of the work, then repair or moving on to the next task.
- Save what was sent, what came back, and what was verified, and show a report when the owner asks.
- Prevent sending to, or reading, the work of another project through the approved control paths.

Out of scope: a manager across all projects, changing the current Doug, copying project files, moving production databases, buying credits, publishing, submitting to app stores, modifying Git operations, or SSSF. Any expansion of these permissions needs an explicit delegation tied to the plan.

## 3. What was actually checked and what is not yet verified

### Locally

- Doug's instructions, the team policy, and the planning, dispatch, verification and memory skills were read. The current Doug works across several projects, and its model selection is per task; we will not copy these two behaviours to the new manager.
- The `Multi-Agent Orchestration` course project was examined: creating agents and resuming sessions are useful as a reference, but its default path is not a ready connector to a T3 session that the owner specifies.
- The installed T3 Code (Beta) app shows version `0.1.13` in its package data. This does not prove the version of the running server, or that it matches the public source.
- The current environment shows Node `22.22.3` and pnpm `11.25.0`. Importing `node:sqlite` succeeded and shows an Experimental warning; this choice must be pinned and the restore tested before relying on it.
- The live T3 tools are not exposed in this conversation. The intended session was not read, and sending to it was not tested.

### From the official T3 source

Reference revision: `0192cf0d770dc3b948f2ff3efa3682b67a17ce81`, dated 1 December 2026. The links are in section 14. The tool schema must be rediscovered from the actual server before coding against it.

- There are tools for reading the project and sessions, sending to an existing session, waiting for a specific run, setting the model, and returning data according to a schema.
- Sending may start a turn, queue behind one, or steer an existing turn. So we use an explicit mode, and we do not treat `auto` as a separate task send every time.
- The source checks the child-task relationships before returning a wake-up promise in `t3_thread_wait`. **We do not assume the manager is woken automatically when an old session chosen by the user ends.**
- MCP events and Workflows exist in the current source. They are not evidence that they are enabled in the installed version.

## 4. Alternatives and recommendation

| Alternative | Advantage | Reason for choosing or excluding |
|---|---|---|
| Skills only, plus a return message from the worker | Fastest to try | Not enough when the worker crashes, the return message is lost, or the manager's role ends |
| T3 Workflows directly | Saved state and ready-made coordination | A useful reference, but `agent(thread=...)` continuation is documented for a session handle produced by an earlier step; it is not proof that it covers any existing session the owner selects |
| T3 manager + a small local package for binding, state and follow-up | Keeps the selected session, and adds recovery and scope verification | **Recommended for this release**, reusing the native wake-up only if the integration test proves that it covers the required state |

The recommendation is an engineering proposal for review. It does not mean approval to run services or to modify T3 now.

## 5. Parts and relationships

| Part | Where it lives | What it owns and what it can do |
|---|---|---|
| The owner | T3 interface | Sets the goal, the project, the execution session, and the delegation limits, and answers the exceptions |
| Manager session | A separate management project | Reasoning, planning, team selection and report review; it does not edit the execution project's code directly |
| State engine and scope gate | A local package specific to the instance | Pins the binding, records sends and results, and rejects transitions and destinations that are not allowed |
| T3 connector | Behind the gate | Performs the actual T3 operations after checking the binding; it does not pick an alternative destination on its own |
| Relay service | A light local process per instance | Waits for the registered runs and wakes the manager session with the result; it does not use a model just to wait |
| Execution session | The intended project within T3 | Receives a self-contained prompt, executes within scope, and returns the report and evidence |
| Verification session | The same project, a separate role | Checks the source, the result and the tests; it does not repair the code while issuing its verdict |
| Instance memory | Separate local storage | The plan, the tasks, the binding, the evidence, the decisions and the resume markers |

The primary execution session is chosen by the owner. The owner names the verification session at binding time, or allows the manager to create it inside **the same project**. Creating additional executors must be allowed in the plan; it is not inferred from the permission to send to the primary session.

```mermaid
sequenceDiagram
    participant O as The owner
    participant M as Manager in a separate management project
    participant G as Scope and state gate
    participant E as Designated execution session
    participant R as Relay service
    participant V as Verification session
    O->>M: Goal, plan, permissions and destination
    M->>G: Send the approved task
    G->>E: prompt + taskId + attemptId + outputSchema
    G->>R: Record runId and wait for this run
    E-->>R: Run ends with a readable result
    R->>G: Save the event, the result and the read marker
    G->>M: Add one event to the manager's queue
    M->>G: Request verification of the same source
    G->>V: Acceptance criteria, evidence and source identity
    V-->>R: Structured verification verdict
    R->>M: Result saved and available
    alt Verification passes
        M->>G: Approve the result and send the next task
    else Defect within scope
        M->>G: Send the task back for repair, then verify
    else Decision exceeds the delegation
        M->>O: The exception, the options and the impact
    end
```

## 6. The pinned binding

`Binding` collects values that are taken from T3 itself, not from similar-looking names:

- `bindingId`, `bindingRevision` and `instanceId`.
- `manager.environmentId`, `manager.projectId` and `manager.threadId`.
- `target.environmentId`, `target.projectId` and `executionThreadId`.
- The optional `reviewThreadId` and the list of additional delegated sessions.
- The actual roots of the manager's workspace and of the allowed project workspaces, with the source and the time of verification.
- `policyRevision`, and the delegation of models, permissions and limits.

Identifiers are opaque strings; we do not assume they are UUIDs. A difference in the disk name or the path does not change the binding automatically. Deleting the session, or moving it to another project, makes the binding invalid until review. Moving or replacing the manager session requires an explicit update to the binding, not a guess from the name.

Changing the model in the execution session while it is idle is allowed only if the plan's delegation covers it. We do not switch it during an active turn, or if the user adds a new turn before sending.

### Source identity of the work for each attempt

A project identity is not enough. For each attempt we pin the `SourceIdentity` from T3 data and an independent read: the environment, the project, the execution session, the `runId`, the actual root, `worktreePath`, the branch, and HEAD if present; plus the manifest of the relevant files, including untracked code, the hash of how it is computed, and the required build outputs. Secrets and excluded build files are recorded as explicit exceptions, not as part of what was reviewed.

The reviewer is attached to the same workspace, in a mode that blocks editing its code, or to an authorized source snapshot that is pinned to a verified match and includes the uncommitted changes. The snapshot is not created from the default branch, which would ignore them. Before the verdict, the reviewer rereads the identity and recomputes the hash independently. The worker's hash is a claim that needs matching; it is not the only source of trust.

## 7. Running the connection step by step

1. **Discovery:** discover the actual tools and schemas, and the server version. Read the selected project and session, and find out their permissions, activity, workspace and the available models.
2. **Pinning:** saves the binding with its identities after matching the owner's choice. The manager does not periodically discover the other projects.
3. **Send gate:** reads the latest binding, plan and permissions; checks the task's approval, who holds write access, the session's idleness, and the hash of the inputs.
4. **Saved intent:** records the message in the Outbox and a stable request identifier before connecting. A retry of the same operation uses the same identifier and the same content.
5. **Sending:** `t3_thread_send` to the designated `executionThreadId` with `mode: queue` and a structured result. Neither `restart` nor `steer` just to start the task. If the session is busy with the user's work, we wait and escalate the conflict when needed.
6. **Platform confirmation:** saves `messageId`, `runId` and `delivery`. A network timeout means the result is unknown; we do not assume the request did not arrive.
7. **Follow-up:** the Relay service follows that same `runId`, not the latest turn in the session. The main path is a bounded wait, repeated programmatically while the state is saved. MCP events are an optional later improvement, and they are not a condition for sessions to continue inside the same server.
8. **Delivery to the manager:** saves the result in the Inbox, then sends a short event with a stable identifier to the manager session, in queue mode so that it does not interrupt a discussion with the owner.
9. **Verification:** the manager matches the result to the task and requests an independent check of the resulting source. An apparent success of the worker's turn does not close the task.
10. **Sequencing:** the engine pins the manager's permitted verdict, then sends the next task. A structured report or a worker's message does not grant new permissions.

We do not ask the worker to follow up the manager. A return note may be attached to the prompt, but the approved route is the relay service. The absence of `next`, or failure to prove the native wake-up, does not allow the manager to end its role while claiming that the return is guaranteed.

### Activating the connector

Manager and worker sessions use the owner's existing accounts in T3. The Relay service needs a separate documented channel: MCP through the endpoint that T3 exposes, with OAuth and suitable delegation for sending, or a documented local mechanism that is proven in the feasibility test. We do not read T3's login token files, and we do not reuse an internal credential stolen from a session.

The first sign-in, or the renewal of an expired authorization, may need one step from the owner. We do not widen the session's permissions to get around a refusal by T3. We do not use a public server or a public Webhook in the first release.

### The lead's interface inside T3

We add a local MCP server specific to this instance to **the manager project's settings only**, not to the settings of all projects. It runs over stdio and exposes limited commands for: the state, preparing an approved task and sending it, reading a saved event, recording a verification decision, issuing a report, and stopping. Every request is tied to the pinned instance; it does not allow passing an alternative project or policy path.

This interface talks to the state engine and the connector, and uses Relay as a separate process that can be resumed. The relay does not depend on the lifetime of the MCP process that belongs to the model's role. The worker and the reviewer do not get tools to change the binding or approve the plan. The plan's delegation is taken from a documented owner action in the manager session, not from a repository file or a worker's result.

Registering MCP on the management project alone does not prove that the caller is the bound `manager.threadId`. The feasibility stage must prove a trusted `CallerContext` from the run channel, not a field sent by the model. The server accepts administrative actions only from the pinned manager session or the Relay service role. Another session in the same management project is rejected, and the worker is prevented from acting as a manager, and the reviewer from repairing the code.

Plan approval requires an `OwnerApprovalRef` that proves the owner, the approval channel, the plan hash and the policy revision. Its initial path is a native user event whose source can be documented from T3, or a protected local management action outside the agents' permissions. The lead's summary of the user's words, another agent's answer to a question, or a tool result is not an owner's approval. If the platform does not provide a trusted identity proof, this path stays locked until the feasibility test settles it; we do not fabricate attestation.

## 8. Isolation is not just text instructions

All product operations pass through a gate that ties the destination to the approved project and sessions. The gate does not accept a free `projectId` from the model. The binding setting is protected from changes by the manager and the worker, and changing it is an explicit owner action.

**Mandatory feasibility gate:** it must be shown that the bypass route through T3's automatically added general tools or system commands is blocked. A skill pack or an additional MCP does not automatically block these tools. We test applying a trusted constraint to the lead, the worker and the reviewer, with a supported tool interceptor or an actual permission interface in the current version. Direct reads and writes outside the allowed roots, changes to the policy, and checks of the caller's identity are also tested. Any alternative execution model must pass the constraint for its own role; success of the Claude constraint does not automatically prove the Codex constraint or any other.

If this constraint cannot be enforced in the selected T3 environment, we do not describe the system as isolated, and we do not enable autonomy. The result is documented, and a limited change in T3 or a separate environment is presented for decision. Neither T3 nor the general device policy is changed implicitly.

This is protection against routing errors and against bypassing the product's permissions; it is not a promise of isolation against the device's system administrator. The actual test, not the existence of a policy file, is the acceptance condition.

## 9. State and reliability

Task states:

`planned → ready → dispatching → running → reported_done → verifying → verified_done`

Clear branches: `delivery_unknown`, `needs_fix`, `blocked_external`, `awaiting_owner`, `cancel_requested`, `cancelled`, `failed`.

- No transition to `verified_done` without evidence for every acceptance criterion on the resulting source.
- For each send: a task, an attempt, a request identifier and a T3 run identifier.
- The Inbox has a unique key that prevents processing the end event twice. A late response to a previous attempt does not close the new attempt.
- Local SQLite with transactions and migrations, and a separate state store for each manager; no SQLite WAL on SMB/NAS.
- A lock on the manager instance and a lock on the write surface; one writer by default. The expiry of the local lock does not prove that a T3 agent has stopped; it must be checked before any alternative.
- After a restart: reconcile the Outbox with the live state first, then resend only after the unknown is settled. No claim of exactly-once guarantees for all external commands.
- Recovering from a process crash is not the same as restoring an old SQLite backup. Supported restore happens in pause mode, with a recovery fence saved before it, outside the restored backup, and it revokes the old backup's delegation. The T3 history after the backup point (messages, receipts, runs and decisions) is reconciled, and a new owner approval is requested for what remains. If the history cannot be proven, or its records are missing, the instance stays stopped and does not automatically re-run tasks or an earlier delegation. Replacing database files manually is not a supported restore path.
- No future tasks are scheduled in advance in the execution session; the next task is sent after the previous one is approved.
- The owner's stop blocks new dispatches and requests stopping the runs owned by the instance only. `cancelled` does not appear before confirming that the child work has stopped.
- A conflict from the owner's input, or a change in the source during verification, stops acceptance until the two are matched. Resumption does not consume a delegation that has been withdrawn.

The local lock does not reserve the T3 interface from the owner. In the first release the lead is allowed to change the model of **a session whose runs it administratively owns** only. If the platform does not prove an atomic condition or a trusted execution-start guard that prevents a race with a manual turn, the model of the existing execution session is pinned at binding time, and the lead chooses from the allowed models for the delegated additional sessions without changing the existing setting. We do not impose a model update on the user's turn.

Each prompt includes an admission check when the worker starts: BindingRevision, PlanRevision, SourceIdentity and the task's permission. If the user intervenes, or the delegation is withdrawn, between the check and the send, the queued request that the instance owns is cancelled where possible, or it is stopped before writing by the start guard. If it has already started, an interruption is requested and the stop is confirmed, and no replacement is launched. The conflict policy is a conservative stop and re-matching, not a claim of atomicity that does not exist in the API. Refusing autonomy is mandatory if the start check cannot be enforced for the path in use.

## 10. The manager's reasoning, models and cost

The lead: Claude from the owner's subscription, preferring Opus and then Fable if they are actually available and within the delegation. Identifiers are pinned from the platform; old version names are not carried over from Doug as live evidence.

The plan's delegation contains the list of execution and verification models and the supported effort options. The manager chooses within them for each role, without repeated questions. Google/Gemini and paid API keys are outside automatic routing unless the owner explicitly changes the delegation.

Proposed policy for the first release:

- Small task: one executor, then verification proportionate to the impact.
- Linked work: a sequential task plan; we do not multiply executors merely because there are many files.
- Independent parts: up to two executors in parallel on separate, authorized workspaces, then the merge by the responsible writer. No worktrees or commits without delegation.
- One independent reviewer; the worker does not review its own work as an independent verification.
- Two automatic repair cycles per task; after them the task remains incomplete and the manager presents the diagnosis. Independent tasks may continue if the plan allows.
- Three connection attempts, spaced apart, for the same operation; when delivery is ambiguous, there is no blind resend.
- No model calls to summarize every event or heartbeat. The lead is called when requested, for a meaningful result, or for an exception.

Each plan sets the ceiling for worker runs, parallelism and time. Usage comes from the source when available; what is unknown remains unknown. A subscription does not mean unlimited usage, and counting runs is not a financial ceiling imposed by the provider.

## 11. Memory and reports

The authoritative source is the state database. The Markdown files are generated, readable interfaces: `PROFILE.md`, `PLAN.md`, `STATUS.md`, `TASKS.md`, `SESSIONS.md`, `DECISIONS.md`, `REPORT.md`.

The report shows: what the owner requested, the approved tasks, what was sent and where, the actual model if known, what came back, what was verified on which source, the failures and the unknowns, and the decision required. Progress = verified tasks ÷ approved plan tasks that are not cancelled. It is not a guessed percentage of the product's completion.

No secrets or real account contents are kept in memory. Safe evidence references are stored. Correcting a historical fact is added as a new record, and the reason for an earlier decision is not rewritten.

## 12. Proposed skills

These are new dedicated skills; there is no claim that they are installed:

1. `director-context`: understanding only this project, its decisions and its limits.
2. `director-plan`: acceptance criteria, dependencies and planning size.
3. `director-staff`: selecting models, effort and the number of workers within the delegation.
4. `director-dispatch`: the task contract, the pinned binding and confirmed sending.
5. `director-verify`: independent checking and the validity of the evidence.
6. `director-recover`: failure, stopping, restore and limited escalation.
7. `director-report`: saving progress and answering the owner from the recorded state.

They draw on BMAD, Superpowers, Doug and GSD, with review of the text and the licence. They do not implicitly copy the permissions of a manager across everything, publishing commands, or Git. Not all skill packs are installed, and the guide for all projects is not loaded into the lead.

## 13. Release stages and the completion criterion

First: prove the binding, the protection and the wake-up on the actual T3 version. Second: build the contracts, the state, the connector and the relay. Third: the plan logic, the skills, the verification and the reports. Fourth: a trial on one test project with three tasks. Fifth: run the first real manager after its destination has been chosen and its plan delegated.

The release succeeds when it completes three linked tasks in the designated session, among them a deliberate failure that is repaired and re-verified, with a relay interruption followed by resumption without duplication, and rejection of an unauthorized project/session. The owner does not intervene between tasks, and a task that is not verified stays open.

## 14. References and the limits of reliance

- [T3's official send and wait tools](https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/apps/server/src/mcp/toolkits/orchestrator/tools.ts).
- [Schemas for send, wait and result](https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/packages/contracts/src/orchestratorMcp.ts).
- [Server check of the session wake-up conditions](https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/apps/server/src/mcp/OrchestratorMcpService.ts).
- [Binding external applications, OAuth and MCP events](https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/docs/user/outside-agents.md).
- [T3 Workflows](https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/docs/user/workflows.md), [the contract of its skill](https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/skills/t3-workflows/SKILL.md).
- [Adding MCP at project level](https://github.com/pingdotgg/t3code/blob/0192cf0d770dc3b948f2ff3efa3682b67a17ce81/docs/user/tools.md). It does not imply disabling T3's internal tools.
- Locally: `/Volumes/work/doug-cos/` and `/Volumes/disk2-1/project/Tactical Agentic Coding Course/Multi-Agent Orchestration/multi-agent-orchestration/`; for reference only, not modified.

The architecture, contracts and limits proposed here are design decisions, not properties that we claim already exist in T3 or in a ready-made skill.
