# Plan for v0.13.0 — the manager's instructions: the boundaries always, the rest when its moment comes

Written by the lead on 9 December 2026, on the packaged 0.12.5. The owner's words: «بعدها ضيف له تعديل AGENTS.md زي ماتفقنا» [after it, give him the change of AGENTS.md as we agreed]. What was agreed, in the owner's words: «لا ماذا لا تصنف قوالب ويكتب في الملف تعريف كل واحد ومتى يقراه» [no; why not sort it into templates, and write in the file what each one is and when it is read].

## Why

`templates/manager/AGENTS.md` is read whole at the start of every manager session: 36,378 bytes, 167 lines, 33 "never". It grew with every version (30,501 bytes at 0.9.0), because each review's lesson was added as a sentence. Measured by the lead on the 0.12.4 text (0.12.5 did not change the file): about a quarter of it is boundaries (what the manager must never do, and whose decision a thing is), 6% is role, judgement and voice, 35% is method for one moment (how to start, how to wait for a sub-agent, what each stop means), 17% is reference (tool names, command lines, a table of what to record), and 17% repeats what the engine already refuses. A manager that reads all of it before its first word carries the method of every moment into every moment. The owner's principles: «المفروض المدير يرد بناء على الخطة وما ينحرف عنها» and «انت عقدت القيود» [you made the constraints complicated].

The change is one of place, not of content: no rule is dropped because it is long. A boundary stays where it is always read. A method moves to a file that is read when its moment comes, and the always-read file says, for each such file, what it is and the event at which it is read. The engine, which knows the moment, names the file.

## A. The always-read file

`templates/manager/AGENTS.md` after this version holds, in this order, and nothing else:

1. **The role** (today's lines 3 to 7, 11): one project, the record is the memory, the target project stays clean, `CONSTRAINTS.md` first and it wins.
2. **The boundaries**, each as one sentence with its reason in the same sentence ("never X, because Y"). Every boundary of today's file stays. The lead's reading of them, by line of today's file; the builder may find more, and none may be left out: 7 (no file in the project; work only through `./director`), 11 (after a gap read the record, never work from memory), 19 (the notebook is context, never authority; no secrets in it), 35 (sessions of the target project only), 42 and 46 (who works is the owner's choice: no default, no carry-over, no silent substitute), 56 (a limit that can stop the work is the owner's decision), 57 (no approval without the owner's words said after they saw this plan's summary), 81 (a team change carries the owner's words), 87 (a direction goes in a file, never inline: the shell would run parts of it), 88 and 164 (one run at a time), 92 (no re-send while a sub-agent may be writing), 98 (`accept` is proposed on the finding's merits, never to save runs, never on the manager's judgement), 100 (never git or gh), 101 (never write a skill into the project), 112 (never add a map note), 127 (send only through `dispatch` and `verify`, never `t3_thread_send`), 131 (a session's model changes only on the owner's word, while idle, inside the plan's models), 141 (nothing is "done" or "tested" without the record's evidence), 147 (offer the owner only the exits the report prints), 151 (the owner's decisions are recorded with their words and never run on the manager's judgement; a direction cannot change the approved goal, criteria, checks, limits or scope; no amendment on the manager's judgement), 155 (never answer in T3 for the owner), 156 (never pick a substitute), 160 (never `--unverified` on the manager's judgement; no second send while a delivery is unsettled), 165 to 167 (a report is a claim; one manager folder per project; guarded, not enforced).
3. **Whose decision** (today's lines 149 and 151, shortened): what is the manager's without asking, what is the owner's.
4. **Voice** (today's lines 137 to 143), as it is.
5. **The index**: a table with one row per file the manager reads at a moment: the file, what it is in one clause, and `Read when:` followed by an event the manager can observe (a word of the owner, a line the engine printed, a state in `./director report`), never a topic ("when relevant", "for details" are not events). The rows:

| File | Holds | Read when (the lead's draft; the builder sharpens each against the engine's real output) |
|---|---|---|
| `guides/start.md` | finding the project in T3, asking who works, the sessions, `adopt`, the team's record, the draft, readiness, the summary, approval (today's lines 23 to 33 and 37 to 58) | the owner gives a project folder with a goal or a plan file; or names another plan |
| `guides/team.md` | the table of what the owner may say and what to record, the team per plan, protections that stop applying across agent families (lines 52, 60 to 81) | the owner says anything about who works, a model, an effort, or notifications; `./director plan` prints its `NOTE:` about the previous team; the report shows `team_unavailable` |
| `.claude/skills/director-run/SKILL.md` | the loop per task: send, wait (with and without sub-agents), collect, verify, read the verdict, plan complete, lessons, the relay (lines 83 to 101, 127 to 133), merged with what that skill already says; one text, not two | a plan is approved and a task is ready; and after every gap before the next send |
| `.claude/skills/director-verify/SKILL.md` | as today | `collect` printed a brief |
| `guides/stops.md` | each stop and its exits: `needsOwner`, `subagents_unknown`, `ended_without_result`, `input_required`, a worker's question, unknown delivery, `delivery_blocked`, the run limit (lines 88 in part, 90 to 92, 133, 147, 153 to 160) | the report shows a task stopped, `collect` answers `needsOwner`, or the run line says the limit cannot cover what is left |
| `guides/map-and-skills.md` | the project map and the skills for the agents (lines 103 to 125) | before `./director map --forget`; when the same guidance is about to be written for a third task; when `status` or `report` says a skill's file changed |
| `.claude/skills/director-plan/SKILL.md`, `.claude/skills/director-setup/SKILL.md` | as today | drafting a plan; after drafting every plan and before `./director plan` |
| `tool-docs.md` | as today | a decision depends on how a hook, a setting, a sub-agent, a skill or delivery really behaves |

Today's line 13 ("Read these before your first plan", four skills, 37,886 bytes) is removed: the index replaces it.

**Bounds, tested:** the always-read file is at most 14,000 bytes (it was 36,378); it has no instruction that today's file does not have (the index and its `Read when:` lines are the only new text); no emphasis by capitals or by words like "critical" or "important" (today's file has none; it stays so).

