# Plan v0.10.1 — Crash test at every step, and the rule question in planning

**The owner's request (6 December 2026):** He sent an analysis of a video about formal verification (fast-check, TLA+, Bend), which proposes modelling `deliveryStep` with TLA+ and adding a question to the planning skill. After the discussion and the trial, he said: «ممتاز سوي الخطة وفوض Opus للعمل» [excellent, make the plan and delegate the work to Opus].

## What was decided, and why

- **No TLA+ now.** Delivery has one writer under one lock, and the same trial was run on the real engine: 113 crash points with no violation, and the test breaks when the adoption of the commit is disabled (4 points) or the adoption of the request is disabled (1 point). No new language, and no gap between model and implementation.
- **TLA+ is deferred** for the run state machine, should another sequencing error appear, like the 0.8.1 error.
- **No change to the engine.** This version is tests and texts only. If the new test finds a fault in the engine, it is reported with its sequence and not fixed silently.

## Items

| # | Item | What is built | Acceptance |
|---|---|---|---|
| C1 | Persistent crash test | `tests/delivery-crash.test.ts`: the process stops before each Git/gh command and before each SQLite write inside the delivery code, then a new process completes on the same record. | Every point is actually reported (no point is silently "not reported") |
| C2 | Scenarios | (a) a pull request with two tasks. (b) branch mode. (c) a repair in the middle (a review that fails, then passes). (d) a change after completion (a third task, a second push, an update of the request's description). (e) two plans that both reuse the name T1. (f) the plan is left, then a crash and a resumption. | The rules below hold at every point in every scenario |
| C3 | Rules | One commit per task, in its own plan, with its own files only; the record matches Git; the base has not moved; the branch is pushed at HEAD; one pull request; no delivery stop caused by an interruption; after a plan is left, no writing to Git. | Written once and used in every scenario |
| C4 | A real crash | A sample with a child process that is actually killed (not a simulation inside the process) on the path of commit + push + request, to show that the simulation matches a real death (a lock held by the ID of a dead process, SQLite recovery). | The same rules |
| C5 | Testing the test | Mutants in the engine on a separate copy (commit adoption, request adoption, plan matching, the intent condition, recreating the branch, skipping the push, writing after abandonment…). Each one is caught by the crash test with an understandable sequence, or any existing test that catches it is named. | A table: the mutant ← the crash point that exposed it |
| C6 | Time | `npm test` takes no more than about three minutes (scenario a in full). The rest is under `npm run test:crash`. | Times measured and written down |
| P1 | The rule question in the planning skill | When writing the criteria of each task: "Which rule stays true if the input changes, or the request repeats, or the execution is interrupted and resumed?" Optional: "none" is an accepted answer. If one exists: a criterion named after it, a property test using the project's own tools, the check is protected by `protectedPaths`, and a direction for the reviewer in `reviewNotes` about the assumption it challenges. When it is not worth it (a feature rarely used, or a rule that a few examples suffice for). A new library in the project is named in the task's goal, so the owner sees it in the summary. | Text + test that the text is copied to the manager by `refresh` |
| R | Release | 0.10.1: the numbers, `install-0.10.1.sh`, the execution log, README. Patches from 0.9.0, 0.9.1 and 0.10.0 (built by the lead). | An install rehearsal on a copy |

## Changes after the plan review (sent by the owner; all of them were taken, and the executor was told during the work)

- **Double crash:** after each crash that follows an external success whose result was not recorded (commit, push, opening a request, creating the branch), the recovery operation itself is cut at each of its points, and then a third process completes. This is the acceptance criterion of the first version: the manager dies after the external operation succeeds, dies a second time while recovering it, and ends up with the same commit, the same request and the correct record.
- **Points by name and order** (`git commit #2`), not by a running number, and for each point it is shown that the process actually stopped there.
- **Rules by moment and mode:** "the commit is not repeated" is checked at every moment, even before recovery; "the record matches Git" after recovery completes; branch mode: zero pushes and zero `gh` calls; an amendment: the same request is updated, not a second request.
- **Judging the other side:** the `gh` simulator saves the requests themselves to disk, and the check is on their number, identity and description, and on the remote branch, not on the number of calls.
- **Mutants:** disabling the adoption of the commit and disabling the adoption of the request must both be caught by the new test itself.
- **P1:** whether a property check is warranted depends on the cost of an error and the number of cases, not on how often the feature is used; and the new check sits under `protectedPaths` from the start, and only the task that creates it carries `allowProtected`.

## What is not built

- No TLA+ or Quint model, and no Lean/Bend.
- No change to `src/director.ts` or `src/delivery.ts`.
- Crashes outside the delivery code (the run state machine already has its existing property test).

## Method

As in the previous versions: the full outputs are saved, the mutants are run on a separate copy, Opus executes, and the lead re-verifies it personally, then packages it and rehearses the install.
