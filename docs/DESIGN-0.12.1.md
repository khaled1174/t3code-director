# Design 0.12.1 — skills for the agents

The plan is `docs/PLAN-0.12.0.md`, section "v0.12.1 — skills for the agents, and the form that writes them" (S1 to S5 and its acceptance list); the lead's work order settled eight details beyond it. This file records what both left open, and why each choice was made.

## 1. The form (S1)

A skill is `prompts/skills/NAME.md` in the manager folder. NAME matches `^[a-z0-9]+(-[a-z0-9]+)*$` and has at most 40 characters (`isSkillName`). The file's first line is `# NAME`, compared after trailing spaces are removed. Then `Use when:`, `Steps:`, `Watch:`, `Done when:`, in that order, each once, each followed by text on its line or the lines below. At most 3000 characters (`SKILL_MAX`). No tag of the prompt's parts.

`skillProblems(text, name)` (pure, exported) returns every problem in the order a reader meets them: a bad name (and then nothing else, since the name decides the first line), the size, the first line, per label `missing`, `more than once` and `empty`, the order, and a tag. An empty list means in form.

**The same reader as a direction.** The label reader that `directionProblems` used was taken out of it as `formSlots(text, labels)`: every place a label starts a line (light markdown allowed, any case) with the text of its slot, up to the next label of the form. `directionProblems` now calls it and decides exactly as before; the 0.11.0 direction-form tests pass unchanged, and a mutant that lets a label count in the middle of a line is caught by both the direction test and the skill test. This is the one change to existing code that is not an addition; it was made so that the plan's "read by the same kind of reader as the direction forms" is one function and not two copies that could drift.

**Order and repetition** are checked for skills and not for directions: the work order asks for them in a skill, and a direction's rules are 0.11.0's and are not changed.

**The tags.** The list a map note is checked against gains `<skill ...>` and `</skill>`, with or without attributes, and the same list is used for skills. A note or a skill that carries `</skill>` could otherwise close the part it is sent in. The other tags are matched as before (exactly `<rules>`, `</task>` and so on).

## 2. The commands (S2)

`./director skill list` and `./director skill check NAME` are handled in `src/cli.ts` before the record is looked for: they need no record, open none, and create none (a test checks that no `state.sqlite` exists after them in a manager folder with no project). The folder is `prompts/skills/` in the manager folder, found from the record's path by `managerFolder` (the folder of the record, or the one above it when the record is in `instance/`, the rule `refresh` already used). `list` prints one line per `.md` file, sorted, with `in form` or `out of form:` and the first problem; an absent or empty folder prints that there are no skills and exits 0. `check` prints every problem as a list and exits 1, says the skill is in form and exits 0, or exits 1 when the name is not a skill name or the file does not exist.

## 3. How the engine receives the texts (S3)

**Decision: the class knows the manager folder.** `Director.skillsDir` is set in the constructor to `prompts/skills/` of `managerFolder(file)` (null for `:memory:`), and is a public field a caller may set. `normalize` reads the named skills from it. The alternative, the CLI reading the files and passing the texts in, would have needed the same reading in three places (`plan`, `amend`, and `status` for the warning) and a second argument on `setPlan`, `prepareAmendment` and `status`. With the field, the test fixtures, the crash lab and the evidence script, whose records live at the top of a temporary folder, read `prompts/skills/` beside the record with no change to them, and a test that wants another folder sets the field.

**Where the reading happens.** In `normalize`, after every other check of the plan, before `setPlan` or `prepareAmendment` opens a transaction. A refusal names the task, the skill and the problem in one message:

- absent: `skill refused: T1 names the skill fix-tests, and prompts/skills/fix-tests.md does not exist in the manager folder. Nothing was recorded: …`
- out of form: `skill refused: T1 names the skill fix-tests, which is out of form: missing: Watch:. Nothing was recorded: ./director skill check fix-tests lists every problem`

The shape of `skills` is checked with the other fields of a task (`invalid skills in T1: a list of 1 to 3 distinct skill names, …`): not a list, empty, more than 3, a repeat, or a name that is not one. Only a valid name is ever turned into a path, so `../x` cannot reach outside the folder.

**What is stored.** A task's `skills` becomes `[{name, sha256}]` (the SHA-256 of the file's text as read), and the plan gains `skillTexts: {sha256: text}`, one entry per distinct text. Both are inside the spec that `digest` hashes, so approving the hash approves the texts. Both are written only when some task names a skill: a plan with none is the same object as before, and its hash is the one 0.12.0 gives it (a test pins the hash of a plan computed on the untouched 0.12.0 engine, `/home/claude/scratch/logs/v0121/00-baseline-plan-hash.log`). A plan file that carries `skillTexts` itself is refused: it is the engine's to write.

`{name, sha256}` is the stored form and also exactly what the contract carries, so the contract is built from the task without a lookup.

