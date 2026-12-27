# Field trial: a real multi-plan project, December 2026

Project Director ran a real build from an empty folder over three days (2026-12-15 to 2026-12-17). The figures below come from the manager's own record (`instance/state.sqlite`) and its notebook, read on 2026-12-17. The fourth plan was still running when they were read.

> **Correction, 26 December 2026.** The figures below are right, and they do not say what mattered most: when they were taken, the engine that the project built had not yet run a real agent. Its tests and reviews passed on scripted ones. The specification put a first real agent in stage 1 and deferred the merge gate to stage 4; the manager proposed the gate first, in one line of a plan summary. The first real agent ran on 24 December, in the seventeenth plan and in the trial's lab; the part that runs agents on an ordinary project was begun on 26 December. Every plan was kept exactly, and the project's order was not, because Project Director had nothing that held one plan to the next. 0.13.14 adds [the main plan](GUIDE.md#the-main-plan) for this.

## What was built

The project was a coding-swarm engine in Python. It uses SQLite and the standard library only, and was built from the owner's 28-section engineering specification. The folder held only the specification at the start. It held no code, no instruction files and no Git repository.

The owner set the goal of each plan in one sentence. The manager wrote each plan, and the owner approved it with their own words:

| Plan | Goal | Tasks | Runs used / limit | Repairs | Delivery |
| --- | --- | --- | --- | --- | --- |
| 1 | Engine core: journal, obligation ledger, ownership and handoff, messaging, evidence | 11 | 22 / 66 | 0 | none (not yet a repository) |
| 2 | Repairs of the core's shortfalls found by plan 1's reviews | 6 | 12 / 36 | 0 | none |
| 3 | Closing the core's remaining gaps | 11 | 22 / 66 | 0 | branch, 11 commits |
| 4 | Independent review and the merge gate (in progress) | 8 | 9 / 48 so far | 0 so far | branch, 4 commits so far |

Team, chosen by the owner for each plan:

- **Coordinator:** Claude Opus 5.5, effort high.
- **Sub-agents:** Codex GPT-6.3 Astra, reasoning effort high, one at a time.
- **Reviewer:** Claude Opus 5.5, effort high.

## Results on record

- **32 tasks verified**, each by machine checks and then a separate review. No task needed a repair. No task ended without being done.
- **149 machine-check runs.** None failed and none timed out. Together they took about 13 minutes.
- **The project's own test suite** grew from nothing to 299 tests after plan 1, then to 386, 506, and 572 during plan 4.
- **Delivery:** the engine made one branch per plan and one commit per verified task. The main branch never moved and nothing was pushed. Merging stays with the owner.
- **Wall time, from the first run started to the last:** about 3 hours for plan 1 (including a 17-minute outage), 1 hour 45 minutes for plan 2 and 3 hours 15 minutes for plan 3.
- **The manager wrote nothing in the project.** In plans 1 and 3 the coordinator wrote nothing itself either: it delegated every task to sub-agents, read their changes and ran the checks before it reported, and in some tasks its own planted-fault runs too.
- **Reviews found real shortfalls without blocking.** In plan 3 every review gave 4 to 7 non-blocking findings. The reviewer planted faults (18 to 59 per task, where the notebook gives a count) and compared the code against independent models over hundreds of random histories. These results are samples, not proof. No review disagreed with a machine check.

## What went wrong, and what was done

| What happened | Cause | Effect | Status |
| --- | --- | --- | --- |
| Every dispatch was refused before the first task | T3 Code 0.1.16 stopped printing empty fields that the engine read as "sub-agents unknown" | Plan 1 waited overnight with no runs spent | Fixed in 0.13.6: a version table, `t3 --version`, and a refusal that names the version |
| The manager and the project disappeared for 17 minutes | Both lived on network volumes that dropped at once | One review result waited; nothing was lost. `collect` took it when the volumes returned | Not a product fault. Install the package on a local disk |
| One task stopped with `subagents_unknown` | The coordinator listed its sub-agents as descriptions instead of session ids | The owner had to record the task as finished | The manager added one line to every later direction, and the stop did not recur in the 19 tasks verified since. The engine-side fix is still open (below) |
| The owner asked for Git, but no agent may run Git | The rules forbid it, and there was no owner-recorded way to start a repository | Plans 1 and 2 ran without delivery | `./director git-init --owner-said` added in 0.13.7 |
| The 0.13.7 upgrade stopped in its own tests on macOS | A path compared as text: `/var` is a link to `/private/var` | The upgrade was refused before anything was written | Fixed in 0.13.8 |
| The manager was never woken in plan 5 | The relay was killed both times the manager ended its turn with a run in flight; T3's own code explains it (read on 27 December at v0.1.18): it closes a Claude session about two minutes after its turn and kills what the session started, a detached process too | A report waited 9 minutes and a review verdict waited until the owner wrote; the owner's notifications were not sent either. In plans 1 to 4 the manager always waited inside its turn, so the wake-up had never been used | 0.13.9 says a killed relay in the report and the next command. 0.13.15 has macOS run the relay, outside the session |
| A user-level Claude Code plugin with hooks in every session was installed mid-plan | Its hooks would inject shared memory into the reviewer too | None: the manager noticed it and asked the owner, who kept recording off until the plan ends | Not checked by the engine (below) |

## What the trial shows, and what it does not

- **Shown:** across 32 tasks, the plan's checks and an independent review caught real shortfalls (their findings fed plans 2 and 3), and the loop never needed the repair path. This was a single project, a single team and a single owner.
- **Where the quality limit moved:** almost every finding was a gap in what the plan pinned or left open, not in the workers' code. The manager's notebook calls several of them "a defect of my plan". What kept repairs at zero was the manager's own dry runs: before submitting a plan, it had sub-agents build each task once outside the project from the goal text alone, then pinned every ambiguity they hit.
- **Not shown:**
  - That the product works: the engine built here had not run a real agent (see the correction at the top).
  - A reviewer from a different model family. The reviewer shared the coordinator's model and never blocked, so how much a different family would add is untested.
  - Linux and Windows.
  - Pull-request delivery on this project.
  - A task that fails its checks or needs repairs at this scale. Plan 5 had its first blocking review and repair, still running when this was written.
  - The relay waking a manager that ended its turn: in plans 1 to 4 it was never needed, and in plan 5 it failed (above).

## Improvements this trial points to

| # | Improvement | Evidence from the trial | Size |
| --- | --- | --- | --- |
| 1 | Record reviewer findings as structured items with an owner, and carry open ones into the next plan's draft | Plans 2 and 3 were built by hand from free-text findings. The notebook grew to 67 KB, against its own "keep it short" rule | engine + skill |
| 2 | Make "build each task once outside the project, then pin what was ambiguous" a step of `director-plan` for plans of more than a few tasks | It is the step the manager credits for zero repairs | skill |
| 3 | When a report's sub-agent list is malformed but its `DELEGATED-THREAD` lines name the sessions, ask the coordinator to resend the report instead of stopping for the owner | The one stop caused by the work | engine |
| 4 | Run the test suite on macOS and Linux in CI | The 0.13.7 macOS failure was found on the owner's machine, not before release | CI |
| 5 | Readiness: list user-level Claude Code plugins and hooks that run in the coordinator's and reviewer's sessions | Caught by hand in plan 4 | skill + engine |
| 6 | Delivery: compare the committed tree with the staged tree, so that a pre-commit hook that rewrites and re-stages files cannot change the commit unseen | Found while reviewing this trial; it did not occur in the project | done in 0.13.9 |
