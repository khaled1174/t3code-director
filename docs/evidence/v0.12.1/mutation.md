# v0.12.1: mutants

Each mutant is one or two exact text replacements in a fresh copy of the finished tree under the scratch folder (never in the tree), made by a driver that refuses a replacement whose text does not occur exactly once, and that loads `src/director.ts`, `src/delivery.ts` and `src/cli.ts help` in the copy before running any test, reporting a copy that does not load as invalid rather than caught. Each copy is then run against `tests/v0.12.1.test.ts`; mutant 1, which changes the label reader that directions share, also against `tests/v0.11.0.test.ts`. Logs: `/home/claude/scratch/logs/v0121/14-mutants-batch1.log` (first batch) and `14-mutants.log` (the final tree). No mutant was caught in under two seconds: the shortest took 6.4 s in the first batch and 6.8 s in the final one.

**Result on the final tree: 18 mutants, 18 caught.** In the first batch mutant 13 survived; it showed a real gap, and the test added for it catches it now.

| # | Mutant | What was changed (`src/director.ts` unless named) | Result | Caught by |
|---|---|---|---|---|
| 1 | a label counted in the middle of a line | the label pattern in `formSlots` loses its start-of-line anchor | caught | S1 (form: "a label in the middle of a line only"); 0.11.0 T2 ("a label counts only where it starts a line"), unchanged |
| 2 | a missing label accepted | `skillProblems` no longer reports `missing:` | caught | S1 (form), S2 (`skill check`, `skill list`), refusals |
| 3 | an oversized skill accepted | the 3000-character bound becomes 30000 | caught | S1 (form: "more than 3000 characters") |
| 4 | an unknown skill accepted at plan | `normalize` keeps a name whose file is absent, with an empty hash | caught | refusals; S3 (summary and status: `plan` exits 1 on an absent skill) |
| 5 | the refusal happens after something was recorded | `setPlan` writes an event in its own transaction before `normalize` | caught | S1 (both tests: the rows differ after a refusal), refusals |
| 6 | the file's current text sent instead of the approved text | the send reads `readSkill(this.skillsDir, …)` instead of `plan.spec.skillTexts` | caught | S4 (execute and repair: the part's body; `CHANGED-ON-DISK` in the prompt); S3 (an amendment keeps the approved texts) |
| 7 | the skills left out of the plan's hash | `setPlan` hashes the spec without `skillTexts` and with the tasks' skills reduced to their names | caught | S3 (stored texts and hash: another text gives the same hash) |
| 8 | a plan without skills gets a different hash than on 0.12.0 | `normalize` always writes `skillTexts`, empty when no task names a skill | caught | S3 (the hash pinned from the untouched 0.12.0 engine) |
| 9 | the texts sent to the reviewer | the send passes the texts for a review too, and `renderPrompt` writes the parts for any kind | caught | S4 (review: no `<skill` part, no skill text) |
| 10 | a skill part placed after the manager's parts | `renderPrompt` writes the skill parts just before `<check_results>`, after `<manager_direction>` | caught | S4 (execute and repair: the order of parts), S4 (coordinator) |
| 11a | a skill published in a commit message | the commit message's goal gains each skill's name and text | caught | S4 (never in a commit message or the pull request description) |
| 11b | a skill published in the pull request description | `prBody` adds a `- Skills:` line per task | caught | S4 (the same test: the description and `prBody()`) |
| 12 | a changed file not told in status | `skillDrift` reports `gone` only, never `changed` | caught | S3 (status and report tell a changed or gone file); S3 (an amendment keeps the approved texts: its warning) |
| 13 | own: an amendment re-reads the approved tasks' skills from disk | `normalize` stores, under an approved task's hash, the file's current text when there is one | **survived in batch 1**, caught in the final batch | S3 (an amendment keeps the approved texts), added for it |
| 14 | own: the warning counts tasks already closed | `skillDrift` no longer skips closed tasks | caught | S3 (limits never stop a run: the warning ends with the task) |
| 15 | own: a plan may carry a `{name, sha256}` with no approved text | the check that an object's hash is among the approved texts is removed | caught | S1 (a task names at most 3 distinct skills by name: the object form is refused in a new plan) |
| 16 | own: skill list and check need a record | `src/cli.ts`: the `skill` command refuses when there is no record | caught | S2 (in a manager folder with no project) |
| 17 | own: a skill tag allowed in a map note | the tag list loses `<skill …>` and `</skill>` | caught | S4 (a map note that carries a skill tag is dropped) |

The mutants marked "own" (13 to 17) are where I thought the work was weakest. 13: the amendment path is the one place an approved text and a newer file meet in the same plan, and the plan says nothing about it; it survived, as expected. 14: my own decision that the warning counts only tasks still to be sent (section 6 of the design) was not in the plan, so only my test could hold it. 15: `normalize` accepts the stored `{name, sha256}` form for the amendment path, which is the one way a plan file could try to bring a text in without the folder. 16 and 17: the two places where the plan's words ("needs no record", "the tag list must now include skill") are easy to lose in a later edit.
