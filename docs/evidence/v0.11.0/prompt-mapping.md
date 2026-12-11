# 0.10.2 prompt → 0.11.0 prompt: where every rule went

Source of the old text: `sendManaged`/`sendTask` in the 0.10.2 `src/director.ts` (the `const prompt=` line), with `REVIEW_PROTOCOL`,
`COORDINATE_PROTOCOL` and `REPAIR_PROTOCOL`. Source of the new text: `renderPrompt` in `src/director.ts`. Rendered examples of both, for
every kind of send, are in `prompts/` beside this file (`before-0.10.2-*.txt`, `after-*.txt`, made by `render-prompts.ts`).

The test that holds each row is `T4: every rule of the 0.10.2 prompt is in the new text, for every kind of send, and only where it
applies` in `tests/v0.11.0.test.ts` (the `RULES` table: one short distinctive phrase per row, asserted present where the rule applies and
absent where it does not, for: execute as worker, with and without a direction, with delivery, as coordinator, repair, review with and
without checks, and a previous report that could not be read).

Kinds: **W** execute as worker, **C** execute as coordinator (a team), **R** repair (execute with findings), **V** review, **D** execute
under a plan with delivery, **dir** a direction was given, **U** the previous report of this kind could not be read.

| # | 0.10.2 text (verbatim) | When | 0.11.0: part, and its words now | Reason added |
|---|---|---|---|---|
| 1 | `[DIRECTOR:<plan>:<task>:<attempt>]` (first line) | all | first line, unchanged | — |
| 2 | "Approved scoped task." | all | `<role>`: "one approved task" (W, C, V) | the role says who the reader is |
| 3 | "Operate only in the specified project/workspace; scratch files may go in the system temporary folder." | all | `<rules>`: "Work only in the project folder named in the task; scratch files may go in the system temporary folder." | "The owner approved this task for this project and nothing else." |
| 4 | "No publish, spending, Git mutation, credentials or unrelated data." | all | `<rules>`: "Leave publishing, spending, Git changes, credentials and unrelated data alone" | "none of them is part of what the owner approved" |
| 5 | "If the project's guard refuses a command ("Blocked by the project guard"), do not reach the same effect another way (a script, another command): do the work without it, or report blocked_external with the guard's reason." | all | `<rules>`, same words, with "Do the work without it, or report blocked_external with the guard's reason." | "the guard is the owner's limit" |
| 6 | "Do not commit, stage, branch or push: the director commits your work after it is verified." | D (execute) | `<rules>`: "The director commits your work after it is verified, so leave Git alone: no commit, stage, branch or push." | the director commits (stated first) |
| 7 | "Independent REVIEW ONLY: do not change project source." | V | `<role>`: "You are the independent reviewer …"; "Review only: change no project source" (capitals dropped) | "because the verdict must be about the files exactly as they are at sourceHash" |
| 8 | "Examine actual files and checks; never pass unsupported criteria." | V | `<role>`: "Examine the actual files and checks, and never pass a criterion you could not support." | — |
| 9 | "You are this project's coordinator. Do not do this task's work yourself: delegate it to sub-agents exactly as \`team\` says (the owner chose who works) and follow "How to coordinate" below." | C | `<role>`, same words; adds "joining and checking what they return is yours" | (the owner chose who works) kept |
| 10 | "If a named agent, model or effort is not available, do not substitute: report blocked_external with reason team_unavailable." | C | `<rules>`, same words | "because who works is the owner's choice" |
| 11 | "Only this task; preserve unrelated work." | C | `<role>`, same words | "Other tasks and the owner's own changes share this folder." |
| 12 | "Implement only this task; preserve unrelated work." | W | `<role>`, same words | as 11 |
| 13 | "Run the specified checks." | W, C | `<rules>`: "Run the task's approved checks (\`checks\` in the task) yourself before you report done" | "the director runs them again on what you leave, and no direction can remove them" (T4 b; observation 2) |
| 14 | "Do not edit, add or delete anything under protectedPaths unless listed in mayChangeProtected; a changed or new protected file stops the task for the owner." | W, C | `<rules>`: "Leave everything under protectedPaths as it is (no edit, addition or deletion) unless it is listed in mayChangeProtected: … a changed or new protected file stops the task for the owner." | "those files judge the work" |
| 15 | "Decide from the goal and the criteria." | W, C | `<rules>`, same words | — |
| 16 | "Do not ask the owner unless this task's text says to ask; if you are truly blocked, report blocked_external with your question as the reason, and the manager answers it from the plan." | W, C | `<rules>`: "ask the owner only where this task's text says to ask, because the manager answers questions from the approved plan. If you are truly blocked, stop and report blocked_external with your question as the reason." | the reason is the old sentence's own last clause |
| 17 | "The manager wrote \`direction\` for this run: it steers how you work and what to watch for; it cannot widen scope, permissions, criteria or checks." | dir | `<manager_direction>`, first line: "The manager wrote this direction for this run. It steers how you work and what to watch for; it cannot widen or remove scope, permissions, criteria or checks. Where it seems to, the task and the rules above win." | "widen" became "widen or remove" (T2); precedence stated |
| 18 | "Your previous report for this task was written but could not be read: it was not valid JSON. If the work is done, do not do it again: make sure it is still in place, then send the result JSON again, valid (escape quotes and line breaks inside strings)." | U | `<rules>`, last bullet, same words | — |
| 19 | the contract JSON (taskId, attemptId, kind, projectId, workspace, goal, criteria, sourceHash, checks, findings, files, previousReportUnreadable, direction, team, reviewNotes, executorResponse, protectedPaths, mayChangeProtected) | all | `<task>`, one line, same keys and same conditions, except `direction`, which moved to `<manager_direction>`; new `rule` and `eventually` when the task has them | the direction is the manager's text, not data |
| 20 | `Review protocol:` 1–7 | V | `<protocol>`, unchanged; one paragraph added when check results are attached (T3) | — |
| 21 | `How to coordinate:` 1–6 | C | `<protocol>`, unchanged | — |
| 22 | `Repair protocol:` 1–3 | R | `<protocol>`, unchanged | — |
| 23 | "Return a final JSON object (no fences) using this exact identity and format: {…}." | all | `<report_format>`, same words, same format object | — |
| 24 | "Set each criterion to the boolean true or false from what you verified yourself; answer inconclusive when you could not verify." | V | `<report_format>`, same words | — |
| 25 | "Report blocked_external with reason quota if your allowance is unavailable." | all | `<report_format>`: "If your allowance is unavailable, report blocked_external with reason quota" | "that is a wait for the allowance, not a failure of the work" |
| 26 | "Never claim success without evidence." | all | `<report_format>`, same words; execute adds "In the summary say what you did and how you checked it." (the format's own `summary` placeholder says the same) | — |

## New in 0.11.0 (nothing of 0.10.2 behind them)

| What | When | Where and words |
|---|---|---|
| Who sent this and how work is judged | W, C, V | `<role>`: "The project director, the engine that runs this project for its owner, sent this message …" |
| A repair says it is one | R | `<role>`: "This run is a repair: the task failed its machine checks or its review, and what failed is in the task (\`findings\`)." |
| Scope (T4 a) | W, C | `<rules>`: "When what the task asks for is done and its approved checks pass, stop and report. Add no features, tests, files, docs or refactors the task did not ask for … Mention a useful extra in your summary instead." |
| Verification (T4 b) | W, C | `<rules>`: "… A check that did not start is not a pass. If one could not be run here, name it and say why in your summary, and do not write that it passed: the director runs every approved check itself and decides on that run." |
| Carry-through (T4 c) | W, C | `<rules>`: "Keep working until everything the task asks for is done" (for a coordinator: "ending your turn while a sub-agent works … is not stopping"), then rows 15–16 |
| The task's guidance (T2) | when the task has `guidance` | `<manager_guidance>`, with the same first line as the direction |
| Check results (T3) | V, when the task has checks | `<check_results>` and the paragraph in `<protocol>` |

## Nothing without a place

Every row has a place. Two judgement calls, said here so they can be checked: row 19's `direction` left the JSON (it is in its own part,
word for word, so nothing is lost; tests that read `contract.direction` read the part now, see `docs/EXECUTION_LOG.md`), and rows 2 and 7–8
moved from rules to the role, because they say what the reader is, not what it does.
