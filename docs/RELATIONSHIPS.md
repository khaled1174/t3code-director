# Relationships: who talks to whom, and who decides what

This document was written before the implementation of v0.4.0, after research into T3's own sources and into the owner's previous manager (Doug). It is the plan that was implemented against, and anything in it that is not verified is marked.

## What the owner wants

1. Talks only to **the manager**, and the manager holds the permissions to act.
2. The manager is **flexible**: «شغّل المشروع على موديل كذا» [run the project on a certain model], «خلّ المهمة الثالثة على Codex» [leave the third task on Codex], at any time, in plain conversation.
3. Whoever works on the project is **a coordinator** that does not execute the work itself: it distributes it among **sub-agents** and reports back to the manager.
4. An independent **reviewer** with a different model.
5. No complexity: one manager for one project, with no terminal and no identifiers.

## What the research found

Source: T3 contracts on the `main` branch (`packages/contracts/src/orchestratorMcp.ts`, `apps/server/src/mcp/toolkits/project/tools.ts`, `docs/orchestration-v2/orchestrator-mcp-server.md`), read on 2 December 2026. The version installed at the owner's is 0.1.13 and may differ; what was seen live on it is noted.

| Question | Answer | Confidence |
|---|---|---|
| How does the manager know which models are actually available? | `orchestrator_capabilities`: each provider (`providerInstanceId`, `driverKind`), its models, and the options of each model (`options`: `id`, `values`, `default`), and whether it can run a sub-agent (`canRunChildTask`) and one from another provider (`canRunCrossProviderChildTask`) | Read from the contract |
| Can effort be chosen? | Yes. `target.options`, such as `{effort: "max"}`, and the supported values for each model in `orchestrator_capabilities` | Read from the contract |
| How does the coordinator run a sub-agent? | `delegate_task`: `task`, `target{providerInstanceId, driverKind, model, options}`, `role`, `isolation` (`shared` by default: the same working folder), `mode` (`async`/`wait`). The child is a real T3 session with the `subagent` attribution | Read from the contract |
| Can a Claude coordinator run a Codex agent? | Yes, if `canRunCrossProviderChildTask` is true for that provider | Read from the contract; not observed |
| Does the coordinator see its sub-agent's question? | The `delegate_task` result contains `hasPendingQuestion` and `pendingApproval` | Read from the contract; not observed |
| Does the manager wait until the sub-agents finish? | `t3_thread_wait` has `untilDelegatedWorkSettled` | Read from the contract; not observed |
| Can the manager register a project and create a session? | `t3_project_list/read/create(workspaceRoot)`, and `t3_thread_launch(title, projectId, modelSelection, workspaceStrategy)` with the values `root`/`worktree`/`existing_worktree` | Read from the contract; **seen live**: a session registered the manager's project, and the manager created two sessions in another project |
| Do sub-agent sessions appear in the list? | A list item has `parentThreadId` and `relationshipToParent`; display is controlled by the `includeSubagents` option in the MCP tool. The behaviour of `t3 thread list` in the CLI is unknown | **Not verified** |
| Is management across two projects allowed? | The document says no. On 0.1.13 it succeeded live (sending and creating) | Conflicting; a risk when T3 is updated |

From Doug's folder (`cos-dispatch`, `team-policy.json`): no default model or effort for execution; the owner is asked one grouped question with real options; one task's choice is not carried over to another; «اختر أنت» [you choose] is a delegation for that task only; no silent substitution. This is the owner's rule, and v0.3.0 violated it.

