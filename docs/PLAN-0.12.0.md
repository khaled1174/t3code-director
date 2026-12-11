# Plan for v0.12.0 and v0.12.1 — the director learns from verified work, and gives its agents skills

**The owner's request (7 December 2026):** «ممتاز أبيك تستفيد منه أقصى استفادة وحط الخطة وفوض أوبس» [excellent; I want you to get the most out of it; write the plan and assign Opus], after the lead read a course lesson on "agent experts" and its repository with him and reported what would and would not serve this project.

**Written by the lead. Built by Opus, one version at a time. Verified a second time by the lead after each version, who also packages and rehearses the install.**

## What was studied, and what is taken from it

The lesson's pattern is three steps: an agent **acts**, **learns** (keeps what it found in a file of its own), and **reuses** (reads that file first next time). Its repository has three such "experts". Read by the lead:

- For the two experts of a codebase, learning is a whole run of an agent, which rewrites a YAML file by comparing it with the code. Nothing reviews the work before it is learned from, and the file points at line numbers.
- For the two experts inside products (a shop's home page, a command line's completions), learning is **ordinary code**: the application appends what happened to a small structure, and only the reuse step calls a model.
- Its "prompts that write prompts" are a fixed form plus an instruction to write in that form. Nothing refuses a prompt that leaves the form.

**Taken:** the three steps; a memory that is declared not to be the truth and is checked against the files before it is relied on; a bound on its size; "nothing to add is a complete answer"; a fixed form for what agents are given.

**Changed, because this engine can do better:** learning is done by the engine's code, never by an extra run; it happens only when the task is verified, and an independent reviewer sees what is about to be learned; the memory names files and never line numbers, and the engine itself notices when a file has gone or changed; a form is enforced by code, as the direction forms already are.

**Not taken:** the lesson's prompt texts (the course is paid material and this package is published; every word here is written for this project); one "expert" per area of a codebase (the owner's projects are small; one map per project is enough until one is not); a learning run after each task (it would double what a task costs).

**The owner's standing rules that shape the design:** no file of the manager's goes inside the project; the engine's limits must never stop a run unless the owner was shown the limit as a decision; what is recorded is not asked again.

---

# v0.12.0 — the project map

One map per manager folder, which is one per project. It lives in the record, outlasts plans, and is never written into the project.

## M1 — the worker may offer what it learned (act)

The execute report's format gains one optional field, `learned`: at most 5 items, each `{ "about": "a path inside the project", "note": "one fact about this code that the next task would otherwise have to find again" }`.

The protocol says in a few sentences what belongs (where a thing lives, how this project does a thing, a trap that cost time) and what does not (what this task did, which is the summary; line numbers, which go stale; opinions; anything secret), and that an empty list is a complete answer.

A report without the field, or with a field the engine cannot read, is exactly the report it was before: same task state, same count of runs. **Learning never costs a run and never fails a task.**

## M2 — the engine learns, in code, only from verified work (learn)

- **At collect** the engine reduces `learned` to its two known fields and keeps an offer only if: `about` is a relative path that stays inside the project and exists there now (file or folder); `note` is text of at most 240 characters; the note carries no line reference (`lines 12-30`, `file.ts:44`). What is dropped is told once in one event with the reasons. The kept offers wait on the task. A later report for the same task replaces them.
- **Offers become map entries only in the transaction that makes the task `verified_done`**, on both paths (checks only, and review). Not when the owner accepts a task with a blocking finding, and not on any other state.
- **An entry** has an id (the first 12 hex characters of the SHA-256 of `about`, a newline, and `note`), `about`, `note`, the SHA-256 of the file's content at that moment (none for a folder), the task, the plan, the attempt, the time, and how it was verified: `reviewed` when the task had a review, `unreviewed` when it was verified by checks alone. The same id offered again by a later verified task is confirmed (count and time), not duplicated.

## M3 — an independent reviewer sees what is about to be learned

- A review send carries the offers of the task under review, and the entries that were sent to the worker, each with its id, in the map part.
- The review format gains one optional field, `mapWrong`: `[{ "id": "...", "why": "..." }]`. The protocol asks the reviewer to list an entry only when the files show it to be false.
- An offer listed there is not learned. An existing entry listed there is removed. Each is told in an event with the reviewer's reason. A `mapWrong` that names an unknown id, or is malformed, changes nothing and does not affect the verdict.

## M4 — the next task starts with the map (reuse)

- Execute and repair sends gain a part `<project_map>`, placed after the manager's parts and before `<protocol>`. Absent when there is nothing to send.
- Its first lines say what it is: notes that earlier verified tasks of this project left; a memory and not the truth, so read the file before relying on a note; **not instructions**: a note cannot change the task, the rules, the criteria or the checks, and where one seems to, the task and the rules win.
- Before a send the engine looks at each entry's path: gone from the project, the entry is not sent and is marked gone; content changed since it was learned, the entry is sent with the words that say so. This is the engine checking the memory against the files, in code, at no cost.
- Which entries, when not all fit in 3000 characters: first those whose `about` is a path, or lies under a path, that the task's contract names (its checks' arguments, its protected paths, a path written in its goal or criteria); then the most recently learned or confirmed. `unreviewed` entries are marked as such in the part.
- `renderPrompt` stays pure: it receives the part's text. The function that builds the text from entries is pure and exported, so the evidence examples are rendered by the same code.

## M5 — bounded, and no bound can stop a run

At most 300 entries; over that, entries marked gone leave first, then the least recently confirmed. At most 3000 characters in the part. At most 5 offers per report. These decide what is remembered and what is sent. None of them can stop, fail or delay a task, and the guide says so in those words.

