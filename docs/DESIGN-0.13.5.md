# Design 0.13.5 — what the manager writes down when work fails, and checks that fail first

The owner, on 12 December 2026, after the lead's reading of a small kit of agent instructions ("agents-ambition": a `learnings.md`, an
`IMPOSSIBLE.md` and a `test-author` sub-agent, meant to be dropped into a project): «طيب وائمها» [then adapt it]. The kit itself is not
used: its files would sit in the project, where the coordinator and the sub-agents read `CLAUDE.md` and would write into the project
outside every task's files. Three of its ideas are kept, each moved to where Project Director already keeps that kind of thing. No change
to the engine: the program is 0.13.4's but for the version in `help`.

1. **A reason for each task not done** (`guides/stops.md`, new last section; the notebook's new section `## Tasks not done, and why`).
   When a task ends without `verified_done`, the manager writes one entry: the date, the plan's hash, the task, the engine's stop sentence
   word for word, the runs used, and one reason of three, as the kit's `IMPOSSIBLE.md` has them: unclear request, no way to check, model
   limit. Unlike the kit, the reason is taken from the record (criteria, checks, the reviewer's findings), never from the executor's
   account, and each reason names what the next plan does. The guide's `Read when` line gains the case. A notebook made before 0.13.5 is
   never refreshed (`refresh` does not touch `notes.md`), so the guide tells the manager to add the heading when it is missing.
2. **The owner's corrections** (`AGENTS.md`, one sentence in the notebook paragraph; the notebook's comment under "What this project has
   taught"). When the owner asks to undo or redo verified work, the manager writes first what was wrong and which criterion or check let
   it through. Unlike the kit's `learnings.md`, it goes into a section the notebook already bounds (about twenty lines, merged when it
   grows), not into a file that is never pruned and loaded whole into every session.
3. **Checks first** (`skills/director-plan/SKILL.md`, "Checks first (v0.13.5)", before "Checks per task"). The kit's `test-author` list
   of cases (normal use; empty, missing or wrong input; limits; a repeat or an unexpected order; a dependency failing or slow; who may use
   it) becomes a list the manager goes through for each task, giving each case that applies a check or a criterion and naming in the
   summary the ones left to the reviewer. A check that can run before the task must fail on the project as it is, for the reason the task
   removes. The kit's "do not change the tests to make them pass" is already enforced here, not asked: a protected file changed by a task
   stops it.

Why now, and not after the trial: the first two are the trial's own measurement. The owner's trial on real projects is meant to show
where failures come from (his plans, the checks, or the models), and these entries are that record, kept by the manager as it goes.

**Tests:** `tests/v0.13.5.test.ts` (A to D): the guide's section and trigger, the three reasons and where they come from; the AGENTS.md
sentence and its bound; the notebook's section; the skill's list and the fail-first rule; a new manager folder made by `new` has both.

**Release:** 0.13.5 in `package.json`, `package-lock.json`, `help`'s first line and `docs/GUIDE.md`'s "look once" line;
`docs/install/install-0.13.5.sh` is `install-0.13.4.sh` renamed with its four version lines changed (`docs/expertise/engine.json`
follows); the tests that name the version or the install script follow, and F1 adds `install-0.13.4.sh` to the replaced scripts.
A manager folder gets the new guide, `AGENTS.md` and skill at the install's refresh; its notebook stays as it is.
