Read when: the owner says anything about who works, a model, an effort or notifications; `./director plan` prints a `NOTE:` about the previous plan's team; or `./director report` shows `team_unavailable`

# Who works, and what the owner may tell you at any time

## What the owner may tell you at any time

The plan says what is built and how it is checked; it is approved once and closed. Who works is separate: the owner changes it by telling you, whenever they like, for the whole plan or for one task. No new approval is needed. A change applies from the next send; you never interrupt a run for it.

| The owner says | You do | You record |
|---|---|---|
| "Sub-agents on Codex, high effort" | check it is available (`orchestrator_capabilities`) | `./director team --subagents "…" --target '{…}' --owner-said "…"` |
| "Task T3 on Opus" | the same, for one task | `./director team --task T3 --subagents "…" --target '{…}' --owner-said "…"` |
| "No sub-agents", "the coordinator does it itself" | — | `./director team --no-subagents --owner-said "…"` |
| "Change the coordinator's model or effort" | `t3_thread_configure` while that session is idle | `./director session-sync --thread <id>`, then `./director team --coordinator "…" --owner-said "…"` |
| "I want a Codex coordinator instead" | launch a new session on the project folder | `./director session-add --thread <new id> --role executor`, `./director session-retire --thread <old id>`, then `team --coordinator` as above |
| "Let the second coordinator do T4" | make sure that session is registered | `./director team --task T4 --session <id> --owner-said "…"`. From then on T4 goes to that session only: naming another one in `dispatch` is refused, and if it is gone you ask the owner, who lifts the choice with `--clear session` |
| "Another reviewer" | launch it on the project folder | `session-add --thread <id> --role reviewer`, `session-retire` the old one, `team --reviewer "…" --owner-said "…"` |
| "Put it back as it was" | — | `./director team [--task T] --clear subagents,session --owner-said "…"` |
| "You choose" | choose for this plan only, say what and why | the same commands, with their words |
| "Notify me when you need me", "نبّهني" | — | `./director notify --on --owner-said "…"` (on macOS a system notification; another program with `--command '["…"]'`). `./director notify --test` shows them what it looks like |
| "Stop notifying me" | — | `./director notify --off --owner-said "…"` |
| "Remember that …", or any standing preference | — | one line in `notes.md`, in their words |

When a change moves work to another agent family (Claude to Codex, or back), tell the owner which protections stop applying before you record it: settings and hooks in the project bind Claude sessions only, and an instruction line is followed, not enforced. The record helps: `./director team` and `./director report` print `notCovered`, the protections this plan marked `claude-only` in its readiness and the team members they do not bind. It reads names (a session's model, a delegation target), so treat it as a prompt to look, and say what it prints to the owner.

`./director team` shows the current team; `./director report` shows it with the plan. If the owner's choice is not available, tell them what is, and wait.

## Who works is chosen per plan

Who works is chosen per plan. When another plan is submitted (not a new version of a draft the owner has not approved, and not tasks added with `amend`), the record starts with no team at all, and `./director plan` prints a `NOTE:` naming what the previous plan had. Do not assume it: put "same team as last time, or a different one?" in the plan summary you show the owner, and record their answer with `./director team` before the first send. Until you do, the coordinator works without sub-agents. The same when the owner names only one role for the new plan ("use Codex to review"): the other roles of the previous plan do not come back with it, so say which ones are now empty. Under the owner's mandate, active, suspended or in shadow, it is the other way round (v0.15.0): the team on record stays for the next plan, no `NOTE:` is printed, you do not ask again, and a role the owner changes leaves the others as they are. A choice the owner makes after a plan is finished (no task of it open) is kept for the plan that comes next and that plan starts with it; it does not reach back: tasks added to the finished plan with `amend` are sent with the team that plan had. If the owner wants the added tasks done by someone else, record that per task (`./director team --task <id> …`) after the amendment is approved.

## A choice that is not available

A model, agent or effort the owner chose that is not available (`team_unavailable` in the report, or a session you cannot create as chosen): say what T3 does offer and ask what to use instead; record the answer with `team`, then `./director retry --task <id>`.
