# Plan v0.10.0 — Delivery: a branch and a pull request (PR) that the engine opens

**The owner's request (6 December 2026):** «القصد انه المدير يعرف يوجه بالتعديلات ويخلي المنسق يفتح pr وماتصير المشاكل هذه» [the point is that the manager knows how to direct the changes and lets the coordinator open a PR, so these problems do not happen], then «حط خطة تفصيلية وبعده قم بتفويض اوبوس للتنفيذ» [put together a detailed plan, then delegate the execution to Opus].

## The decision the plan is built on

The owner did not choose between the two routes. Route **A** (the recommended one) was taken, and it is easy to reverse because it is an optional field in the plan:

| | A — the engine `./director` runs Git | B — the coordinator runs Git through openings in the guard |
|---|---|---|
| The guard | Stays closed to agents as it is | Opened for push and commit commands |
| Who decides when the work is committed | The engine, after the checks and the review pass | The agent, by its own judgement |
| Works with Codex | Yes (it does not depend on the agent) | The guard does not cover Codex at all |
| The risk | The engine writes to `.git` | An agent with push permission |

**What changes in the constraints (by the owner's decision, when the owner approves a plan that has `delivery`):**

- "The manager does not write to the project" stays, with one exception: the engine writes to `.git` only (a new branch and commits on it). It does not touch the working files.
- "No Git push without the owner's decision" stays, and the decision is now taken once, with the approval of the plan, and appears in its summary as an explicit decision line.
- Agents (the coordinator, the reviewer, and the manager itself) never execute Git. No change.

## Items

| # | Item | What is built | Acceptance |
|---|---|---|---|
| D1 | `delivery` field in the plan | `delivery: { mode: "branch" \| "pr", base?, branch?, remote?, draft? }`. Its absence = today's behaviour, with no Git at all. It is part of the plan hash. | A plan without the field changes nothing (all current tests pass without modification) |
| D2 | Decision line in the summary | `DECISION for the owner` says: a given branch is opened from a given base, each task's work is committed after verification, and in `pr` mode the branch is pushed and a pull request is opened (the work leaves the machine). | The summary text is tested |
| D3 | Check before starting | On submission, a warning; on approval, a rejection; at the first send, a stop. The folder must be a repository with at least one commit, clean, with a Git identity present, a valid branch name that is not the base, and the remote repository present (`pr` mode). | Tests for every rejection case |
| D4 | The branch | It is created at the first send. `pr` mode: the base is fetched from the remote and the branch starts from `<remote>/<base>`. `branch` mode: from the local base, with no network. The default name is `director/<title>-<first 8 of the hash>`. | The base never moves (tested) |
| D5 | Commit per task | When a task becomes `verified_done` or `accepted`, the engine commits its changes in one commit: a message with the task number, its goal, the number of checks and the type of review, and the trailers `Director-Plan` and `Director-Task`. A task with no changes: no commit. | One commit per task, not repeated after an interruption (tested with a restart) |
| D6 | Clean tree before every send | A task is not sent while the tree holds changes of another task that are not yet settled. This is a wait, not a stop. The engine never discards work: no `reset`, no `stash`, and no `checkout` on files. | Property test: no commit combines the work of two tasks |
| D7 | What is not committed | A file that looks like a secret (`.env`, keys, `*.pem` …) among the changes stops the delivery for the owner and is not committed. `.gitignore` is respected. Repository hooks (pre-commit) run and are not bypassed. | Tested samples |
| D8 | Push and pull request | When the plan completes in `pr` mode: `git push -u` (never with force), then `gh pr create`, and its description is the manager's report (for each task: the commit, the checks, the review, and the reviewer's non-blocking notes. The owner's words at `accept` are not published: they stay in the manager's record). Without `gh`: the branch is pushed and the owner is given the compare link. An existing pull request for the branch is used and not duplicated. | A local remote repository and a fake `gh` in the test |
| D9 | Failure does not spoil the plan | A failure of the push, the request or the commit does not reverse the plan's completion. `delivery_blocked` is recorded with its exact reason, and the owner is told. A new command, `./director deliver`, retries and shows the status, and running it again does no harm. | Test: a failure, then a success, with no repeated commit or duplicate request |
| D10 | The `git_changed` stop stays | If HEAD or the branch changes by a hand other than the engine's (an agent committed, or someone switched the branch), it stops as it does today. The engine's own commits do not count as a change. | The existing test passes, and a new test for a foreign commit |
| D11 | Texts | Points 2 and 7 in `CONSTRAINTS.md`, `tool-docs.md`, and the planning skill (it asks the owner once at setup: no delivery / branch / pull request, and records the answer without asking again), and the coordinator's text (no Git; the engine commits). `refresh` updates the constraints file if it has not been edited. | Text + test for `refresh` |
| V1 | Duration of each check | The run time of each check is recorded and shown in the report (for each task and for the plan). | Tested |
| V2 | Repeated-check warning | The summary warns when the same check repeats in 3 tasks or more: "If this is the full suite, put it in the last task, and each task gets its own narrow check." A warning, not a rejection. | Tested |
| V3 | Planning and setup text | A narrow check for each task on what it changed, and the full suite once, in the last task (the one that comes before the request is opened). At setup, the time of the full verification is measured and written to `notes.md`. | Text |
| R | Release | 0.10.0: the numbers, `docs/install/install-0.10.0.sh`, the execution log, README. Two patches: from 0.9.0 and from 0.9.1. | A full install rehearsal (on a copy) |

## What is not built, and why

- **The merge itself:** stays with the owner. The manager opens the request and does not merge it.
- **Openings in the guard for agents:** not needed with route A.
- **A work branch per task, or worktrees:** one request for the plan with a commit per task is enough, and simpler.
- **A separate check gate before the push:** the last task carries the full suite, and it has the existing repair loop. No new mechanism.
- **Switching the branch back after completion, or deleting branches:** the folder stays on the delivery branch. The next plan starts from `<remote>/<base>`, so nothing accumulates.
- **Non-GitHub platforms for opening the request:** the push works with any remote repository, and opening the request works through `gh` only. For anything else: a link for the owner.

## Known risks

1. **Local commits on the base that were not pushed** will not be in the branch (it starts from the remote). A warning appears in the summary with their count.
2. **A pre-commit hook modifies the files** after verification: the delivery stops for the owner, because what was verified is not what would be committed.
3. **Signing a commit with a passphrase** may hang: a time limit, then `delivery_blocked`.
4. **A task the owner abandoned (`abandon`) with its changes in the tree:** not committed, and the delivery stops until the owner decides what happens to them.
5. **Guard files (`.claude/`) enter the commit of the setup task** if they are not in `.gitignore`. A decision to be put to the owner in the first plan that has delivery.
6. **What is not yet proven:** the live behaviour on the owner's machine (Git identity, `gh` logged in, repository hooks). A live trial after the install, on a trial project before any real project.

## Method (as in the previous versions)

Acceptance tests that fail on the untouched 0.9.1 first, then the build. The full suite + `tsc` + the property test (300 sequences × 3). Mutants on a separate copy. The full outputs are saved. Opus executes, and I re-verify myself before delivery.