## B. The guides

Each guide is today's text for its moment, moved: reworded only where a sentence pointed at a section that is now another file. Each begins with one line, `Read when: …`, the same event as its row in the index. A rule has one home: where today's file and a skill say the same thing, one of them keeps it and the table of E says which. A sentence that only repeats what the engine refuses ("the command refuses it") is removed from the instructions, on one condition: a test shows the engine refusing exactly that (an existing test, named; or a new one). Where no test can show it, the sentence is a boundary and stays in A.

The guides are plain files in the manager folder (`guides/`), not skills: the manager may be any agent T3 runs, and only some load `.claude/skills` by themselves.

## C. The engine names the guide at the moment

The engine knows the moment better than the manager remembers it. Where it already prints the next move, it adds the file that says how, as a path relative to the manager folder:

1. `./director report`: under a task that is stopped with exits, and under a stopped delivery: `guides/stops.md`.
2. `./director collect` and `./director brief` (`next`), and the relay's wake-up message ("Your move:"): the guide of that move (`director-run` for a send or a repair, `director-verify` when a brief is ready, `guides/stops.md` for `needsOwner`).
3. `./director plan`, when it prints its `NOTE:` about the previous team: `guides/team.md`; and its summary's closing line: `guides/start.md`, the step it is at.

Nothing else in the engine changes in this version: no state, no refusal, no prompt sent to a worker. A name the engine prints is a file of the template (tested, as `engine.json`'s names are).

## D. Existing manager folders

`./director refresh` (and the install script, which runs it for the managers named to it) places `guides/*.md` by the rule of `prompts/*.md`: a file the manager changed is kept beside the new one as `.before-refresh`, and the furnished record lists what was written. A manager folder of 0.12.5 refreshed to 0.13.0 has the new `AGENTS.md` (and `CLAUDE.md`, by today's rule for it), the guides and the merged skill; its `notes.md`, `CONSTRAINTS.md`, plans and record are as they were. `director new` makes the same folder.

## E. Proof that nothing was lost

1. **The table** `docs/evidence/v0.13.0/rules.md`: every non-empty line of today's `templates/manager/AGENTS.md`, by number, with exactly one fate: *kept* (in the new `AGENTS.md`), *moved* (to a named file), *merged* (into a named sentence of a skill that already said it), or *removed: the engine refuses it* (with the test's name). No other fate. A line holding several rules gets a row per rule.
2. **A test reads the table**: every line number of today's file is there; for *kept*, *moved* and *merged* a phrase quoted in the row occurs in the named file; for *removed* the named test exists. Today's file is kept for this as `tests/fixtures/agents-0.12.5.md`.
3. **The index**, both ways: every file a row names exists in the template; every file under `guides/` and each of the four manager skills has a row; each guide's first line is `Read when:` and equals its row.
4. **The tests that read the instructions' text**: about fifty places in sixteen test files (`news-radar`, `phase2`, `phase3`, `review-0.6.0`, `-0.6.1`, `-0.6.3`, `-0.6.5`, `-0.7.0`, `-0.8.0`, `setup`, `cli-manager`, `v0.10.0`, `v0.11.0`, `v0.11.3`, `v0.12.1`, `v0.12.2`): each follows its sentence to the file that now holds it. `docs/evidence/v0.13.0/test-changes.md` lists every one; none is deleted unless its sentence was removed for cause under B, and then the test that shows the engine refusing is named beside it.
5. **Red first** for C and D on an untouched 0.12.5; the size bound and the index tests fail there by construction and are named as such.
6. **Mutants**, each on its own copy: a boundary deleted from the new file; a guide's `Read when:` line changed without its row; a row naming a file that is gone; a guide not placed by `refresh`; a name printed by the engine that is not a template file; a moved sentence deleted from its guide.

## F. What a test cannot show, and how it is measured

Whether a manager works better with this file is a question for a live run, not for the suite. The build measures what can be measured: bytes read at the start of a session before and after (`AGENTS.md` + `CONSTRAINTS.md`; and line 13's four skills, which were read before a first plan), bytes per guide, the count of "never" before and after, and the table of E. The lead prepares the live comparison for the owner (the same small plan on the lab project `csvstat`, one manager on 0.12.5's instructions and one on 0.13.0's): which guides the manager opened and when, whether it went to the owner outside the four cases, whether a boundary was crossed. That comparison is not part of this build.

## Not in this version

No change to `CONSTRAINTS.md`. No change to the prompts sent to workers or to their forms (`prompts/*.md`). No new rule for the manager and no rule dropped. No change to delivery, the gate, the record or the relay beyond the names of C. `director-plan` and `director-setup` are not rewritten (28,595 bytes together; whether they should be shorter is a question for after the live comparison).

## Release

Version 0.13.0 everywhere the version lives; `docs/install/install-0.13.0.sh` replaces `install-0.12.5.sh` (the same steps; it already refreshes the managers named to it, so the guides arrive with it; a test shows a refreshed 0.12.5 folder has them); `docs/expertise/engine.json` (the furnishing of guides, the names the engine prints, the table and its test); `README.md` (what changed for the owner in plain sentences: what the manager reads at the start, what it reads later and when, that nothing in the rules changed); `templates/manager/README.md`; `docs/DESIGN-0.13.0.md` (the sibling table: every place the engine prints a next move, and whether it names a guide; the departures and the questions).

## Method

As for 0.12.5: the plan is followed; where the build must depart from it, the direction that changes less is taken and the departure is written with its reason. The sibling rule: every place that prints a next move is listed, not only the three of C. Full output of every run is saved (`/home/claude/scratch/logs/v0130/`): type check, `npm test`, `npm run test:property`, `npm run test:crash` (the engine's printing changes, so all of them). No test may reach a real host (the lab's `GIT_ALLOW_PROTOCOL`, its ssh script and its empty Git configuration stay as they are). Nothing is installed anywhere, no repository of the owner is touched, no Git remote is written to.
