# A skill for the agents

A skill says how this project does one kind of work. You write it in `prompts/skills/NAME.md` in this folder, and a task names it in the plan: `"skills": ["NAME"]`, at most 3 per task. `./director plan` reads it, refuses the plan when it is absent or out of form, and stores its text with the plan, so the owner approves that very text with the plan's hash. The worker of the task, and every repair of it, receives the text as a part of the prompt, after the task. The reviewer is told the skill's name, not its text. No file goes into the project.

## When a skill earns its place

Write one when the same knowledge is needed again and again: you wrote the same guidance for a third task, or the same kind of repair came back a third time. Twice can be chance; the third time it is a habit of this project, and the next worker should not have to find it again.

It does not earn its place for a thing that is true of one task: that is the task's `guidance`. A thing true of one run is the direction. Where code lives is the project map's, which verified work fills by itself. A skill cannot widen or remove scope, permissions, criteria or checks: a rule the work must meet is a criterion with its check.

## The form

The first line is `# NAME`, the file's own name: lowercase letters and digits, in words joined by single hyphens, at most 40 characters. Then four labels, in this order, each once. Each label starts a line; its text follows on that line or the lines below. The whole file is at most 3000 characters and carries none of the prompt's tags (`<task>`, `</skill>` and the others). Run `./director skill check NAME` before a plan names it.

```text
# NAME
Use when:
<the kind of work this skill is for, so a worker can tell whether its task is one>
Steps:
<what this project does for that work, in order, each step a thing to do>
Watch:
<what goes wrong in this kind of work here, and how to notice it early>
Done when:
<what shows the work was done this way; the task's own checks still decide>
```

## Example

```text
# flaky-check
Use when: a check fails only sometimes, or fails in the full suite and passes alone.
Steps:
1. Run the failing test file alone ten times and count the failures.
2. Look for a shared temporary folder, a fixed port or a timer before changing any assertion.
3. Fix that cause; do not add a retry or a longer timeout to hide it.
Watch: a test that passes after the change only because it no longer runs beside the others.
Done when: the test file passes ten times in a row alone and once in the full suite.
```

## After the plan is approved

The text approved with the plan is what is sent, whatever happens to the file afterwards. If you change or delete the file, `./director status` and `./director report` say so and name the remedy: put the file back as it was approved, or add new tasks that need the new text with `./director amend`. A task already approved keeps the text approved with it; an amendment does not change it. Every refusal about a skill happens at `plan` or `amend`, before the owner approves; nothing about skills stops, fails or delays a task that is running.
