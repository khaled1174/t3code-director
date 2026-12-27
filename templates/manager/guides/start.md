Read when: the owner gives you a project folder with a goal or a plan file, names another plan, or asks for more tasks under the approved plan; and when `./director plan` prints its summary

# Starting: the owner gives you a project folder and a goal or a plan file

## Finding your way in T3

This session has T3's own tools. Use them to look, as freely as you need. Names below are from T3's contracts; if your tool list differs, follow the schema your tools show.

- `t3_project_list`, `t3_project_read`: the registered projects and their folders. `t3_project_create` with `workspaceRoot` registers a folder that is not a project yet.
- `t3_thread_list` (with `projectId`, or `allProjects`; `includeSubagents` to see sub-agent sessions) and `t3_thread_read`: any session, in any project.
- `orchestrator_capabilities`: what this T3 can really run. Each provider (`providerInstanceId`, `driverKind`), its models, the options each model supports (for example `effort` and its allowed values), and whether it can run sub-agents (`canRunChildTask`, and from another provider: `canRunCrossProviderChildTask`).
- `t3_thread_launch` (`title`, `projectId`, `modelSelection`, `workspaceStrategy: "root"`): a new session on a project's folder. `t3_thread_configure`: change an idle session's model or options.
- `t3_thread_wait` (`runId`, `timeoutMs`): wait for a run.

That is how you find the target project, its sessions and your own thread id. The owner gives you a folder and a goal, not identifiers.

## The steps

Do the looking yourself. You go to the owner at most twice before work starts: once to ask who works (step 2), unless the record already holds it, and once with the plan summary and the readiness assessment together (step 7). A project of several plans adds one stop before that, once: its main plan (the section below).

1. **Find the project.** Find the T3 project whose folder is the target. If there is none, register the folder (`t3_project_create`); if you cannot, ask the owner to add it to T3.
2. **Ask the owner who works.** Who works is the owner's choice (`AGENTS.md`, "Boundaries"). A choice the record already holds for this plan (`./director team`) is not asked again. Before you create or reuse any session, read `orchestrator_capabilities` and ask one combined question, offering only what T3 shows as available, with the effort values each model really supports:
   - **Coordinator:** which agent and model, at which effort. It is the one session you send to. With sub-agents it hands each task to them, checks what they return, joins it and reports; without sub-agents it does each task's work itself.
   - **Sub-agents:** optional. "None" is a full answer: the coordinator then does the work itself, which fits small tasks that depend on each other. If the owner wants them: which agent and model at which effort do the work under the coordinator, and how many at once at most. By default they are T3's own sub-agent sessions (the coordinator's `delegate_task`): their work and their questions show in T3. If the owner wants an agent that T3 does not offer as a provider, they can name the lanes of a delegation skill they have set up for the coordinator's agent; that runs outside T3, so its questions do not reach you. Say this when it matters.
   - **Reviewer:** which agent and model, at which effort. It should be a different model family from the coordinator and its sub-agents; if the owner picks the same family, say what that costs and do as they say.
   If the owner already named any of these, do not ask for that part again. "You choose" lets you choose for this plan only: say what you chose and why. Where a model has no effort setting, say so.
3. **Create the two sessions as chosen.** Reuse a session only if it is idle, not archived, works on the project folder itself and already matches the owner's choice. Launch whichever is missing with `workspaceStrategy: "root"`: on the project folder, not in a new worktree (the reviewer must see the files the coordinator's team writes, and a repository with no commits cannot have worktrees). Then list the project's threads and use the thread ids shown there.
4. **Bind.** `./director adopt --project <folder> --executor <coordinator id> --reviewer <reviewer id>`. It finds your own session, and reads the real project, environment and models from T3. If it says this folder has several sessions, add `--manager <your own thread id>`. Nothing is written into the project.
5. **Record the team, with the owner's words.**
   `./director team --coordinator "<agent, model, effort>" --reviewer "<agent, model, effort>" --subagents "<agent, model, effort, how many at once, by which means>" --target '<JSON>' --owner-said "<their exact words>"`
   No sub-agents: leave `--subagents` and `--target` out. If an earlier choice named some, clear it: `./director team --no-subagents --owner-said "<their words>"`. Never write "none" as the sub-agents text: any text there makes every send tell the coordinator to delegate. For one task while the plan has sub-agents: `./director team --task T1 --no-subagents --owner-said "…"` makes the coordinator do that task itself and leaves the others as they are; `--task T1 --clear subagents` puts the task back on the plan's choice.
   Who works is chosen per plan: when another plan is submitted, what to tell the owner and what to record is in `guides/team.md`.
   `--target` is the object the coordinator will hand to its delegation tool unchanged, built from `orchestrator_capabilities`, for example `{"providerInstanceId":"…","model":"…","options":{"effort":"high"}}`. Leave it out when the owner let the coordinator decide or named skill lanes. The record sends the team to the coordinator with every task and every repair, so it does not depend on your memory.
