# Baseline trial (item 38): is the manager worth its cost?

**The question:** the same work, with the same machine checks, in one session with no manager, compared with what the manager did. Without this comparison, "the manager is worth it" is an opinion, not a measurement.

**The condition that makes the comparison fair:** a plan completed through the manager, so its figures are recorded: the number of runs and repairs, and the reviewer's notes. The first candidate: the news-radar plan `0da6f00a` (4 tasks, 19 runs, 5 repairs, 207 tests at the end).

## Steps

1. **A clean copy of the project as it was before the plan.** The project has no commits, so it cannot be reverted with Git. The way: a backup copy from before the plan, if one exists. If none exists, the next plan is chosen: the project is copied before it to a side folder, and a second project is registered in T3.
2. **One session in the copy,** with the same model and effort that the coordinator worked with (Claude Sonnet 5.5, effort high), with no sub-agents and no reviewer. It is given the full text of the plan (the goals, the criteria and the checks) in one message: "Carry out these tasks in order, run each task's checks until they pass, then tell me that you are finished."
3. **When it finishes:** the same machine checks are run on the copy, and then the same reviewer (Codex gpt-6.2-sol, effort high) is asked to review the output against the same criteria of the plan and the same `reviewNotes`, once.
4. **Recorded:** the time from start to end; the number of turns; whether the checks passed; what the reviewer found (blocking and non-blocking); and how often the owner intervened.

## What is compared

| | Through the manager | One session |
|---|---|---|
| Machine checks that pass at the end | | |
| Blocking notes at the final review | | |
| Runs (turns) | 19 | |
| Owner interventions | | |
| Time | | |

**How to read it:** if the single session comes out with no blocking note and in less time, the manager adds nothing for this kind of work, and item 35 (acceptance by the checks), or a single session, suits it better. If the reviewer finds real defects in the single session's output, that is what the manager buys. One trial on one project is an indication, not a verdict.

**This item has no code.** The running and the decision rest with the owner.