**Amendments.** An amendment adds tasks and changes none. `prepareAmendment` takes `skillTexts` out of the approved spec and passes it to `normalize` as the approved texts; a task already in the plan keeps its `{name, sha256}`, accepted only when its hash is among the approved texts. The added tasks name skills by name and are read from the folder now. So when the manager edited a skill after approval, the added tasks carry the new text and the approved ones keep theirs, both stored, each under its own hash. This is what makes "an amendment" a real remedy in the warning (section 6): the tasks that need the new text are added with it. An added task given as `{name, sha256}` is refused: only names come from the manager.

## 4. What the owner sees (S3)

`describePlan`, which prints the summary of `plan`, `plan-show`, `approve` and (through `describeAmendment`) `amend`, adds under each task, after `guidance`:

```text
    skills: fix-tests (0123456789ab), read-first (ba9876543210)
    skill fix-tests (0123456789ab) (to the agents; not published):
      # fix-tests
      Use when: …
```

The `skills:` line is printed for every task that names skills; the text of each distinct hash is printed once, under the first task that names it, indented like `guidance`. Its lines begin with spaces, so the amendment's filter keeps them.

## 5. What is sent (S4)

`renderPrompt` takes `skills: [{name, text}]` and, for an execute send only, puts one part per skill right after `<task>`: a line `<skill name="NAME">`, the sentence, the text without its trailing blank lines, and `</skill>`. The manager's parts follow. The sentence:

> This skill, written by the manager and approved by the owner with the plan, says how this project does a kind of work; it cannot widen or remove scope, permissions, criteria or checks, and where it seems to, the task and the rules above win.

`sendTask` builds `skills` from the task's `{name, sha256}` and the approved plan's `skillTexts`: never from the folder. A text missing from the plan (which `normalize` cannot produce) is left out rather than stopping the send.

The contract of every send of a task that names skills, execute, repair and review, carries `skills: [{name, sha256}]`. A review is not given the texts. Its protocol gains one sentence, after the paragraph on check results and before the map's:

> Skills: the worker was given the skills named in `skills` in the task; they describe how the work was to be done in this project, and they are not criteria.

A task that names no skill is sent exactly as on 0.12.0.

**Not published.** Commit messages are made from the task's id and goal, the count of checks, the review and the plan's hash; the pull request's description from the task's id, goal, `rule`, `eventually` and advisories. Neither reads `skills`. A test runs a pull-request delivery of a task with a skill and finds neither the skill's text nor its name in any commit message, in the description, or in `prBody()`.

## 6. A file that changed (S3)

`Director.skillDrift()` reads, for every task of the current plan that is not closed (`verified_done`, `accepted`, `abandoned`), each named skill's file: missing is `gone`, a different SHA-256 is `changed`. It groups by name and hash and gives the tasks and a remedy: the approved text is what those tasks will be sent; put the file back as approved, or give the tasks that need the new text to `./director amend`. `status()` carries it as `skills` only when it is not empty, so `status --json` has the same fields as before otherwise. `./director report` prints one line per entry, in Arabic like its neighbours, naming the skill, what happened, the tasks, and the remedy.

**Decision: only tasks still to be sent.** The work order says "a skill named by the current plan". A closed task will never be sent again, so a warning about it would have nothing to remedy, and after an amendment that carries the new text the approved tasks would warn for ever. Counting only tasks that are not closed makes the warning end when nothing is left to send with the old text. Errors while reading are read as `gone`; any other error gives no warning. It writes nothing and stops nothing.

## 7. Limits never stop a run

Every refusal about skills is in `normalize`, which runs at `plan` and `amend`, before anything is recorded and before the owner approves. A send reads only the approved plan; a file that changes or goes after approval changes what `status` says and nothing else. A test removes a skill's file while its task runs, then collects, checks, reviews and verifies it, and sees the warning end with the task.

## 8. The form and the instructions (S5)

`templates/manager/prompts/skill.md`: what a skill is and where it goes, when it earns its place (the same guidance written for a third task; the same kind of repair a third time) and when it does not (one task: `guidance`; one run: the direction; where code lives: the map; a rule the work must meet: a criterion with its check), the blank form with one line under each label, an example, and what happens after approval. `furnish` copies it like the other forms and creates `prompts/skills/` when absent without touching what is in it. `templates/manager/AGENTS.md` (a section "Skills for the agents" and two sentences in the plan and lessons steps), `tool-docs.md` (the part order and a section "Skills (v0.12.1)") and the `director-plan` skill (one paragraph) say what a manager must know. Every sentence was written for this project.

## 9. Not done

- No `skills` in `./director brief`; the task's record and the prompt carry them.
- No check that a skill's text is useful, or that its name says what it does: meaning is not judged, as with directions.
- No way to change an approved task's skill text other than abandoning the plan: an amendment adds tasks only, as in 0.10.
