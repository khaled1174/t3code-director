# Project Director v0.1 delivery — 1 December 2026

The design and the implementation plan were updated to review 3, and an independent guarded version was implemented in `/Users/owner/project-director`. Each database has one manager and one target project; the execution and review sessions can change, and the manager's own session can be replaced within the linked management project.

## What works

- Approval of a plan by its hash, once; then execution, checks, review, repair and the next task proceed.
- A session record that rejects the wrong project, environment and workspace, and distinguishes a session's retirement from its work stopping. No alternate writer with a run or unresolved children.
- An intent saved before sending, an attempt linked to a real run, and reconciliation of unknown outcomes, without blind repetition.
- Real check commands with no shell interpolation, with exit and output evidence and the source manifest, then an independent reviewer on the same workspace. A worker's report alone does not complete the task.
- pause/resume/revoke; a visible quota, with no invented reset time and no repair consumed; and saving the return time when it is actually known.
- Read-only reports, recovery after a restart from the same SQLite, and notifications that reach the manager's session in a separate project.
- Three skills and an AGENTS template for the project manager. No runtime dependency outside Node libraries.

```mermaid
flowchart TD
  O[Owner: the goal and plan approval] --> M[Manager session in a separate management project]
  M --> C[State and routing engine, and Relay]
  C --> G{Match of project, environment and workspace}
  G --> S1[Selected execution session in the target project]
  G --> S2[Alternate session in the same target project]
  S1 --> R[Result linked to the task, attempt and run]
  S2 --> R
  R --> V[Actual software checks]
  V --> Q[Independent review session on the same source]
  Q --> C
  C -->|Notification to the designated T3 session| M
  C -->|Success: next task, failure: limited repair| G
  M -->|Obstacle that needs only a decision| O
```

watch chooses in sequence from the registered sessions, or the manager uses observe-only and then chooses explicitly. Choosing the team, the model and the effort is the manager's responsibility, within the plan's delegation and the T3 tools available; scheduling the first eligible session is not, on its own, an intelligent management judgement.

## Evidence

| Check | Result | What it proves |
|---|---|---|
| Local tests | 44/44, zero skipped | SQLite, routing, repetition, quota, source, operations and races |
| TypeScript | Passes | Consistency of the enabled types |
| demo without network | 3/3 tasks, 8 simulated attempts | A journey that can be repeated without T3 or a provider |
| Actual T3 | L1, L2 and L3 verified_done, 7 attempts | A failed check and its repair, two consecutive follow-up operations, and a change of executor |
| Additional live check | F1 verified_done, 2 attempts | The hardened connector, source checks and review; rejection of another project before sending |
| Manager notifications | 9 delivered and 9 ACK | Events reached the manager's session in the management project and on the correct run |

In the check crash test, the Relay owned by the trial was actually killed. It kept the resumption from writing until the check group stopped by its own limit, and then it recorded check_interrupted. Recovery does not kill an unknown process merely because a saved PID exists.

The live trial used two new projects only:

- Target: `3e56ce49-4117-4189-9b15-6ec51c0aa953`.
- Management: `922f6716-431c-4ce6-97c2-50e59de55f92`.
- Environment: `13019e83-f17c-45b5-9df6-07ccb071ec02`.
- The first executor retired and the replacement completed; the attempt history is kept.
- Claude Opus 5.5 via claudeAgent and effort=low, on an existing subscription. No new keys or balance top-ups. Neither cost nor quota was measured.

The figure of 9 covers the execution and review in the two live plans; it excludes session setup, ACK roles and local attempts. It is not a performance assessment or a comparison of models.

## Review

One independent review was carried out, and its findings were then repaired with regression tests. The most important were: matching the source workspace, preventing a completed plan from being run again, the priority of verification over another independent task, stopping during the notification, recovery of check operations, validation of the model lists and the DAG, showing the missing run, the manifest and the quota time, and the atomicity of the setup/registration.

The hardening tests revealed an additional fault when the reader of the check-result channel died, and it was repaired. The failed records are kept. We do not claim a second independent review after the repairs, or a security certification.

## Limits

- Guarded routing: it does not stop an agent running under the user's own account from bypassing the instructions with its native tools.
- The test manager receives ACKs; we did not test the quality of a real manager's reasoning, or its choice of a team for a production project.
- A foreground Relay with no permanent service. The host process and T3 must stay available, or the same database must be resumed later.
- The CLI does not show clientRequestId. Not finding a marker in the reading window does not prove that the message was not delivered. An old run that cannot be proven remains an obstacle; the state of a newer role is not borrowed.
- The registered model and the model list are checked. The effort does not appear in the metadata the connector relies on, so it does not claim to prove it.
- Not in v0.1: ongoing re-planning or raising its limits, restoring an older database, parallel writing, running on another host, or a daemon. No manual editing of SQLite to bypass obstacles.
- Node 22.22.3 is installed, and node:sqlite emits an ExperimentalWarning; the tests used a real database.

## Getting started and preserving the work

README.md explains init with a live link, then plan, approval by hash, and running watch. The template `templates/manager/AGENTS.md` and the skills are ready to customise for the management project you choose. The demo runs without a network and cleans up its temporary resources.

No manager was activated on Doug, vi task or any other real project. The general T3 setting did not change, and there was no deployment, Git mutation, SSSF or purchase. The T3 laboratory and its evidence were kept for review; no Relay or live relay work is left in it when the delivery is closed.

The two updated documents in docs/ are synchronised with the two original delivery paths in visualizations. The two original versions are kept beside them. The short evidence is in docs/evidence/, and the live assets are in .director/live/control/.