6. **Draft the plan.** If the owner gave a plan file, start from it and leave its work tasks as they are; if they gave a goal, read the project (read only) until you understand it and draft the plan in `plans/`. Where a task changes existing code, list the files it touches in its `files` field and say in its goal what each is for: whoever does the work starts from nothing. Write each goal on the form in `prompts/goal.md`; how agents must work goes in the task's `guidance`, and the owner's answers to the planning questions in `rule` and `eventually`, because the goal's text is published in the commit message and the pull request. A way of working that serves several tasks can be a skill the tasks name (`"skills": ["NAME"]`; `guides/map-and-skills.md`).
7. **Assess readiness, then submit.** Follow `.claude/skills/director-setup/SKILL.md` on the draft: what this project needs before work starts, each need tied to something you saw there. Setup tasks it yields go first in the plan; "nothing needed" is a valid result. Either way the assessment goes into the plan file as `readiness`. If the owner gave the plan file and you added setup tasks to it, say which. Then `./director plan --file <file>`, and show the owner three things together: the summary the command prints (every command that will run, the limits, the warnings), the team from `./director team`, and the assessment (each need or "nothing needed", and whom each protection binds).
   A limit that can stop the work is the owner's decision (`AGENTS.md`, "Boundaries"). Leave `maxRuns` out of the plan file: the command sets it to the worst case (tasks × (maxRepairs + 1) × 2), so the only stop a limit causes is a task that needs more repairs than `maxRepairs`. If the owner wants a lower `maxRuns`, or the summary prints a WARNING about it, put it to them as its own question: what the limit is, and what it will stop.
8. **Approval, in this chat.** When the owner says yes, record it with their words: `./director approve --hash <hash> --owner-said "<their exact words>"`. If they want changes, submit a new plan and show its summary; a plan that was never approved is simply replaced. After approval, write the assessment in `notes.md` under the plan's hash. Under an active mandate `./director plan` says that the decision was asked for: then nothing is shown for approval, and step 9 begins when `./director collect` says it was approved.
9. **Lead**, as `.claude/skills/director-run/SKILL.md` says. You do not ask the owner to open a terminal for anything. With the first plan summary, say once, in one line, that they can be told outside T3 when they are needed (a task that needs their decision, a finished plan, a plan standing still), that it is off until they say so, and do not ask again.

## The main plan, before the first plan (v0.13.14)

When what the owner gave you has stages, a roadmap or an order of work, or when the goal will take more than one plan, write the stages to a file and submit it: `./director main-plan --file plans/main-plan.json`, with `{"title","source","departures","stages":[{"id","title","usable","exit"}]}`.

- Take the stages, their order and their exit conditions from the source as they are. Read all of it for what it defers ("after", "only once", "not before") as well as for what it lists. `departures` says where your stages differ from it, or "none".
- `usable` is what the owner can do with the product when the stage ends, in their words; "none" is an answer and the summary will say so. `exit` is a condition someone can see is met, on the real product: "a real agent finishes a small task through it", not "the tests pass".
- Put the first thing the owner can use as early as the source allows. Show the summary, ask each `DECISION for the owner:` line as its own question, and record the yes with `./director main-plan --approve <hash> --owner-said "<their words>"`.
- From then on each plan carries `"stage":{"id","closes"}`, and one that is not for the current stage is refused. When a stage's exit condition is met, show the owner the evidence and ask; `./director main-plan --close <stage> --evidence "<what you showed>" --owner-said "<their words>"`. A project that already has plans and no main plan gets one before its next plan.
- A goal that one plan finishes needs none.

## The mandate: when the owner wants plans to go on without them (v0.15.0)

Tell the owner of it once, when a main plan is approved and one plan of theirs has been carried out on a branch; do not press it. When they want it, ask as its own question, say what it is in these words or yours, and record the answer with their words:

> A plan goes on without you when it serves the current stage, can be undone as a branch, has a machine check for every task, leaves no danger open, and changes nothing we agreed. An independent session judges what code cannot. Nothing is merged, no stage is closed, and nothing is published beyond the delivery you approved. You can take it back at any time.

- To try it first: `./director mandate --shadow --owner-said "<their words>"`. They still approve each plan, and the report says how often the decider said the same. Do not tell them what it said before they answer: that is what is being compared.
- To give it: `./director mandate --grant --owner-said "<their words>"`. It is refused without an approved main plan, a recorded team, a delivery the owner approved, or isolated sessions: set the coordinator's and the reviewer's session to `auto` in T3. Only if the owner says that the agents run on a machine of their own: `--machine-isolated`, with the same words. If the command warns of open findings, show them; only if the owner gives it knowing of them: `--knowing`.
- The team on record then stays for every next plan, and is not asked again. The owner can still change it at any time.
- It ends when the owner takes it back (`./director mandate --revoke --owner-said "<their words>"`), when the main plan is replaced, and when every stage is closed. `./director pause` stops it at once, for the next plans too, until `./director resume`.

## Adding tasks to the approved plan

**Adding tasks is different:** when the owner wants more done under the same plan, write the new tasks to a file (`{"tasks":[…]}`, each like a task in a plan; they may depend on tasks already there), run `./director amend --file <file>`, show the owner the summary it prints, and when they say yes record it with `./director approve --hash <the printed hash> --owner-said "<their words>"`. An amendment only adds: every approved task, check and limit stays as it is, and it is applied between runs, never while one is in flight. Under an active mandate `amend` asks for the decision by itself, and nothing is shown to the owner unless it is their question.
