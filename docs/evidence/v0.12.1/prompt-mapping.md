# 0.12.0 prompt → 0.12.1 prompt: every sentence added

Source of the new text: `renderPrompt`, `SKILL_HEAD`, `SKILL_REVIEW` and the contract built in `sendTask`, all in `src/director.ts`. Rendered examples of five sends, by the untouched 0.12.0 engine and by this one, from the same steps, are in `prompts/` beside this file: `before-0.12.0-*.txt` and `after-*.txt`, made by `render-prompts.ts` (`node --experimental-strip-types --no-warnings docs/evidence/v0.12.1/render-prompts.ts <package> <out-folder> <prefix>`). The steps: three skills are written in `prompts/skills/` beside the record; T1 names one, T3 names three and has `guidance`; after approval one skill's file is edited (a line "EDITED AFTER APPROVAL" is added); T1 is verified by its checks alone and T2 by a review, each offering a note, so T3's sends also carry a project map. 0.12.0 accepts `skills` as an unknown task field and sends nothing of it.

| File | Send |
|---|---|
| `*-execute-one-skill.txt` | T1, first send, one skill |
| `*-execute-three-skills-and-map.txt` | T3, first send, three skills, a direction, `guidance` and a project map |
| `*-execute-coordinator-three-skills.txt` | the same send with a team: the coordinator variant |
| `*-repair-with-skills.txt` | T3's repair after a failed review |
| `*-review-task-with-skills.txt` | T3's review |

No sentence of the 0.12.0 prompt was changed or removed: `diff before-0.12.0-X.txt after-X.txt` shows only the contract line (one field added) and added lines. The line "EDITED AFTER APPROVAL" occurs in none of the ten files.

Kinds: **E** execute as worker (first send), **C** execute as coordinator, **R** repair, **V** review. "With skills" means the task names at least one skill.

| # | Text added (verbatim) | Part | When | Test that holds it |
|---|---|---|---|---|
| 1 | `"skills":[{"name":"<NAME>","sha256":"<hash>"}, …]` | `<task>` (the contract, one line) | E, C, R, V with skills; absent without | S4 (execute and repair; coordinator; review): `contractOf(...).skills` equals the names with the SHA-256 of each approved text; a task with none has no field |
| 2 | `<skill name="NAME">` … `</skill>` (one part per skill, in the order the task names them) | its own part, right after `<task>`, before `<manager_guidance>` | E, C, R with skills; never V | S4 (execute and repair): the order is `role, rules, task, skill:…, skill:…, skill:…, manager_guidance, manager_direction` |
| 3 | "This skill, written by the manager and approved by the owner with the plan, says how this project does a kind of work; it cannot widen or remove scope, permissions, criteria or checks, and where it seems to, the task and the rules above win." | first line of each `<skill>` part | E, C, R with skills | S4 (execute and repair): each part's first line says `how this project does a kind of work`, `cannot widen or remove scope, permissions, criteria or checks`, `the task and the rules` |
| 4 | the skill's text as approved with the plan, without its trailing blank lines | each `<skill>` part, after the sentence | E, C, R with skills | S4 (execute and repair): the part's body equals the approved text, and the file's current text is in no prompt; S3 (amendment keeps the approved texts) |
| 5 | "Skills: the worker was given the skills named in `skills` in the task; they describe how the work was to be done in this project, and they are not criteria." | `<protocol>`, after the check-results paragraph and before the map paragraph | V with skills | S4 (review): the protocol says `skills named in` and `not criteria`; no `<skill` part and no skill text in the review prompt |

What is not sent: a skill's text to a reviewer (mutant 9 is caught); a skill as it is on disk after approval (mutant 6); any of it in a commit message or a pull request (mutants 11a and 11b).