From [delegate-skills](https://github.com/amElnagdy/delegate-skills) (README only): "paths" that link the type of work to an agent, a model and an effort, and a coordinator that distributes work across external CLIs and reviews the diffs. This matches the coordinator idea, but the agents are outside T3 (no session and no question appears), and their full loop is implemented in their setup with Claude Code as the only coordinator.

## Relationships

```
Owner ──talk──► Manager ──./director──► Record (engine) ──t3 thread send──► Coordinator ──delegate_task──► Sub-agents
   ▲               │  ▲                     │                                  │
   │               │  └── evidence, events ─┘                                  └── result ──► Record ──► Reviewer
   └── one decision┘ (question, approval, stop)
```

| Party | Talks to | Decides | Does not |
|---|---|---|---|
| **Owner** | Only the manager | The goal, the plan, **who works** (the coordinator, the sub-agents, the reviewer: the agent, the model and the effort), and every decision that is recorded | Does not need a terminal or identifiers |
| **Manager** | The owner; reads any session in T3; sends to the project only via `./director` | Writing every prompt, ordering the ready tasks, repairs within the limits | Does not choose a model or an agent on its own, and does not approve a plan without the owner's words |
| **Record** | T3 through the CLI | Whether the task arrived, whether the checks passed, whether the verdict is accepted | Does not start work on its own |
| **Coordinator** | Its sub-agents; replies to the record | Splitting the task and merging the parts | Does not execute the task's work itself, does not replace an agent the owner selected, and does not make a commit |
| **Sub-agents** | The coordinator | The execution details within their brief | Do not see the coordinator's history |
| **Reviewer** | Replies to the record | Pass or fail of each criterion, with evidence | Does not edit the project |

## The pivotal decision: "who works" is the owner's decision, outside the plan

v0.3.1 (not delivered) put the team inside the approved plan. This contradicts flexibility: changing the model in the middle of the plan would have required cancelling it and approving a new plan. The correct approach:

- **The plan** = what is built and how it is verified. It is approved once and locked by its hash.
- **The team** = who works. The manager records it from the owner's words (`./director team … --owner-said`), and it changes at any time without affecting the plan, for the whole plan or for a single task. Every change is an event in the record, with the owner's text.
- The change applies to the **next send**. A run in progress is not interrupted.

### What the owner says and what happens

| The owner says | The manager does | It records |
|---|---|---|
| «الوكلاء الفرعيون Codex بجهد عالٍ» [sub-agents Codex at high effort] | Checks availability (`orchestrator_capabilities`) | `team --subagents "…" --target '{…}' --owner-said "…"` |
| «المهمة T3 على Claude Opus» [task T3 on Claude Opus] | The same, for one task | `team --task T3 --subagents "…" --owner-said "…"` |
| «غيّر موديل المنسّق» [change the coordinator's model] | `t3_thread_configure` while the session is idle | `session-sync --thread …`, then `team --coordinator "…" --owner-said "…"` |
| «أبغى المنسّق Codex بدل Claude» [I want the coordinator to be Codex instead of Claude] | Creates a new session in the project folder | `session-add --thread … --role executor`, then `session-retire` for the old one |
| «T4 يشتغل عليها المنسّق الثاني» [the second coordinator works on T4] | — | `team --task T4 --session <session> --owner-said "…"` |
| «اختر أنت» [you choose] | Chooses for this plan only, and says what it chose and why | The same commands, and the owner's text «اختر أنت» [you choose] |

### What the record enforces and what it trusts

| Item | Status |
|---|---|
| The coordinator's and reviewer's sessions belong to the project and its folder | **Enforced**: T3 is checked before every send |
| The session's model is the recorded one | **Enforced**: a mismatch stops the send until `session-sync` |
| The team reaches the coordinator with every task and every repair | **Enforced**: the record writes it into the contract, not the manager's memory |
| A change of team without the owner's words | **Rejected** by the command itself (a text check: a manager that breaks the rules can write words that were never said, and the record shows it) |
| Session effort | **Recorded only**: `t3 thread show` does not show the effort, so the record cannot verify it |
| That the coordinator actually delegated and did not execute the work itself | **Not visible to the record**. The evidence is the coordinator's summary and what the reviewer reads in its session |
| A question from a sub-agent | Two routes: the coordinator escalates it to the owner with its own question (a signal proven live), and the record checks the sub-agent sessions if the CLI shows them (not proven) |

## Sub-agent routes

| Route | When | Trade-off |
|---|---|---|
| **T3 sub-sessions (`delegate_task`)**, the default | Any agent registered as a provider in T3 | No installation; everything appears in T3; the model and effort are passed on as the owner chose them |
| **delegate-skills paths** | An agent that is not a provider in T3 | Runs outside T3: no session, and its question does not reach anyone; it needs a global installation and approval of the paths |
| «المنسّق يقرر» [the coordinator decides] | An explicit delegation from the owner for this plan | No guarantee for any model |

## Implementation plan

1. **The record:** the `team` record (the coordinator, the reviewer, the sub-agents, and the per-task overrides) changes only with the owner's words. The team in force enters the contract of every execution run and is saved on the attempt. A session override for a task determines who receives it. The `team` field is removed from the plan.
2. **Coordination protocol:** a self-contained brief for each agent; `target` as recorded; staying in the role until everyone finishes; a sub-agent's question is escalated by the coordinator to the owner, and the coordinator does not answer it; no commit.
3. **The connector:** an active run of the coordinator with a sub-session waiting for a question that reads "waiting for the owner" and names the session. It has no effect if the CLI does not show sub-sessions.
4. **Commands:** `team` (show and change), and `session-add --thread --role`, which reads from T3 without a file.
5. **Manager instructions:** the tools by name, the grouped question before any session is opened, and the "What the owner says" table above.
6. **An unapproved plan is replaced** (it was found in v0.3.1 that editing it was rejected).

## Test plan

- A test that fails first for each behaviour, then deliberate mutants.
- A full journey through the real CLI against a `t3` written for the test: start, asking about the team, approval by the owner's words, a send that carries the team, a sub-agent asks a question, changing the team for a task in the middle of the plan, review, completion.
- Property test: changing the team at random in the middle of the plan breaks no invariant.
- **Live (at the owner's):** `prompts/live-acceptance.txt`. It catches what was not proven: the shape of the sub-session in `t3 thread list`, whether `target` reaches the sub-agent, and whether the relay remains live.
