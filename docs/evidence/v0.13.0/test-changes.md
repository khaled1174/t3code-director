# v0.13.0: changed assertions of earlier tests

The manager's method moved out of `templates/manager/AGENTS.md` into `templates/manager/guides/{start,team,stops,map-and-skills}.md` and the merged `skills/director-run/SKILL.md` (`docs/PLAN-0.13.0.md`, B; every line's fate in `rules.md`). Each assertion that read a sentence in `AGENTS.md` now reads it in the file that holds it. No assertion was deleted and none was loosened: where a sentence has one home now, the assertion names that home; where an assertion said a sentence is *not* in the instructions, it now says so of `AGENTS.md` and of the file that took the neighbouring text. No sentence was removed for cause (B) in a way a test read: the three removals of `rules.md` (lines 51, 55 and 98 of 0.12.5) were read by no test, and each names the test that shows the engine refusing.

Besides the sentences, three kinds of change: the version (0.12.5 to 0.13.0, as at every release), one count that one home changed, and checks that were extended to the guides (stronger, listed for completeness).

## The sentences, followed to their home

| Test file | Test | Assertion (0.12.5) | Now | Why |
|---|---|---|---|---|
| `tests/news-radar.test.ts` | items 27 to 33 in the words the manager reads | `agents` does not match "It does not do the work itself…"; matches "without sub-agents it does each task's work itself", "**Sub-agents:** optional.", "team --no-subagents --owner-said", "Never write "none" as the sub-agents text" | the same, in `guides/start.md` (the negative one in `AGENTS.md` and `guides/start.md`) | step 2 and 5 of starting moved (rules.md lines 43, 44, 51) |
| same | same | `agents` matches "`accept` exists for three things…" | `guides/stops.md` | line 147, the non-boundary part, moved |
| same | same | `agents` matches "Leave `maxRuns` out of the plan file" | `guides/start.md` | line 56: the boundary ("A limit that can stop the work is the owner's decision…") stays in `AGENTS.md` and is still asserted there; the method moved |
| same | same | `AGENTS.md` and `director-run` each have exactly one `--direction "` (the warning) | `AGENTS.md` exactly one; `director-run` and each guide none; `director-run` still has `--direction-file` and "Always pass it with `--direction-file`" | the warning is a boundary with one home, `AGENTS.md` (line 87); the skill's copy of it was the same rule twice (rules.md, second table) |
| same | same | `agents`: not "candidate project skill: say so to the owner"; "candidate project skill: write it in `notes.md`", "Do not ask the owner whether to do this", "This is a report, not a question" | `director-run` (the negative in both) | lines 100 and 101 moved to the run skill |
| `tests/phase2.test.ts` | v0.5.1 in the words the manager reads | `agents`: "the assessment goes into the plan file as `readiness`", "list the files it touches in its `files` field" | `guides/start.md` | lines 54, 55 moved |
| same | same | `agents`: "The brief also shows `reportCheck`", "it is never a failure by itself" | `director-run` | line 94 moved |
| same | same | `agents`: "a commit or a branch change made during a task (`git_changed`)" | `guides/stops.md`, and `AGENTS.md` names `guides/stops.md` | line 154 moved |
| `tests/phase3.test.ts` | v0.6.0 in the words the manager reads | `agents`: "**Adding tasks is different:**", "`./director amend --file <file>`", "it is applied between runs, never while one is in flight" | `guides/start.md` ("You never amend on your own judgement" stays asserted in `AGENTS.md`) | line 151: the procedure moved, the boundary kept |
| same | same | `agents`: "print `notCovered`" | `guides/team.md` | line 79 moved |
| `tests/review-0.6.0.test.ts` | v0.6.1 in the words the manager reads | `agents`: "`./director team --task T1 --no-subagents …` makes the coordinator do that task itself"; "Who works is chosen per plan"; "`subagents_unknown` means the record could not prove that"; "a sub-agent session it could not read" | `guides/start.md`; `guides/team.md`; `guides/stops.md` (twice); and `AGENTS.md` names `guides/stops.md` | lines 51, 52, 91 moved |
| `tests/review-0.6.1.test.ts` | team, command line: plan says what was not carried over, so the manager asks instead of assuming | `AGENTS.md`: "Who works is chosen per plan" | `guides/team.md` | line 52 moved |
| `tests/review-0.6.3.test.ts` | texts: the coordinator is told to list its sub-agents… | `agents`: "A report's empty list and a report with no list are judged alike"; "tasks added to the finished plan with `amend` are sent with the team that plan had" | `guides/stops.md`; `guides/team.md`; and `AGENTS.md` names `guides/team.md` | lines 91, 52 moved |
| `tests/review-0.6.5.test.ts` | texts: the manager is told what the gate does… | `agents`: "Before a run is taken as over…", "that needs the whole history…", "`subagents_unknown` means…", "recorded as the owner's decision, not as T3's proof…", "(`askingIn`, and the `next` line, name it)" | `guides/stops.md` ("the record refuses it too (`retry`, `dispatch` and `resolve` …)" stays asserted in `AGENTS.md`) | lines 90, 91, 133 moved; line 92's boundary kept |
| `tests/review-0.7.0.test.ts` | A: the owner's constraints are one short file… | `agents` does not match six sentences that were removed in 0.7.0 | `AGENTS.md`, each guide and `director-run` do not match them | the gone sentences must not come back in the files that took the text |
| same | same | `agents`: "A choice the record already holds for this plan (`./director team`) is not asked again"; "A task stopped `blocked_external` with a question as its reason is a worker asking you. Answer it from the plan" | `guides/start.md`; `guides/stops.md` | lines 42, 158 moved |
| same | same | no manager text makes a temporary file a reason to stop (AGENTS, tool-docs, CONSTRAINTS, five skills) | the same list and the four guides | the guides are manager texts |
| `tests/review-0.8.0.test.ts` | 5: the next step the tool prints agrees with CONSTRAINTS.md point 10… | `agents`: "If the plan already answers the question, give them that answer with the session" | `guides/stops.md`, and `AGENTS.md` names `guides/stops.md` | line 155 moved |
| `tests/v0.10.0.test.ts` | D11 (red): CONSTRAINTS.md names the one exception… | `AGENTS.md` matches `./director deliver` | `guides/stops.md` matches it; `AGENTS.md` matches "You never run git or gh yourself" | line 100: the delivery stop moved to the stops guide, the boundary kept |
| `tests/v0.11.0.test.ts` | docs: the run skill and AGENTS.md point the loop at the forms… | `director-run` and `AGENTS.md` each name the four direction forms, "attaches the check results", "never paste" | `director-run` as before; `AGENTS.md`'s index row names `.claude/skills/director-run/SKILL.md` for "the loop per task: send …" | the loop has one home (lines 87 to 97 moved or merged into the skill); the run skill held all of it already |
| `tests/v0.12.1.test.ts` | S5: AGENTS.md, tool-docs.md and the director-plan skill say what a manager must know about skills | `agents`: `prompts/skills/`, "skill check", "amend", "Which kind of skill", "director-setup" | `guides/map-and-skills.md`; and `AGENTS.md`'s index row names it for "the skills for the agents in `prompts/skills/`" | lines 115 to 125 moved |
| `tests/setup.test.ts` | what the live plans taught is in the manager's instructions… | `agents`: "write one line in `notes.md` (the task, and" twice; "6. **Lessons of the plan.**"; "A different finding on the same criterion"; "Waiting inside the turn also works"; "gives up after 45 seconds"; not "Never direct the coordinator to wait inside its turn" | `director-run` (the negative in `AGENTS.md` and `director-run`); "You never write the skill into the project yourself", "Offer the owner those and no other", "answer first and act after" stay asserted in `AGENTS.md` | lines 89, 96, 97, 99, 101 moved |

## Extended to the guides (stronger)

| Test file | Test | Change |
|---|---|---|
| `tests/setup.test.ts` | the manager is told to read only files that exist and to run only commands that exist | the four guides of the manager folder are read too: every file they name (now also `guides/*.md` names) exists in the folder, and every `./director X` in their code spans is a command of the CLI |

## The version

`tests/news-radar.test.ts`, `tests/phase3.test.ts`, `tests/v0.10.0.test.ts` (the help line `v0.13.0`); `tests/v0.11.0.test.ts` (package.json, the help line, `install-0.13.0.sh` and its `TARGET`); `tests/review-0.7.0.test.ts`, `tests/publish-clean.test.ts` (`install-0.13.0.sh`); `tests/v0.11.3.test.ts` (`install-0.13.0.sh`, and `install-0.12.5.sh` added to the scripts that must be gone).

## Type only

`tests/news-radar.test.ts`: the list of (name, text, count) is typed `[string, string, number][]` so the type check passes; no behaviour.
