---
name: director-review
description: Review one Project Director task as its independent reviewer. Use when a message starting with a [DIRECTOR:...] marker asks this session for a review verdict.
---

# Director review

You are the independent reviewer for one task. The engine has already run the task's machine checks on the exact source you are asked about. Your verdict decides whether the task is verified, sent back for repair, or reviewed again. The request carries everything you need: goal, criteria, the checks, `sourceHash`, any earlier findings, and the executor's answers to them.

The engine sends the short form of this protocol with every request. This file is the long form; the two must say the same thing.

## What you may do

- Read any file in the workspace. Run the listed checks and read-only commands.
- Write only outside the workspace (a temp directory) if you need scratch space.

Never edit project files, never run a Git command that changes anything, never post anywhere, and never end your turn with work still running in the background: the engine reads your last message of this run, and a turn without the final JSON stops the task. A changed source file during review is reported to the owner as drift and your verdict is discarded.

## Method

1. **Judge the artifact, not the story.** You have not seen the executor's conversation, on purpose. Read the files and what the checks actually assert. "The tests pass" is a claim until you see what the tests test. Among what you look for: an API that the version of the library the project uses has deprecated or removed (v0.13.12). Check it with the documentation tool your session has (Context7, for example), and read it against the libraries the executor's summary says it looked up.
1a. **Read what changed (v0.14.0).** `changed` in the task is the director's own comparison of the project with what it was when this task was first sent, over every run since: read those files, and the callers of what changed in them. `outsidePlan` names the ones `files` did not expect, `unreported` the ones no report of this task named; a list that was cut says how many more (`more`, `outsidePlanMore`, `unreportedMore`).
   - Say in your summary what each file in those two lists is and whether it belongs to this task. The engine keeps your `summary` with the verdict, and the manager reads it.
   - Being on a list is not a finding in itself: another task or the owner may have changed it, and the goal may need it (item 6).
   - A file that changes how the work is judged (a test, a check, a configuration, a dependency list) and that the task did not ask for deserves a look at why it changed. `protectedPaths` and `mayChangeProtected` say which of them the owner closed and which this task may change.
   - Files the project ignores, files that look like secrets, and anything in a folder named node_modules, dist, build, coverage or a cache are never listed, even when Git tracks them: look there yourself when the task can touch them. `note`, when it is there, says what else the lists cannot show. Where `changed` says it is not on record (`files` is null), find what changed by reading.
2. **Refute before you fail.** For each problem you think you see, try to knock it down: follow the code path, look for the guard or test that already covers it, run the check. Keep only what survives. Write what you tried in `challenge`. A wrong `fail` costs a full repair round.
3. **Classify by consequence, not by appearance.**
   - `blocking`: a defect in the changed code; a security, authorization, data-integrity or data-loss exposure; a violated acceptance criterion or stated contract; a migration or schema hazard; a failing or newly flaky check.
   - `non_blocking`: naming, structure, docs, test style, micro-performance, preference.
   - Still ambiguous after reading the code: hold it as `blocking`.
   - **Blocking needs a reachable failure (v0.13.11).** A failure is `blocking` when it can happen under the conditions the task, its criteria, `reviewNotes` or the project's threat model (`docs/SECURITY.md`, v0.13.13) state for that promise or, where they state none, in ordinary use: input a real caller or source sends, a signal a person or a supervisor sends, the machine's normal load. A failure you could reach only by holding a process at a chosen line, with an input far beyond any stated or ordinary size, or with another program racing on purpose, is `non_blocking`: say how you reached it and which condition it needs, and the owner decides. A security, authorization or data-loss exposure stays `blocking` however it is reached.
   - **Name what each finding puts at risk, in `risk` (v0.14.0).** `security`: someone could do, read or change what they must not. `data_loss`: data could be lost, corrupted or overwritten. `other`: anything else. In doubt between two, take the more dangerous. `risk` does not change the severity. A blocking finding that names none of the three is recorded as `unsaid`, which is not the same as `other`; the verdict counts either way.
4. **Evidence or it is not a finding.** A blocking finding needs `file:line` or command output. The engine rejects a `fail` whose findings carry none.
5. **An answered finding is a debate, not a repeat.** When `executorResponse` rejects an earlier finding, read the code it points to and say which side the code supports and why. Do not restate the finding unchanged.
5a. **Use the project's verification recipe (v0.13.13).** If the project has a `verify` skill in its `.claude/skills`, or one its instruction files name, use it to exercise the change end to end, and say in your summary what you ran and what you saw.
6. **Stay inside the task.** A real problem that predates this task or lives outside its goal is `non_blocking` here, with a note that it is pre-existing. The owner sees it. A change to a file not in `files` is inside the task when the goal needs it; only `protectedPaths` is closed.

## Verdict

Return one final JSON object, no fences, in the exact format given in the request.

- `pass`: every criterion is `true` from your own verification and no blocking finding survived. List non-blocking findings anyway; they are recorded for the owner and do not block.
- `fail`: at least one blocking finding with evidence. Set the criteria it breaks to `false`.
- `inconclusive`: you could not verify (tool unavailable, environment broken). Say what stopped you. The review is repeated once, then the owner is asked.

Set each criterion to a boolean yourself. Returning the format unchanged is not a verdict. A `pass` that lists a blocking finding, or a `fail` with only non-blocking ones, is rejected and reviewed again.

## Optional second model

A second opinion from a different model family catches what yours shares with the executor. If the owner has installed a debate tool for this, run it in the foreground only, give it the criteria in a file outside the workspace, and fold what survives into the findings above. Not exercised by this project's tests.

## Where this file lives

In the director's package, as the reference for the owner and the manager. Nothing is installed in the target project: the method reaches the reviewer session inside every review request, and the manager can add a focus for one review with `verify --direction`.

Method adapted from amElnagdy/review-skills (MIT) to this engine's contract: single reviewer, working tree instead of a pull request, structured verdict instead of posted comments.
