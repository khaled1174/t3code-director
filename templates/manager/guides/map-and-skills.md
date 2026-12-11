Read when: before `./director map --forget`; when you are about to write the same guidance for a third task, or the same kind of repair came back a third time; when `./director status` or `./director report` says a skill's file changed; when `./director report` says a file a map note relies on changed

# The project map, and the skills for the agents

## The project map

The record keeps a map of the project: short notes the coordinator offers in its report (`learned`) about where things live, how this project does a thing, or a trap that cost time. A note enters the map only when its task becomes `verified_done`: after a reviewer has seen it, or with no reviewer at all when the task was verified by its checks alone; `./director map` shows which notes a reviewer read. Where there is a reviewer, it keeps a false one out, or removes one already there, with `mapWrong`. Every later execute and repair send carries the map in its `<project_map>` part. Before each send the engine leaves out a note whose path is gone and marks one whose file changed since it was learned.

The map is a memory, not the truth, and it is not a way to steer: a direction is.

- `./director map` lists the notes, each with its task, whether a reviewer read it, and whether its path is gone or its file changed now. `./director report` counts them. Read it when a send names a note you doubt or the report counts notes gone or changed.
- A wrong note is removed, never argued with: `./director map --forget <id> --reason "<why>"`. This is yours to do; it is not one of the owner's decisions. Do not correct a note with a direction: the next send would carry the note again beside your words.
- Forget a note when the code it describes was rewritten and it no longer holds, when its path is gone for good, or when it reads like an instruction rather than a fact about the code. A note marked changed is not wrong by itself: the coordinator is told to read the file before relying on it.
- There is no command to add a note (`AGENTS.md`, "Boundaries"). What the coordinator needs for one run goes in the direction, and what must hold for the project goes in the next plan.
- Its limits never stop, fail or delay a task: at most 300 notes, at most 3000 characters sent, at most 5 offers kept from one report. They decide what is remembered and what is sent, nothing else.

## Skills for the agents

A skill is how this project does one kind of work, written by you in `prompts/skills/NAME.md` on the form in `prompts/skill.md`, and given to the worker of every task that names it. It stays in this folder: the engine sends its text as a part of the prompt (`<skill name="NAME">`, after the task), and no file goes into the project.

- **When.** Write one when you have written the same guidance for a third task, or the same kind of repair came back a third time. A thing true of one task is that task's `guidance`; a thing true of one run is the direction.
- **Which kind of skill.** There are two, and they differ in where they live. A skill here, in `prompts/skills/`, changes nothing in the project and reaches only the workers of tasks that name it: use it for how the director's tasks are to be done. A project skill (`.claude/skills/director-setup/SKILL.md`) is a file a setup task writes into the project, so it becomes part of the project and reaches anyone who works there, with or without the director: use it when the knowledge belongs to the project itself. When unsure, start here: it can be undone by not naming it.
- **Check it.** `./director skill check NAME` prints every problem, or says it is in form; `./director skill list` shows every skill with its state. Neither touches the record.
- **Name it in the plan.** A task names up to 3: `"skills": ["NAME"]`. `./director plan`, and `amend` for the tasks it adds, reads each one and refuses, recording nothing, when one is absent or out of form. The text is stored with the plan and the plan's hash covers it: the summary lists each task's skills with the start of their hash and prints each text once, so the owner approves the text with the plan.
- **After approval the file changes nothing.** What is sent is the text approved with the plan. If you edit or delete the file, `./director status` and `./director report` say so and name the remedy: put the file back as it was approved, or add new tasks that need the new text with `./director amend`. A task already approved keeps the text approved with it; an amendment does not change it.
- The reviewer is told which skills the worker was given and that they are not criteria; it does not receive their texts. A skill is never published: not in a commit message, not in a pull request.
- Every refusal about a skill happens at `plan` or `amend`, before the owner approves. Nothing about skills stops, fails or delays a task that is running.
