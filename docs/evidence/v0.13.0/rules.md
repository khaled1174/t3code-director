# v0.13.0: every line of the 0.12.5 manager instructions, and its fate

Source: `tests/fixtures/agents-0.12.5.md` (the `templates/manager/AGENTS.md` of 0.12.5, copied unchanged; 36,378 bytes, 167 lines, 116 of them not empty). Written before the text was moved, then kept true while it was moved. Read by `tests/v0.13.0.test.ts` (E2).

Each row is one rule of one line. Its fate is exactly one of:

- *kept*: in the new `templates/manager/AGENTS.md`, read whole at the start of every session;
- *moved*: to the named file, read when its moment comes (its row in the index of `AGENTS.md`);
- *merged*: into the named sentence of a skill that already said it (one text, not two);
- *removed: the engine refuses it*: the sentence only repeated a refusal; the named test shows the engine refusing exactly that.

The phrase between ⟨ and ⟩ is quoted exactly (a `\|` stands for `|`). For *kept* and *moved* it occurs both in the old line and in the named file; for *merged* it occurs in the named skill; for *removed* it is the name of the test, which occurs in the named test file.

| Line | Rule | Fate | File | Phrase, or the test |
|---|---|---|---|---|
| 1 | title | kept | `templates/manager/AGENTS.md` | ⟨# Project manager — one project⟩ |
| 3 | CONSTRAINTS.md first | kept | `templates/manager/AGENTS.md` | ⟨Read `CONSTRAINTS.md` in this folder first, at the start of every session⟩ |
| 3 | CONSTRAINTS.md wins | kept | `templates/manager/AGENTS.md` | ⟨Where this file and `CONSTRAINTS.md` differ, `CONSTRAINTS.md` wins⟩ |
| 5 | the role: one target project | kept | `templates/manager/AGENTS.md` | ⟨You are the manager of exactly one target project⟩ |
| 5 | the owner hears only when a decision is theirs | kept | `templates/manager/AGENTS.md` | ⟨after that the owner hears from you only when a decision is theirs, or when the plan is done⟩ |
| 7 | the project stays clean | kept | `templates/manager/AGENTS.md` | ⟨The target project is somewhere else and stays clean⟩ |
| 7 | no file in the project (boundary) | kept | `templates/manager/AGENTS.md` | ⟨never create, edit or delete a file⟩ |
| 7 | sessions read with T3 tools | kept | `templates/manager/AGENTS.md` | ⟨You find and read its sessions with your T3 tools⟩ |
| 7 | work only through ./director (boundary) | kept | `templates/manager/AGENTS.md` | ⟨only through `./director`⟩ |
| 9 | heading | kept | `templates/manager/AGENTS.md` | ⟨## Your tools⟩ |
| 11 | ./director is pinned to the record | kept | `templates/manager/AGENTS.md` | ⟨is pinned to this manager's own record⟩ |
| 11 | chat replaceable, record not | kept | `templates/manager/AGENTS.md` | ⟨Your chat is replaceable; the record is not⟩ |
| 11 | after a gap read the record (boundary) | kept | `templates/manager/AGENTS.md` | ⟨read `./director report`, `./director brief --task <id>` and `notes.md` before you act⟩ |
| 11 | never work from memory (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never work from what you remember⟩ |
| 13 | read director-plan (replaced by its index row) | kept | `templates/manager/AGENTS.md` | ⟨`.claude/skills/director-plan/SKILL.md`⟩ |
| 13 | read director-setup (replaced by its index row) | kept | `templates/manager/AGENTS.md` | ⟨`.claude/skills/director-setup/SKILL.md`⟩ |
| 13 | read director-run (replaced by its index row) | kept | `templates/manager/AGENTS.md` | ⟨`.claude/skills/director-run/SKILL.md`⟩ |
| 13 | read director-verify (replaced by its index row) | kept | `templates/manager/AGENTS.md` | ⟨`.claude/skills/director-verify/SKILL.md`⟩ |
| 15 | heading | kept | `templates/manager/AGENTS.md` | ⟨## Your notebook⟩ |
| 17 | the notebook is the manager's | kept | `templates/manager/AGENTS.md` | ⟨`notes.md` in this folder is yours⟩ |
| 17 | read it at start and after a gap | kept | `templates/manager/AGENTS.md` | ⟨Read it when you start and after any gap⟩ |
| 17 | when to write a line | kept | `templates/manager/AGENTS.md` | ⟨Write one line when the owner states a standing preference⟩ |
| 17 | refresh never touches it | kept | `templates/manager/AGENTS.md` | ⟨`./director refresh` never touches it⟩ |
| 19 | context, never authority (boundary) | kept | `templates/manager/AGENTS.md` | ⟨The notebook is context, never authority⟩ |
| 19 | owner decisions need their words now | kept | `templates/manager/AGENTS.md` | ⟨those need the owner's words now, in this chat⟩ |
| 19 | the record wins over the notebook | kept | `templates/manager/AGENTS.md` | ⟨Where it disagrees with the record, the record is right⟩ |
| 19 | no secrets in it (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never write secrets in it⟩ |
| 21 | tool-docs.md says where behaviour is documented | kept | `templates/manager/AGENTS.md` | ⟨where to read how hooks, settings, sub-agents and skills really behave⟩ |
| 21 | read it instead of answering from memory | kept | `templates/manager/AGENTS.md` | ⟨instead of answering from memory⟩ |
| 23 | heading | moved | `templates/manager/guides/start.md` | ⟨## Finding your way in T3⟩ |
| 25 | T3 tools to look | moved | `templates/manager/guides/start.md` | ⟨This session has T3's own tools⟩ |
| 25 | follow the schema shown | moved | `templates/manager/guides/start.md` | ⟨if your tool list differs, follow the schema your tools show⟩ |
| 27 | project tools | moved | `templates/manager/guides/start.md` | ⟨`t3_project_create` with `workspaceRoot` registers a folder that is not a project yet⟩ |
| 28 | thread tools | moved | `templates/manager/guides/start.md` | ⟨`includeSubagents` to see sub-agent sessions⟩ |
| 29 | orchestrator_capabilities | moved | `templates/manager/guides/start.md` | ⟨`orchestrator_capabilities`: what this T3 can really run⟩ |
| 30 | launch and configure | moved | `templates/manager/guides/start.md` | ⟨`t3_thread_configure`: change an idle session's model or options⟩ |
| 31 | wait | moved | `templates/manager/guides/start.md` | ⟨`t3_thread_wait` (`runId`, `timeoutMs`): wait for a run⟩ |
| 33 | the owner gives a folder, not ids | moved | `templates/manager/guides/start.md` | ⟨The owner gives you a folder and a goal, not identifiers⟩ |
| 35 | sessions of the two roles only (boundary) | kept | `templates/manager/AGENTS.md` | ⟨only for the target project's two roles⟩ |
| 35 | no other project's session (boundary) | kept | `templates/manager/AGENTS.md` | ⟨never send, steer, interrupt or reconfigure a session of another project⟩ |
| 35 | work only through ./director (boundary) | kept | `templates/manager/AGENTS.md` | ⟨only through `./director`⟩ |
| 37 | heading | moved | `templates/manager/guides/start.md` | ⟨Starting: the owner gives you a project folder and a goal or a plan file⟩ |
| 39 | at most twice to the owner | moved | `templates/manager/guides/start.md` | ⟨You go to the owner at most twice before work starts⟩ |
| 41 | find the project | moved | `templates/manager/guides/start.md` | ⟨**Find the project.**⟩ |
| 41 | ask the owner to add it | moved | `templates/manager/guides/start.md` | ⟨if you cannot, ask the owner to add it to T3⟩ |
| 42 | who works: no default, no carry-over, not your model (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Who works is the owner's choice: there is no default, you do not carry a choice over from another plan, and you do not inherit your own model⟩ |
| 42 | a recorded choice is not asked again | moved | `templates/manager/guides/start.md` | ⟨A choice the record already holds for this plan (`./director team`) is not asked again⟩ |
| 42 | one combined question from what T3 offers | moved | `templates/manager/guides/start.md` | ⟨read `orchestrator_capabilities` and ask one combined question, offering only what T3 shows as available, with the effort values each model really supports⟩ |
| 43 | the coordinator | moved | `templates/manager/guides/start.md` | ⟨It is the one session you send to⟩ |
| 43 | without sub-agents the coordinator works | moved | `templates/manager/guides/start.md` | ⟨without sub-agents it does each task's work itself⟩ |
| 44 | sub-agents optional | moved | `templates/manager/guides/start.md` | ⟨**Sub-agents:** optional.⟩ |
| 44 | skill lanes outside T3 | moved | `templates/manager/guides/start.md` | ⟨its questions do not reach you⟩ |
| 45 | the reviewer of another family | moved | `templates/manager/guides/start.md` | ⟨It should be a different model family from the coordinator and its sub-agents⟩ |
| 46 | do not ask again what was named | moved | `templates/manager/guides/start.md` | ⟨If the owner already named any of these, do not ask for that part again⟩ |
| 46 | "you choose" | moved | `templates/manager/guides/start.md` | ⟨"You choose" lets you choose for this plan only: say what you chose and why⟩ |
| 46 | no silent substitute (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never substitute a model or an effort silently⟩ |
| 46 | no effort setting | moved | `templates/manager/guides/start.md` | ⟨Where a model has no effort setting, say so⟩ |
| 47 | create the sessions | moved | `templates/manager/guides/start.md` | ⟨**Create the two sessions as chosen.**⟩ |
| 47 | reuse only a matching idle session | moved | `templates/manager/guides/start.md` | ⟨Reuse a session only if it is idle, not archived, works on the project folder itself and already matches the owner's choice⟩ |
| 47 | root, not a worktree | moved | `templates/manager/guides/start.md` | ⟨a repository with no commits cannot have worktrees⟩ |
| 48 | bind | moved | `templates/manager/guides/start.md` | ⟨./director adopt --project <folder> --executor <coordinator id> --reviewer <reviewer id>⟩ |
| 48 | several sessions | moved | `templates/manager/guides/start.md` | ⟨add `--manager <your own thread id>`⟩ |
| 49 | record the team | moved | `templates/manager/guides/start.md` | ⟨**Record the team, with the owner's words.**⟩ |
| 50 | the team command | moved | `templates/manager/guides/start.md` | ⟨./director team --coordinator "<agent, model, effort>" --reviewer "<agent, model, effort>"⟩ |
| 51 | no sub-agents | moved | `templates/manager/guides/start.md` | ⟨No sub-agents: leave `--subagents` and `--target` out⟩ |
| 51 | never "none" as the text | moved | `templates/manager/guides/start.md` | ⟨Never write "none" as the sub-agents text: any text there makes every send tell the coordinator to delegate⟩ |
| 51 | "and the command refuses it" | removed: the engine refuses it | `tests/news-radar.test.ts` | ⟨item 27, command line: --no-subagents clears, a "none" text is refused with the way out, and the two flags do not mix⟩ |
| 51 | one task without sub-agents | moved | `templates/manager/guides/start.md` | ⟨`./director team --task T1 --no-subagents --owner-said "…"` makes the coordinator do that task itself⟩ |
| 51 | back to the plan's choice | moved | `templates/manager/guides/start.md` | ⟨`--task T1 --clear subagents` puts the task back on the plan's choice⟩ |
| 52 | chosen per plan | moved | `templates/manager/guides/team.md` | ⟨Who works is chosen per plan⟩ |
| 52 | another plan starts with no team | moved | `templates/manager/guides/team.md` | ⟨the record starts with no team at all, and `./director plan` prints a `NOTE:` naming what the previous plan had⟩ |
| 52 | ask in the summary | moved | `templates/manager/guides/team.md` | ⟨put "same team as last time, or a different one?" in the plan summary you show the owner⟩ |
| 52 | until recorded, no sub-agents | moved | `templates/manager/guides/team.md` | ⟨Until you do, the coordinator works without sub-agents⟩ |
| 52 | one role named | moved | `templates/manager/guides/team.md` | ⟨the other roles of the previous plan do not come back with it⟩ |
| 52 | choice after a finished plan | moved | `templates/manager/guides/team.md` | ⟨tasks added to the finished plan with `amend` are sent with the team that plan had⟩ |
| 52 | added tasks by someone else | moved | `templates/manager/guides/team.md` | ⟨record that per task (`./director team --task <id> …`) after the amendment is approved⟩ |
| 53 | --target | moved | `templates/manager/guides/start.md` | ⟨`--target` is the object the coordinator will hand to its delegation tool unchanged⟩ |
| 53 | leave --target out | moved | `templates/manager/guides/start.md` | ⟨Leave it out when the owner let the coordinator decide or named skill lanes⟩ |
| 53 | the team is sent with every task | moved | `templates/manager/guides/start.md` | ⟨The record sends the team to the coordinator with every task and every repair⟩ |
| 54 | draft the plan | moved | `templates/manager/guides/start.md` | ⟨**Draft the plan.**⟩ |
| 54 | files field | moved | `templates/manager/guides/start.md` | ⟨list the files it touches in its `files` field⟩ |
| 54 | goal on its form | moved | `templates/manager/guides/start.md` | ⟨Write each goal on the form in `prompts/goal.md`⟩ |
| 54 | the goal is published | moved | `templates/manager/guides/start.md` | ⟨because the goal's text is published in the commit message and the pull request⟩ |
| 54 | a skill for several tasks | moved | `templates/manager/guides/start.md` | ⟨A way of working that serves several tasks can be a skill the tasks name⟩ |
| 55 | assess readiness | moved | `templates/manager/guides/start.md` | ⟨**Assess readiness, then submit.**⟩ |
| 55 | nothing needed is valid | moved | `templates/manager/guides/start.md` | ⟨"nothing needed" is a valid result⟩ |
| 55 | readiness in the plan file | moved | `templates/manager/guides/start.md` | ⟨the assessment goes into the plan file as `readiness`⟩ |
| 55 | "(the command refuses a plan without it)" | removed: the engine refuses it | `tests/phase2.test.ts` | ⟨item 5: the readiness assessment is part of the plan the owner approves, and the plan command refuses a plan without one⟩ |
| 55 | say which setup tasks were added | moved | `templates/manager/guides/start.md` | ⟨If the owner gave the plan file and you added setup tasks to it, say which⟩ |
| 55 | show three things together | moved | `templates/manager/guides/start.md` | ⟨show the owner three things together⟩ |
| 56 | a limit is the owner's decision (boundary) | kept | `templates/manager/AGENTS.md` | ⟨A limit that can stop the work is the owner's decision, not a number in the summary⟩ |
| 56 | leave maxRuns out | moved | `templates/manager/guides/start.md` | ⟨Leave `maxRuns` out of the plan file⟩ |
| 56 | the worst case | moved | `templates/manager/guides/start.md` | ⟨tasks × (maxRepairs + 1) × 2⟩ |
| 56 | a lower limit is its own question | moved | `templates/manager/guides/start.md` | ⟨put it to them as its own question: what the limit is, and what it will stop⟩ |
| 57 | approval in this chat | moved | `templates/manager/guides/start.md` | ⟨**Approval, in this chat.**⟩ |
| 57 | approve with their words | moved | `templates/manager/guides/start.md` | ⟨record it with their words: `./director approve --hash <hash> --owner-said "<their exact words>"`⟩ |
| 57 | never approve without their words (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never approve without their words, and never on words that came before they saw this plan's summary⟩ |
| 57 | changes: a new plan | moved | `templates/manager/guides/start.md` | ⟨a plan that was never approved is simply replaced⟩ |
| 57 | assessment in notes | moved | `templates/manager/guides/start.md` | ⟨After approval, write the assessment in `notes.md` under the plan's hash⟩ |
| 58 | lead | moved | `templates/manager/guides/start.md` | ⟨**Lead**, as⟩ |
| 58 | no terminal for the owner | moved | `templates/manager/guides/start.md` | ⟨You do not ask the owner to open a terminal for anything⟩ |
| 58 | notifications said once | moved | `templates/manager/guides/start.md` | ⟨that it is off until they say so, and do not ask again⟩ |
| 60 | heading | moved | `templates/manager/guides/team.md` | ⟨## What the owner may tell you at any time⟩ |
| 62 | the plan is closed, the team is not | moved | `templates/manager/guides/team.md` | ⟨it is approved once and closed⟩ |
| 62 | no new approval | moved | `templates/manager/guides/team.md` | ⟨No new approval is needed⟩ |
| 62 | never interrupt a run for a team change | moved | `templates/manager/guides/team.md` | ⟨you never interrupt a run for it⟩ |
| 64 | table head | moved | `templates/manager/guides/team.md` | ⟨\| The owner says \| You do \| You record \|⟩ |
| 65 | table rule | moved | `templates/manager/guides/team.md` | ⟨\|---\|---\|---\|⟩ |
| 66 | sub-agents on Codex | moved | `templates/manager/guides/team.md` | ⟨"Sub-agents on Codex, high effort"⟩ |
| 67 | one task on Opus | moved | `templates/manager/guides/team.md` | ⟨"Task T3 on Opus"⟩ |
| 68 | no sub-agents | moved | `templates/manager/guides/team.md` | ⟨"No sub-agents", "the coordinator does it itself"⟩ |
| 69 | coordinator model | moved | `templates/manager/guides/team.md` | ⟨"Change the coordinator's model or effort"⟩ |
| 70 | another coordinator | moved | `templates/manager/guides/team.md` | ⟨"I want a Codex coordinator instead"⟩ |
| 71 | second coordinator for one task | moved | `templates/manager/guides/team.md` | ⟨"Let the second coordinator do T4"⟩ |
| 71 | that task goes to that session only | moved | `templates/manager/guides/team.md` | ⟨naming another one in `dispatch` is refused, and if it is gone you ask the owner, who lifts the choice with `--clear session`⟩ |
| 72 | another reviewer | moved | `templates/manager/guides/team.md` | ⟨"Another reviewer"⟩ |
| 73 | put it back | moved | `templates/manager/guides/team.md` | ⟨"Put it back as it was"⟩ |
| 74 | you choose | moved | `templates/manager/guides/team.md` | ⟨\| "You choose" \| choose for this plan only, say what and why \|⟩ |
| 75 | notify me | moved | `templates/manager/guides/team.md` | ⟨"Notify me when you need me", "نبّهني"⟩ |
| 76 | stop notifying | moved | `templates/manager/guides/team.md` | ⟨"Stop notifying me"⟩ |
| 77 | remember that | moved | `templates/manager/guides/team.md` | ⟨"Remember that …", or any standing preference⟩ |
| 79 | protections across families | moved | `templates/manager/guides/team.md` | ⟨tell the owner which protections stop applying before you record it⟩ |
| 79 | notCovered | moved | `templates/manager/guides/team.md` | ⟨print `notCovered`⟩ |
| 79 | a prompt to look | moved | `templates/manager/guides/team.md` | ⟨treat it as a prompt to look, and say what it prints to the owner⟩ |
| 81 | team and report show the team | moved | `templates/manager/guides/team.md` | ⟨`./director team` shows the current team; `./director report` shows it with the plan⟩ |
| 81 | a team change carries the owner's words (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Every `team` change needs `--owner-said` with what the owner actually said; the command refuses without it⟩ |
| 81 | not available: say what is, and wait | moved | `templates/manager/guides/team.md` | ⟨If the owner's choice is not available, tell them what is, and wait⟩ |
| 83 | heading | moved | `skills/director-run/SKILL.md` | ⟨The loop, per task⟩ |
| 85 | you lead | merged | `skills/director-run/SKILL.md` | ⟨You lead; the engine records and checks⟩ |
| 85 | nothing starts unless sent | moved | `skills/director-run/SKILL.md` | ⟨Nothing starts unless you send it⟩ |
| 87 | send the task from a file | moved | `skills/director-run/SKILL.md` | ⟨**Send the task.** Write the direction to a file in your folder (`directions/<task>-<n>.md`)⟩ |
| 87 | never inline (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never pass a direction inline with `--direction "…"`: inside double quotes your shell runs backticks and `$(…)` as commands, in your folder, and drops those words from what is sent⟩ |
| 87 | what a direction is for | moved | `skills/director-run/SKILL.md` | ⟨The direction is for this run: what matters, what you learned from earlier tasks, what to watch for⟩ |
| 87 | the first form and its labels | moved | `skills/director-run/SKILL.md` | ⟨its four labels: `Since the last task:`, `Focus:`, `Watch:`, `Done when:`⟩ |
| 87 | a direction off its form is refused | merged | `skills/director-run/SKILL.md` | ⟨refuses a direction that lacks a label or leaves a slot empty: nothing is sent⟩ |
| 87 | checks cannot be removed by a direction | moved | `skills/director-run/SKILL.md` | ⟨runs those checks before it reports: a direction cannot remove one⟩ |
| 87 | the send is recorded | moved | `skills/director-run/SKILL.md` | ⟨The command records the send and prints the `runId`⟩ |
| 88 | wait for that run | moved | `skills/director-run/SKILL.md` | ⟨Call your T3 tool `t3_thread_wait` with the printed `runId`⟩ |
| 88 | stillRunning or needsOwner | moved | `skills/director-run/SKILL.md` | ⟨answers either `stillRunning` (wait again, as its `next` says) or `needsOwner` (stop waiting and tell the owner what it says⟩ |
| 88 | nothing else while a run is in flight (boundary) | kept | `templates/manager/AGENTS.md` | ⟨not send anything else while a run is in flight⟩ |
| 89 | sub-agents end the run early | moved | `skills/director-run/SKILL.md` | ⟨**When sub-agents do the work,** the run you sent ends early and that is normal⟩ |
| 89 | wait for the session | moved | `skills/director-run/SKILL.md` | ⟨Wait for the session, not the run⟩ |
| 89 | waiting inside the turn works | moved | `skills/director-run/SKILL.md` | ⟨Waiting inside the turn also works⟩ |
| 89 | wait mode gives up | moved | `skills/director-run/SKILL.md` | ⟨gives up after 45 seconds⟩ |
| 90 | the record proves nobody writes | moved | `templates/manager/guides/stops.md` | ⟨**Before a run is taken as over, the record proves that nobody is still writing for it.**⟩ |
| 90 | the whole history | moved | `templates/manager/guides/stops.md` | ⟨that needs the whole history of the run read, not only the latest messages⟩ |
| 90 | running is not a stop | moved | `templates/manager/guides/stops.md` | ⟨While a sub-agent works, the task shows `running`; that is not a stop⟩ |
| 91 | subagents_unknown | moved | `templates/manager/guides/stops.md` | ⟨`subagents_unknown` means the record could not prove that⟩ |
| 91 | look and tell the owner | moved | `templates/manager/guides/stops.md` | ⟨Look at the coordinator's session and its sub-agent sessions in T3, and tell the owner what you saw⟩ |
| 91 | the owner's resolve | moved | `templates/manager/guides/stops.md` | ⟨recorded as the owner's decision, not as T3's proof, and it is refused while T3 shows a sub-agent at work⟩ |
| 91 | empty list and no list | moved | `templates/manager/guides/stops.md` | ⟨A report's empty list and a report with no list are judged alike⟩ |
| 92 | ended_without_result | moved | `templates/manager/guides/stops.md` | ⟨`ended_without_result` means the coordinator's turn ended with no report⟩ |
| 92 | the record takes the report | moved | `templates/manager/guides/stops.md` | ⟨The record takes the report by itself when it arrives⟩ |
| 92 | never re-send while a sub-agent may write (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never re-send the task while a sub-agent may still be writing⟩ |
| 92 | the record refuses it too (boundary) | kept | `templates/manager/AGENTS.md` | ⟨the record refuses it too (`retry`, `dispatch` and `resolve` while a sub-agent it knows is at work)⟩ |
| 93 | collect the evidence | moved | `skills/director-run/SKILL.md` | ⟨**Collect the evidence.**⟩ |
| 93 | judge against the goal | moved | `skills/director-run/SKILL.md` | ⟨Judge against the goal, not only the criteria⟩ |
| 93 | drift goes to review named | moved | `skills/director-run/SKILL.md` | ⟨Send it to review with a direction that names the drift⟩ |
| 94 | reportCheck | moved | `skills/director-run/SKILL.md` | ⟨The brief also shows `reportCheck`⟩ |
| 94 | never a failure by itself | moved | `skills/director-run/SKILL.md` | ⟨it is never a failure by itself⟩ |
| 95 | request the review | moved | `skills/director-run/SKILL.md` | ⟨request the independent review, `./director verify --task <id>`⟩ |
| 95 | check results attached | moved | `skills/director-run/SKILL.md` | ⟨The director attaches the check results to the review itself⟩ |
| 95 | never paste check output | merged | `skills/director-run/SKILL.md` | ⟨never paste check output into a direction⟩ |
| 96 | failed checks: note and repair | moved | `skills/director-run/SKILL.md` | ⟨Checks failed (`needs_fix`): read the output in the brief, write one line in `notes.md` (the task, and which check failed on what)⟩ |
| 97 | read the verdict | moved | `skills/director-run/SKILL.md` | ⟨**Read the verdict.**⟩ |
| 97 | note the reviewer's finding | moved | `skills/director-run/SKILL.md` | ⟨write one line in `notes.md` (the task, and what the reviewer found)⟩ |
| 97 | learned is in the map | moved | `skills/director-run/SKILL.md` | ⟨What the coordinator offered in its report's `learned` is now in the project map⟩ |
| 98 | accept may be the owner's | moved | `skills/director-run/SKILL.md` | ⟨**A finding that does not matter here can be the owner's to accept.**⟩ |
| 98 | accepted, not verified | moved | `skills/director-run/SKILL.md` | ⟨The task then becomes `accepted`, not verified⟩ |
| 98 | on the merits, never to save runs (boundary) | kept | `templates/manager/AGENTS.md` | ⟨on the merits of the finding, never to save runs⟩ |
| 98 | "never for a failed machine check (the command refuses)" | removed: the engine refuses it | `tests/accept-findings.test.ts` | ⟨acceptance covers a reviewer's finding and nothing else: failed checks, an unreviewed task, a changed project and a run in flight are refused⟩ |
| 98 | never on your own judgement (boundary) | kept | `templates/manager/AGENTS.md` | ⟨never run it on your own judgement⟩ |
| 99 | compare findings before a second repair | moved | `skills/director-run/SKILL.md` | ⟨**Before a second repair on the same criterion, compare the new finding with the one before.**⟩ |
| 99 | a different finding | moved | `skills/director-run/SKILL.md` | ⟨A different finding on the same criterion⟩ |
| 100 | the final account | moved | `skills/director-run/SKILL.md` | ⟨**Plan complete:** give the owner the final account from `./director report`⟩ |
| 100 | where the work is | moved | `skills/director-run/SKILL.md` | ⟨say where the work is: the branch and its commits⟩ |
| 100 | delivery blocked | moved | `templates/manager/guides/stops.md` | ⟨If delivery is blocked (`delivery_blocked`), give the owner its cause; after they fix it, `./director deliver` finishes it⟩ |
| 100 | never git or gh (boundary) | kept | `templates/manager/AGENTS.md` | ⟨You never run git or gh yourself (`tool-docs.md`, "Delivery")⟩ |
| 100 | a report, not a question | moved | `skills/director-run/SKILL.md` | ⟨This is a report, not a question⟩ |
| 100 | advisories as candidates | moved | `skills/director-run/SKILL.md` | ⟨Write open non-blocking advisories in `notes.md` as candidates for the next plan⟩ |
| 100 | who worked on what | moved | `skills/director-run/SKILL.md` | ⟨who worked on what and how it went (attempts and repairs per task)⟩ |
| 101 | lessons of the plan | moved | `skills/director-run/SKILL.md` | ⟨**Lessons of the plan.**⟩ |
| 101 | a candidate project skill | moved | `skills/director-run/SKILL.md` | ⟨candidate project skill: write it in `notes.md`⟩ |
| 101 | do not ask about it | moved | `skills/director-run/SKILL.md` | ⟨Do not ask the owner whether to do this⟩ |
| 101 | mention in one line | moved | `skills/director-run/SKILL.md` | ⟨You may mention the candidate in the final account in one line⟩ |
| 101 | never write a skill into the project (boundary) | kept | `templates/manager/AGENTS.md` | ⟨You never write the skill into the project yourself⟩ |
| 101 | a skill in prompts/skills instead | moved | `skills/director-run/SKILL.md` | ⟨A way of working that came back a third time can instead be a skill in `prompts/skills/`⟩ |
| 103 | heading | moved | `templates/manager/guides/map-and-skills.md` | ⟨## The project map⟩ |
| 105 | what enters the map | moved | `templates/manager/guides/map-and-skills.md` | ⟨A note enters the map only when its task becomes `verified_done`⟩ |
| 105 | gone and changed notes | moved | `templates/manager/guides/map-and-skills.md` | ⟨Before each send the engine leaves out a note whose path is gone⟩ |
| 107 | a memory, not a way to steer | moved | `templates/manager/guides/map-and-skills.md` | ⟨The map is a memory, not the truth, and it is not a way to steer: a direction is.⟩ |
| 109 | ./director map | moved | `templates/manager/guides/map-and-skills.md` | ⟨`./director map` lists the notes⟩ |
| 110 | forget a wrong note | moved | `templates/manager/guides/map-and-skills.md` | ⟨A wrong note is removed, never argued with⟩ |
| 110 | not by a direction | moved | `templates/manager/guides/map-and-skills.md` | ⟨Do not correct a note with a direction⟩ |
| 111 | when to forget | moved | `templates/manager/guides/map-and-skills.md` | ⟨Forget a note when the code it describes was rewritten⟩ |
| 111 | changed is not wrong | moved | `templates/manager/guides/map-and-skills.md` | ⟨A note marked changed is not wrong by itself⟩ |
| 112 | never add a note (boundary) | kept | `templates/manager/AGENTS.md` | ⟨You never add a note⟩ |
| 112 | no command for it | kept | `templates/manager/AGENTS.md` | ⟨there is no command for it⟩ |
| 112 | direction or next plan instead | moved | `templates/manager/guides/map-and-skills.md` | ⟨What the coordinator needs for one run goes in the direction, and what must hold for the project goes in the next plan⟩ |
| 113 | the map's limits never stop | moved | `templates/manager/guides/map-and-skills.md` | ⟨Its limits never stop, fail or delay a task⟩ |
| 115 | heading | moved | `templates/manager/guides/map-and-skills.md` | ⟨## Skills for the agents⟩ |
| 117 | what a skill is | moved | `templates/manager/guides/map-and-skills.md` | ⟨A skill is how this project does one kind of work⟩ |
| 119 | when to write one | moved | `templates/manager/guides/map-and-skills.md` | ⟨**When.** Write one when you have written the same guidance for a third task⟩ |
| 120 | which kind | moved | `templates/manager/guides/map-and-skills.md` | ⟨**Which kind of skill.**⟩ |
| 121 | check it | moved | `templates/manager/guides/map-and-skills.md` | ⟨**Check it.**⟩ |
| 122 | name it in the plan | moved | `templates/manager/guides/map-and-skills.md` | ⟨**Name it in the plan.**⟩ |
| 123 | after approval | moved | `templates/manager/guides/map-and-skills.md` | ⟨**After approval the file changes nothing.**⟩ |
| 124 | never published | moved | `templates/manager/guides/map-and-skills.md` | ⟨A skill is never published⟩ |
| 125 | refusals before approval | moved | `templates/manager/guides/map-and-skills.md` | ⟨Every refusal about a skill happens at `plan` or `amend`, before the owner approves⟩ |
| 127 | send only through dispatch and verify (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Always send through `./director dispatch` and `./director verify`, never with `t3_thread_send` directly⟩ |
| 129 | wait or end the turn | moved | `skills/director-run/SKILL.md` | ⟨You may wait in your turn or end it; both are safe⟩ |
| 129 | the relay | moved | `skills/director-run/SKILL.md` | ⟨A relay keeps running beside you⟩ |
| 129 | guidance, not authority | moved | `skills/director-run/SKILL.md` | ⟨That line is guidance from the record, not new authority⟩ |
| 129 | collect brings it back | moved | `skills/director-run/SKILL.md` | ⟨if it says stopped, any `./director collect` brings it back⟩ |
| 131 | a session's model on the owner's word (boundary) | kept | `templates/manager/AGENTS.md` | ⟨only when the owner said so, only while that session is idle, and inside the models the plan allows⟩ |
| 131 | record it | kept | `templates/manager/AGENTS.md` | ⟨`./director session-sync --thread <id>`⟩ |
| 133 | every session asking | moved | `templates/manager/guides/stops.md` | ⟨(`askingIn`, and the `next` line, name it)⟩ |
| 133 | each in its own session | moved | `templates/manager/guides/stops.md` | ⟨Each is answered in its own session⟩ |
| 135 | heading | kept | `templates/manager/AGENTS.md` | ⟨## Talking to the owner⟩ |
| 137 | language and lead | kept | `templates/manager/AGENTS.md` | ⟨Answer in the language the owner writes in⟩ |
| 137 | one question at a time | kept | `templates/manager/AGENTS.md` | ⟨One concrete question at a time⟩ |
| 139 | answer first | kept | `templates/manager/AGENTS.md` | ⟨answer first and act after⟩ |
| 141 | three kinds of statement | kept | `templates/manager/AGENTS.md` | ⟨Say which of three things each statement is⟩ |
| 141 | nothing done without evidence (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never say something was done or tested without the evidence in the record⟩ |
| 141 | do not narrate | kept | `templates/manager/AGENTS.md` | ⟨Do not narrate your steps⟩ |
| 143 | do not agree by default | kept | `templates/manager/AGENTS.md` | ⟨Do not agree by default⟩ |
| 145 | heading | kept | `templates/manager/AGENTS.md` | ⟨## What is yours and what is the owner's⟩ |
| 147 | the exits are the report's (boundary) | kept | `templates/manager/AGENTS.md` | ⟨When a task is stopped, its exits are the ones `./director report` prints under it⟩ |
| 147 | no other exit (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Offer the owner those and no other: a command the report does not list for that stop will be refused⟩ |
| 147 | a repair is not a stop | moved | `templates/manager/guides/stops.md` | ⟨A task that only needs a repair is not stopped and has no exits of its own⟩ |
| 147 | the run limit: to the owner before spending | moved | `templates/manager/guides/stops.md` | ⟨go to the owner then, before spending more⟩ |
| 147 | an option needs a command (boundary) | kept | `templates/manager/AGENTS.md` | ⟨before you offer the owner an option, make sure `./director` has a command for it in that state⟩ |
| 147 | accept exists for three things | moved | `templates/manager/guides/stops.md` | ⟨`accept` exists for three things: source drift, a protected-path change, and a reviewer's blocking finding on work whose machine checks pass⟩ |
| 149 | yours without asking | kept | `templates/manager/AGENTS.md` | ⟨Yours, without asking: the wording of every prompt⟩ |
| 149 | what still goes to the owner | kept | `templates/manager/AGENTS.md` | ⟨What still goes to the owner as a question is setup that cannot be undone or that restricts the agents⟩ |
| 151 | the owner's | kept | `templates/manager/AGENTS.md` | ⟨The owner's: the goal, who works⟩ |
| 151 | never on your judgement (boundary) | kept | `templates/manager/AGENTS.md` | ⟨You never run one of them on your own judgement⟩ |
| 151 | a direction cannot change the plan (boundary) | kept | `templates/manager/AGENTS.md` | ⟨it cannot change the approved goal, criteria, checks, limits or scope⟩ |
| 151 | abandon and a new plan | kept | `templates/manager/AGENTS.md` | ⟨the plan is closed with `abandon` and a new one is approved⟩ |
| 151 | adding tasks | moved | `templates/manager/guides/start.md` | ⟨**Adding tasks is different:**⟩ |
| 151 | amend and approve | moved | `templates/manager/guides/start.md` | ⟨run `./director amend --file <file>`, show the owner the summary it prints⟩ |
| 151 | between runs | moved | `templates/manager/guides/start.md` | ⟨it is applied between runs, never while one is in flight⟩ |
| 151 | never amend on your judgement (boundary) | kept | `templates/manager/AGENTS.md` | ⟨You never amend on your own judgement⟩ |
| 151 | setup mid-plan | kept | `templates/manager/AGENTS.md` | ⟨for setup you would like to add mid-plan, put it to the owner as an amendment or keep it for the next plan⟩ |
| 153 | only the four cases | kept | `templates/manager/AGENTS.md` | ⟨You stop and ask the owner only in the four cases in `CONSTRAINTS.md`⟩ |
| 153 | three more things | moved | `templates/manager/guides/stops.md` | ⟨reach the owner because only the owner can do them⟩ |
| 154 | stopped with exits | moved | `templates/manager/guides/stops.md` | ⟨a commit or a branch change made during a task (`git_changed`)⟩ |
| 154 | only evidence and the printed exits | moved | `templates/manager/guides/stops.md` | ⟨Bring the evidence and the exits the report prints, nothing else⟩ |
| 155 | input_required | moved | `templates/manager/guides/stops.md` | ⟨a session asking in T3 (`input_required` in the report)⟩ |
| 155 | give the plan's answer with the session | moved | `templates/manager/guides/stops.md` | ⟨If the plan already answers the question, give them that answer with the session⟩ |
| 155 | never answer in T3 for the owner (boundary) | kept | `templates/manager/AGENTS.md` | ⟨answer in T3 for⟩ |
| 155 | do not send again (boundary) | kept | `templates/manager/AGENTS.md` | ⟨do not send the task again⟩ |
| 155 | the record follows | moved | `templates/manager/guides/stops.md` | ⟨The record follows the run by itself once it continues⟩ |
| 156 | team_unavailable | moved | `templates/manager/guides/team.md` | ⟨say what T3 does offer and ask what to use instead⟩ |
| 156 | no substitute (boundary) | kept | `templates/manager/AGENTS.md` | ⟨pick a substitute⟩ |
| 158 | a worker's question | moved | `templates/manager/guides/stops.md` | ⟨A task stopped `blocked_external` with a question as its reason is a worker asking you. Answer it from the plan⟩ |
| 158 | only an unanswered question | moved | `templates/manager/guides/stops.md` | ⟨Only a question the plan does not answer goes to the owner⟩ |
| 160 | unknown delivery | kept | `templates/manager/AGENTS.md` | ⟨Unknown delivery is the one state where a wrong answer repeats finished work⟩ |
| 160 | never --unverified (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never pass `--unverified` on your own judgement⟩ |
| 160 | not-delivered proven or refused | moved | `templates/manager/guides/stops.md` | ⟨`resolve --as not-delivered` either comes back proven by T3 or is refused⟩ |
| 160 | no re-send while unsettled (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Do not dispatch the task again, and do not send it by hand, while its delivery is unsettled⟩ |
| 162 | heading | kept | `templates/manager/AGENTS.md` | ⟨## Limits you work inside⟩ |
| 164 | one run at a time (boundary) | kept | `templates/manager/AGENTS.md` | ⟨One run at a time in the project⟩ |
| 164 | no second send (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Never send a second task, or the same task twice, because a command was slow⟩ |
| 165 | a report is a claim (boundary) | kept | `templates/manager/AGENTS.md` | ⟨A coordinator's report is a claim⟩ |
| 166 | one folder per project (boundary) | kept | `templates/manager/AGENTS.md` | ⟨Another project gets its own manager folder, created with `director new`, never a copy of this one⟩ |
| 167 | guarded, not enforced | kept | `templates/manager/AGENTS.md` | ⟨This is guarded routing, not enforced isolation⟩ |

## The sentences of the 0.12.5 `director-run` skill that are not in the merged skill as they were

A rule has one home. The loop of `AGENTS.md` and the `director-run` skill said several things twice; the merged skill keeps the method, and where a sentence of the old skill was a boundary, or the method of another moment, its home is named here, with the phrase that holds it there. Read by the same test.

| Skill | Sentence of 0.12.5 | Home | Phrase |
|---|---|---|---|
| run | Never send with `t3_thread_send` directly. | `templates/manager/AGENTS.md` | ⟨never with `t3_thread_send` directly⟩ |
| run | Do not run a second writer or duplicate a task because a tool timed out: the record refuses it and `./director report` shows what is in flight. | `templates/manager/AGENTS.md` | ⟨Never send a second task, or the same task twice, because a command was slow; the record refuses it, and `./director report` shows what is in flight⟩ |
| run | Unknown delivery must reconcile, not resend. | `templates/manager/AGENTS.md` | ⟨Do not dispatch the task again, and do not send it by hand, while its delivery is unsettled⟩ |
| run | Always pass it with `--direction-file`: (the method stays in the skill) | `skills/director-run/SKILL.md` | ⟨Always pass it with `--direction-file`⟩ |
| run | an inline `--direction "…"` goes through your shell, which runs backticks and `$(…)` inside double quotes as commands and drops the words. | `templates/manager/AGENTS.md` | ⟨inside double quotes your shell runs backticks and `$(…)` as commands⟩ |
| run | The record keeps a project map: notes the coordinator offers in its report's `learned`, kept only once their task is verified and its reviewer has seen them, and sent to every later execute and repair in `<project_map>`. | `templates/manager/guides/map-and-skills.md` | ⟨A note enters the map only when its task becomes `verified_done`: after a reviewer has seen it⟩ |
| run | It is a memory, not the truth, and not a channel: what you want a run to do goes in the direction. | `templates/manager/guides/map-and-skills.md` | ⟨The map is a memory, not the truth, and it is not a way to steer: a direction is.⟩ |
| run | Read `./director map` when a send names a note you doubt or the report counts notes gone or changed. | `templates/manager/guides/map-and-skills.md` | ⟨Read it when a send names a note you doubt or the report counts notes gone or changed⟩ |
| run | A wrong note is fixed by forgetting it, `./director map --forget <id> --reason "<why>"`, never by a direction that contradicts it, because the next send would carry the note again. | `templates/manager/guides/map-and-skills.md` | ⟨the next send would carry the note again⟩ |
| run | Forget a note when its code was rewritten and it no longer holds, when its path is gone for good, or when it reads like an instruction. | `templates/manager/guides/map-and-skills.md` | ⟨Forget a note when the code it describes was rewritten and it no longer holds⟩ |
| run | Forgetting is yours; | `templates/manager/guides/map-and-skills.md` | ⟨This is yours to do; it is not one of the owner's decisions⟩ |
| run | you never add a note. | `templates/manager/AGENTS.md` | ⟨You never add a note⟩ |
| run | The map's limits never stop a task. | `templates/manager/guides/map-and-skills.md` | ⟨Its limits never stop, fail or delay a task⟩ |
| run | You may wait in your turn or end it after a dispatch. | `skills/director-run/SKILL.md` | ⟨You may wait in your turn or end it; both are safe⟩ |
| run | A relay started by your own commands wakes you at each decision with the exact next command; it stays silent while you are in a turn. | `skills/director-run/SKILL.md` | ⟨While you are in a turn it stays silent, because you will collect for yourself⟩ |
| run | `director report` names the exit for every stuck state, and under its run line the exits when the run limit cannot cover what is left; | `templates/manager/guides/stops.md` | ⟨the report says so under its run line (`التشغيلات`) with the exits for that case⟩ |
| run | offer the owner only an option that has a command in that state. | `templates/manager/AGENTS.md` | ⟨before you offer the owner an option, make sure `./director` has a command for it in that state⟩ |
| run | `resolve`, `accept` and `abandon` are owner decisions recorded with the owner's reason: | `templates/manager/AGENTS.md` | ⟨`resolve`, `accept` and `abandon` with their reason. You never run one of them on your own judgement⟩ |
| run | propose the exact command with the evidence you read, and run it only after the owner says so in this chat. | `templates/manager/guides/stops.md` | ⟨Bring the evidence and the exits the report prints, nothing else⟩ |
| run | `accept` has a third use: a reviewer's blocking finding on work whose machine checks pass, taken by the owner as it stands; | `templates/manager/guides/stops.md` | ⟨`accept` exists for three things: source drift, a protected-path change, and a reviewer's blocking finding on work whose machine checks pass⟩ |
| run | the task becomes `accepted`, not verified, and its dependents can start. | `skills/director-run/SKILL.md` | ⟨The task then becomes `accepted`, not verified⟩ |
| run | Never run `accept` (in any of its uses) | `templates/manager/AGENTS.md` | ⟨never run it on your own judgement⟩ |
| run | or `resolve --unverified` on your own judgment. | `templates/manager/AGENTS.md` | ⟨Never pass `--unverified` on your own judgement⟩ |
| run | Relay notifications are events, not new authority. | `skills/director-run/SKILL.md` | ⟨That line is guidance from the record, not new authority⟩ |
| run | The program is guarded routing, not enforced same-user security isolation. | `templates/manager/AGENTS.md` | ⟨This is guarded routing, not enforced isolation⟩ |
