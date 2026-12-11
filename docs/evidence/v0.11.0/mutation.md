# Mutation pass (0.11.0)

Each mutant is one change to a copy of the package (`/home/claude/work/mut0110/pd`), run against `tests/v0.11.0.test.ts` alone. The
script is `/home/claude/scratch/logs/v0110/mutants/mutate.py`; each run's full output is `mutant-<id>.log` beside it.

| Id | Mutant | Result | Killed by |
|---|---|---|---|
| M1 | form check skipped | killed | T2: the first form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the repair form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the review form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty (+2 more) |
| M2 | wrong form chosen: repair and first swapped | killed | T2: the first form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the repair form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the form is chosen from the state: first, repair after failed checks, repair after review findings, review, answer after a question (+4 more) |
| M3 | refusal after recording instead of before | killed | T2: the first form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the repair form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the review form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty (+2 more) |
| M4 | guidance leaks into the commit message | killed | T2: guidance is never in a commit message or the pull request body; rule and eventually are in the body next to their task |
| M5 | guidance leaks into the pull request body | killed | T2: guidance is never in a commit message or the pull request body; rule and eventually are in the body next to their task |
| M6 | the fields change the hash of a plan without them | killed | T2: a plan without the fields hashes exactly as on 0.10.2; with them it is another plan |
| M7 | rule warning inverted | killed | T2: the summary warns once for every task without a rule; not when all have one, and the guard task does not cause it |
| M8 | check results from another evidence of the task (the first one) | killed | T3: the results are those of this source hash: a failed run before the repair is not attached; evidence about another hash stops the review |
| M9 | results about another source hash are not refused | killed | T3: the results are those of this source hash: a failed run before the repair is not attached; evidence about another hash stops the review |
| M10 | unbounded results | killed | T3: the review carries the director's own results on this source hash: id, argv, exit, timeout, ms and the end of the output; T3: bounded in total with many loud checks: every check named, each share capped |
| M11 | results attached to a task with no checks | killed | T3: a task with no checks gets no results and no word about attached results |
| M12 | a rule dropped from the review text (examine the actual files) | killed | T4: every rule of the 0.10.2 prompt is in the new text, for every kind of send, and only where it applies |
| M13 | email address printed | killed | small: preflight (pr, github.com) warns when user.email is not GitHub's no-reply address, and never prints the address |
| M14 | a question leaves no mark (answer never chosen) | killed | T2: the answer form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the form is chosen from the state: first, repair after failed checks, repair after review findings, review, answer after a question |
| M15 | the question mark is not cleared at the send | killed | T2: the form is chosen from the state: first, repair after failed checks, repair after review findings, review, answer after a question |
| M16 | quota counted as a question | killed | T2: the form is chosen from the state: first, repair after failed checks, repair after review findings, review, answer after a question |
| M17 | an empty slot is accepted | killed | T2: the first form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the repair form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty; T2: the review form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty (+1 more) |
| M18 | direction can still remove checks (old wording) | killed | T2: guidance reaches the coordinator and the reviewer in its own part; rule and eventually are in the task contract; T4: every rule of the 0.10.2 prompt is in the new text, for every kind of send, and only where it applies |
| M19 | GH007 remedy added to every push failure | killed | small: a push refused with GH007 keeps the literal text and adds the remedy; another refusal does not |
| M20 | remote shown in branch mode again | killed | small: deliver --status shows no remote in branch mode; pr mode still names it |
| M21 | refresh does not keep a changed template | killed | T1: new and refresh copy the five templates into the manager folder; a changed one is kept as .before-refresh |
| M22 | the guard task without its rule answer | killed | T2: the summary warns once for every task without a rule; not when all have one, and the guard task does not cause it |
| M23 | guidance not sent to the reviewer | killed | T2: guidance reaches the coordinator and the reviewer in its own part; rule and eventually are in the task contract |
| M24 | verification rule dropped from execute | killed | T4: every rule of the 0.10.2 prompt is in the new text, for every kind of send, and only where it applies |
| M25 | rule and eventually missing from the PR body | killed | T2: guidance is never in a commit message or the pull request body; rule and eventually are in the body next to their task |
| M26 | email warning a problem (refuses approval) instead of a warning | killed | small: preflight (pr, github.com) warns when user.email is not GitHub's no-reply address, and never prints the address |

26 of 26 killed; none survived.