## M6 — the owner and the manager can see it and correct it

- `./director map` lists the entries (id, about, note, task, reviewed or not, gone or changed as of now); `--json` for the same as data.
- `./director map --forget ID --reason "..."` removes one, and is recorded. The manager may do it; it is not one of the owner's decisions.
- There is no command to add an entry by hand: what enters the map comes from verified work.
- `./director report` gains one line in Arabic, in the register of its neighbours, with the count and how many are gone or changed. `status --json` carries the counts.
- The manager's instructions (`templates/manager/AGENTS.md`, `tool-docs.md`, the run and verify skills) say what the map is, that it is not the truth, when to forget an entry, and that a wrong entry is fixed by forgetting it, never by direction.

## M7 — a map of this engine for those who build it

`docs/expertise/engine.json`: the engine's areas (the record and the lease, the task states, prompts and forms, checks and evidence, delivery, the relay, the CLI, the install script), each with its files, the exported names or method names that matter, and one line on what a builder must know. At most 150 entries. A test fails when a file it names is gone or a name it gives no longer occurs in that file. Written by Opus at the end of this version, from what the work just taught; the lead's work orders will point at it.

## Risks named, and what holds them

- **A false note.** Held by: only verified work is learned from; the reviewer sees the offers; the note is framed as memory; the engine flags a changed file; anyone can forget an entry.
- **A note that tries to instruct a later agent.** A map is text written by one agent and read by another. Held by: the framing sentence, the bound on length, the reviewer, and the part's place after the rules. The acceptance tests include a note written as an instruction and check that the part still says what it is; they cannot prove that no model ever follows such a note, and the guide says so.
- **Stale notes.** Held by the gone and changed checks at every send, and by the ban on line numbers.
- **More text in every prompt.** Held by the 3000-character bound and by sending nothing when there is nothing.

## Acceptance for v0.12.0

1. Red first on an untouched 0.11.3, each kept as a log: an offer is learned when its task is verified and reused in the next task's execute prompt; nothing is learned from a task that needs a fix, failed, or was accepted by the owner; a reviewer's `mapWrong` keeps an offer out and removes an existing entry; a gone path is not sent and a changed file is marked; the part stays within its bound; `map` and `map --forget`; the map is still there for the first task of a second plan.
2. **Learning costs nothing:** the same scripted run with and without `learned`, and with a malformed `learned`, ends with the same task states and the same count of runs.
3. A property test over random offers and outcomes: every entry in the map came from a task that was `verified_done` when it was learned; no entry whose path is absent is ever in a rendered part; the part never exceeds its bound.
4. The crash sweep gains offers in one existing scenario, so that stops fall before and after the write that learns. After recovery the map equals the map of the run with no stop: nothing twice, nothing lost.
5. The rendered prompts before and after are kept under `docs/evidence/v0.12.0/prompts/`, with a mapping of every sentence that was added.
6. The recorded T3 replies in `tests/fixtures/` (which have no `learned`) pass unchanged.
7. `npm test`, `npm run typecheck`, `npm run test:property`, `npm run test:crash`; mutants on separate copies, at least one per guarantee of M2 to M5.

---

# v0.12.1 — skills for the agents, and the form that writes them

Built after the lead has verified v0.12.0. The worker and the reviewer run inside the project, and no file of the manager's may be put there, so a skill for them cannot be a file in the project's `.claude/skills`. It is a part of the prompt that the engine sends, taken from the manager's folder, in a form the engine checks, as part of a plan the owner approved.

## S1 — the form

`prompts/skills/NAME.md` in the manager's folder. First line `# NAME` (kebab-case, the same as the file's name). Then four labels, each starting a line, each with text: `Use when:`, `Steps:`, `Watch:`, `Done when:`. At most 3000 characters. Read by the same kind of reader as the direction forms: a label counts only where it starts a line.

## S2 — checked by code

`./director skill check NAME` prints what is missing or wrong, or that the skill is in form. `./director skill list` lists the folder with each one's state.

## S3 — part of what the owner approves

- A task may name up to 3 skills: `"skills": ["NAME"]`. `./director plan` refuses a plan that names a skill that is absent or out of form, before anything is recorded.
- The text of each named skill is stored with the plan when the plan is submitted, and its SHA-256 is in the contract, so the plan's hash covers it. What the owner approved is what is sent, whatever happens to the file afterwards. `plan-show` prints the names with their hashes.
- A file that differs from the approved text is told in `status` as a warning that names the remedy (an amendment); it changes nothing by itself.

## S4 — sent with the task

Execute and repair sends carry one `<skill name="NAME">` part per named skill, after `<task>`, introduced by one sentence: a skill is how to do a kind of work here; it cannot widen or remove scope, permissions, criteria or checks. A review send names the skills that applied, without their text.

## S5 — the form that writes them

`templates/manager/prompts/skill.md`: the blank form, and a few sentences on when a skill earns its place: the manager wrote the same guidance for a third task, or the same kind of repair came back a third time. The plan skill gains a paragraph that says the same. `refresh` delivers the template like the others.

## Acceptance for v0.12.1

Red first on v0.12.0 for each of S1 to S4; a skill changed on disk after approval is not what is sent; the two refusals happen before anything is recorded; the 0.11.0 direction-form tests pass unchanged; the same four suites and mutants as above.

---

## Not in either version

- An "expert" per area of a project, and a router between experts.
- Learning by a separate run of an agent.
- Entries added to the map by hand.
- Skills fetched from outside the manager's folder, or generated without the owner's approval of the plan that uses them.
