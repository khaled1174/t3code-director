# Implementation plan: project setup, manager memory, and owner notifications

Written on 3 December 2026 after a discussion with the owner and a check of the v0.4.0 code. It is a plan that is adopted phase by phase.

**Latest update (5 December 2026, v0.9.0):** Everything still left in this plan that can be built in code and text has been built: items 11 (the project guard; by design decision, it is reached through a setup task that `./director guard-task` prints), 12 (its automatic part), 35, 36 and 37, and the counting of provider failures. Item 34 is not built (it does not arise until the counting is repaired). What remains is with the owner: the live part of 12 (`prompts/guard-live-check.md`), 38 (`prompts/baseline-trial.md`), and choosing the notification channel (`docs/notify-channels.md`). Details are in `docs/PLAN-0.9.0.md`.

**Live runs so far:** csvstat on 0.7.0 (4–5 December: a plan with a sub-agent completed 2/2, two interventions by the owner, duplicate notifications for the question). news-radar on 0.8.2 (5 December: plan `0da6f00a` completed 4/4 with no sub-agents, 19 runs out of 24, 5 repairs, and no stop to the owner between approval and the end; a run in which the coordinator's entry failed was counted, and was repaired in 0.9.0).

**Previous record (4 December 2026):** the first real project (news-radar) completed on v0.4.3: eight tasks accepted across two plans. The owner added items 27 to 33 from it and expanded item 20 (see "news-radar trial notes" near the end of the file). Items 27 to 33 were implemented in v0.4.4, items 20 (expanded), 18 and 25 in v0.5.0 (all with local tests, not run live). The rest of phase 2 (5, 7, 14, 17 and 24) in v0.5.1. **Phase 2 is complete as built.** From phase 3, items 9 and 8 were implemented in v0.6.0 (local tests, not run live). What remains: 11 (waiting for a design decision from the owner) and 12 (needs his machine, and comes after 11). And proposals not approved for building: 34 (raising the run limit) and 35 to 38 (from an Anthropic document; see its section near the end of the file). **v0.6.1:** an external check of v0.6.0 found seventeen notes, all valid, all predating v0.6.0; all were fixed with acceptance tests (see README). The report recommends a small live trial plan before it is adopted: two consecutive questions, a review against Arabic criteria, and a completion notification after the manager's turn ends. **v0.6.2:** the re-check closed 12 and found 5 partial ones and a new case (the plan's team moves), and the owner added a second-question case before the next read; all were fixed. **v0.6.3:** a third check found 17 cases in the adjacent paths; they were repaired, and three of them by restructuring (the team owns its plan; the sub-agent is saved with the attempt; the check is re-run at the moment of recording). **Item 39 (live, with the owner, before any unattended run):** two consecutive questions, the second of which is opened before the next relay is read, with a check that `itemCount` does not change and that the single question stays open; the relay continuing after the manager's turn ends; and the owner's notification reaching his device. In the form the third checker used: a long session containing a known, active sub-agent, and two consecutive questions from that same agent, for which two notifications arrive; and a progress message while the single question is open, to check that the notification is not repeated. **Item 9:** I asked the owner whether his approval of the execution of the remaining phases falls under it, and he answered «نعم» [yes] (4 December 2026).

**v0.8.2 (5 December 2026):** the installation of 0.8.1 stopped on his machine when it was tested (the property test found a real flaw in 0.8.0 and 0.8.1: a send exits when T3 does not answer about an earlier unproven run whose writer is still running). Fixed: no sending and no checks until T3 answers, and one way out, which is the owner's, if the session is deleted permanently. The package on his machine stayed at 0.7.0 until this version is installed.

**v0.8.1 (5 December 2026):** two notes from the seventh check, chosen by the owner (the wait-for-lock command works only on its own plan; the next step's text matches the constraints file). The rest of that check's notes were not repaired, by his decision.

**v0.8.0 (5 December 2026):** after the first live trial of 0.7.0 (2/2 completed, and the two question steps failed: the coordinator copied its sub-agent's question, and four notifications arrived for two questions), and the sixth check. The manager's constraints are in a separate file (item 40); the question path as it appeared live; the guard now applies to the workspace, not the attempt; the manager's command waits briefly for the lock; and installation refuses while a manager lock is held or a row cannot be read. The supported upgrade path now starts from 0.7.0. Not run live. Left outside this, by the owner's decision: a notification channel that reaches him while he is away, and items 11, 36 and 37.

**v0.7.0 (4 December 2026):** one gate for the question "is anyone still writing to this task?" instead of patching door by door (the fifth check). The upgrade is supported from 0.5.1 only. Item 39 (the live trial) is still next, and to it is added: what T3 displays to the coordinator's session while its agent keeps working after its turn ends.

**v0.6.5 (4 December 2026):** two places where v0.6.4 fell short of the fourth check's criteria as written, and an install on a staging copy. No new items.

**v0.6.4 (4 December 2026):** repair of what remained after the fourth external check (three cases), and locking a rule on opening; no new items from this plan. Item 39 (a live trial before any unattended run) is still next, and to it is added: whether a real coordinator writes a `subagents` list in its report.

**Status:** items 19, 21, 22, 23 and 26 were implemented in v0.4.3 (texts and tests, not run live), along with part of item 24: an unreadable report no longer counts as silence. What remains of phase 2: 20, 24 (a request to redo the report), and 25. v0.4.2 (the fix for the first live delegation) was installed on his machine and ran live twice. Phase 1 was implemented in v0.4.1 on 3 December 2026 and tested locally; it was not run live (`prompts/setup-check.txt`). Phases 2 and 3 have not started.

**Phase 0 ran out of order:** the first plan on csvstat completed on v0.3.0 before the upgrade, and the second plan (on v0.4.1) was the first live delegation. It exposed two flaws in the design of v0.4.0 that were repaired in v0.4.2 (see README). Of its four questions: the coordinator did delegate, and the `target` arrived as it was (yes); capturing a coordinator that waits for its agent (after completion only, not during it); the relay kept working (yes, with one `instance busy` error); and the names of the delegation tools on 0.1.13 (documented in evidence file 10).

**One deviation from the table below:** item 15 (the scout) was implemented without a task and without a sub-agent: the manager names each task's files within its goal from its own reading. The reason: the task-files field in the contract (item 14) is from phase 2, and a scout task that writes nothing has nothing for the engine to check.

## Goal

1. The manager assesses the project's readiness after the plan draft, and turns every need into a setup task that has a check.
2. The manager keeps memory between sessions, and the project keeps its memory in its instruction files.
3. The owner is notified outside T3 when the manager needs him.
4. A guard that works on any model (detection), and an additional guard for Claude sessions (prevention).

## Out of scope

- No manager files inside the project. What goes into the project is written by the coordinator through tasks from the plan.
- No slash commands, no output styles, no `reviewer` sub-agent, and no `workflow-evals`.
- No changes to: the team outside the plan, the coordinator protocol, or the optional use of a sub-agent for each task.
- No Git, no new API keys, and no installation on the owner's machine from our side.

## What the code check changed in the discussion list

| Item | What was said in the discussion | What I found in the code | Result |
|---|---|---|---|
| 3 review rules | added to the review request | `REVIEW_PROTOCOL` in `src/director.ts` covers most of them: rebuttal before rejection, classification by consequence, `file:line` evidence, staying within the task | shrinks to one line: a "look for" list (edge cases, a broken caller, a test that passes without the change) |
| 6 automatic protection of setup files | code in the engine | `protectedPaths` and `allowProtected` are enough, and adding them after approval breaks the plan hash | becomes a rule in the planning skill, with no code |
| 7 Git movement detection | needs confirmation | not present: the source hash excludes `.git` (`src/evidence.ts:6`) | to be built |
| 5 assessment as a condition for approval | `approve` refuses | the simplest option is a `readiness` field in the plan: it enters the hash and appears in the approval summary | the refusal is in the `plan` command, and the owner approves the assessment with the plan |

## Phases

### Phase 0 — gate: live trial of csvstat on v0.4.0 (with the owner)

Nothing is built in the engine before it. What is required from it:

1. Did the coordinator actually delegate, and did `target` reach the sub-agent as it was?
2. A `t3 thread show` snapshot of a coordinator waiting for a sub-agent.
3. Did the relay stay alive between the manager's commands?
4. The coordinator's reply to the prompt "list your tools", to confirm the names of the delegation tools on 0.1.13.

Optional and with no code: T1 and T2 with a sub-agent, and T3 and T4 without one (`./director team --task`), then a comparison of the number of attempts and repairs. This is the only measurement available for the question "does everyone delegate or not".

**Pass criterion:** the plan ends in `verified_done` and the defect planted in T2 is detected. If it fails, v0.4.0 is repaired first and this plan is stopped.

### Phase 1 — v0.4.1: texts, and two lines in `cli.ts`

I prepare them in parallel with phase 0, and they are installed after it passes, so the trial's results do not get mixed up.

| Item | File | Content |
|---|---|---|
| 1 setup skill | `skills/director-setup/SKILL.md` (new) | project inventory, decision ladder, output of the `readiness` field and the setup tasks, or "no need" |
| 13 template structure | inside the setup skill | purpose, variables, steps, a report in a fixed format |
| 15 scout task | inside the setup skill | proposed when the project has existing code; a T3 sub-agent, read-only |
| 16a project documentation | inside the setup skill | once, with links the owner approves, the final link and the date at the top of each file |
| 6 guard rule | `skills/director-plan/SKILL.md` | setup tasks first, and their files in `protectedPaths` with `allowProtected` for their task |
| 2 manager's notebook | `templates/manager/notes.md` (new) | the owner's decisions, the project's lessons, who worked on what. `refresh` does not touch it |
| 4 manager's instructions | `templates/manager/AGENTS.md` | the assessment step after the plan, reading and writing the notebook, replying to the owner in Arabic with the verdict first, a warning when the model is switched |
| 16b tool reference | `templates/manager/tool-docs.md` (new) | five links: hooks, settings and permissions, sub-agents, skills, T3 |
| 3 review line | `src/director.ts` (`REVIEW_PROTOCOL`) | the "look for" list |
| — | `src/cli.ts` (`furnish`) | copy the new skill and the notebook |

**Decision ladder** (from `workflow-setup`): if it can be reversed → left to the model. If the owner wants approval → a line "ask me" in the project's instructions. If it cannot be reversed → a block. And every need is tied to an actual note in the project, otherwise it is not proposed.

**Acceptance:** the 139 tests are green. New tests: `new` creates the skill and the notebook, `refresh` does not change `notes.md`, and the review-protocol test sees the new line.

**Live check:** the assessment on csvstat must come out "no need" (a test that it does not invent needs). On a project that has a `.env`, it must propose a deny list.

### Phase 2 — v0.5.0: the engine

| Item | Change | Acceptance |
|---|---|---|
| 5 assessment gate | `Plan.readiness`: a summary and items; for each item: the need, the decision, the task if any, and which model it runs on. The `plan` command refuses a plan without it, and `describePlan` prints it | a plan without the field is refused with a message saying what is missing; the field changes the hash |
| 7 Git detection | on sending, `HEAD` and the branch are recorded on the attempt. After execution and before the checks, they are compared. A change stops the task with `git_changed` and is reported to the owner | a repository with no commits (the csvstat case), a folder that is not a repository, a new commit, a branch switch |
| 14 task files | `TaskSpec.files` is optional, enters the contract, and the coordinator protocol passes it through as it is | an unsafe path is refused; the contract carries it |
| 17 coordinator report | the reply format adds `files`, `subagents` and `blockers`. The engine compares `files` with the actual change and records the difference as a non-blocking note | an incomplete or non-matching report does not stop the task and appears in the evidence |
| 18 owner notification | the relay runs a local command on `needs_owner` and when the plan completes, once per event. It is enabled with `./director notify --on --owner-said`, and the default on macOS is the system notification | a dummy command in the test is called once; a failure of the command does not stop the relay |

**General acceptance:** a test for each item, a new operation in the property test (Git change), mutation tests on the new branches, and the patch from v0.4.1 rebuilds the tree and passes the suite.

**Live check:** a task in which the coordinator is deliberately asked to make a commit. Expected: the task stops with `git_changed` and a notification reaches the owner.

### Phase 3 — v0.6.0: after the owner's decision

| Item | Change | What it needs |
|---|---|---|
| 9 adding tasks after approval | `./director amend --file … --owner-said`: additions only; no change to an existing task or check, and a new hash linked to the previous one | an explicit decision from the owner: this opens a door |
| 8 guard record | from the `readiness` items. `team` warns when work moves to a model that no guard covers | checking what `session-add` records about the provider type |
| 11 deny list and hook | templates in the package: the deny list, and a modified `guard.mjs` (it blocks `commit` and `push`, without the patterns that block by mistake, and closes a `test` loophole) | an open design point: how the content reaches the coordinator, given that the manager does not write into the project |
| 12 guard test | a machine check that feeds the hook sample commands, then a live attempt to read a dummy secret | answers whether the block works when T3 runs the session with full permissions |

## Item 19 — the lesson becomes a skill in the project (added by the owner on 3 December 2026)

**Source:** an Anthropic talk, "Don't build agents, build skills": the skill is practical memory; what is written as a skill is used by the next version of the agent. **Our supporting evidence:** the first plan on csvstat needed three repairs, and T2 reached the maximum. Today the lesson goes into the manager's notebook, so the manager remembers it and the executor does not know it.

**The idea:** after every plan the manager looks at the causes of the repairs in the record. Whatever among them is procedural knowledge that will recur becomes a skill inside the project, which every agent working there reads, whatever the model.

**How it works:**

1. **When the plan completes**, the manager reads the cause of each repair: which machine check failed and what it printed, or which note from the reviewer.
2. **Classifies each cause:** a passing slip (nothing), or a flaw in the plan itself, such as an ambiguous goal (a lesson for the manager, in its notebook), or knowledge about the project that the agent would not have had (a skill candidate).
3. **Candidacy condition, like the readiness-assessment condition:** the cause recurred in two or more repairs, or applies to known upcoming tasks. A cause that appeared once, with no upcoming task touching it, remains a line in the notebook.
4. **The skill is written by a setup task in the next plan,** written by the coordinator, not the manager: `.claude/skills/<name>/SKILL.md` in the project, and a line in `AGENTS.md` that points to it so that Codex and others find it. It has a check, and is guarded after it is written. Its form: the purpose, when it is used, the steps, how it is verified, and a line saying which repair it came from.
5. **Update, not accumulate:** if a skill already covers the topic, that skill is updated. And each skill has a length limit.
6. **Measurement:** the number of repairs in tasks of the same type in the following plans, from the record, is written in the notebook. A skill that has not reduced repairs after two plans is removed by a task.

**What goes where:**

| Part | Type | When |
|---|---|---|
| the step "plan lessons" in the manager's instructions, and a section in the setup skill | text | the next text release |
| a command that summarizes the causes of repairs for a whole plan, instead of reading each task | a small, optional piece of code | phase 2 |

Item 9 (adding tasks after approval) is not needed: the skill enters the next plan.

**The risk:** a wrong lesson from a single repair becomes a permanent instruction for every agent. Hence the recurrence condition, the source line, and the owner seeing it as a task in a plan he approves.

**First application:** the repairs of T2 and T3 in the first csvstat plan. Their causes have not reached me yet (the manager was asked about them).

**Discussed with this item, and not added:** saving the checks as files in the project instead of long commands in the plan, and moving the manager's procedures from its instructions into skills that are read when needed.

## Live run notes from 3 December 2026 and what follows from them

From the second plan on csvstat (three tasks with sub-agents, on 0.4.1 and then 0.4.2). The evidence is in the owner's folder `live-0.4.1` and `live-0.4.2`, and I read them directly.

### What was confirmed live

| What was confirmed | Evidence |
|---|---|
| The v0.4.2 fix works: the coordinator named the sub-agent's session and ended its turn, and the report came in a later run and the record picked it up without a notification | Twice. T3 in the second plan (a repair): attempt `5b60f220`, runs 8 then 9. And the third plan (the first execution): attempt `ea82c292`, runs 10 then 11. In both, the `run_continued` event occurred and there was no notification |
| Waiting within the turn also works if the coordinator uses `t3_thread_wait` | T1 (the repair) and T2 on 0.4.1: the delegation and the report in the same run |
| The repair limit stops and asks the owner | T3: three reviews failed, then `repair_limit` |
| A plan with a sub-agent completes from approval to `verified_done` with no stop to the owner | The third plan `5e4a7e85`: one task, execution and review, about two and a half minutes, and no notification. A very small task |
| The readiness assessment comes out "nothing required" when there is no need, tied to what the manager saw | The third plan, according to what the manager showed the owner |

### The comparison requested in phase 0

| | Plan 1, without sub-agents | Plan 2, with sub-agents |
|---|---|---|
| Tasks | 4 | 3 |
| Executions / reviews | 7 / 7 | 7 / 6 |
| Reviews failed | 3 | 4 |
| Stops to the owner | 0 | 2 (one from a v0.4.0 flaw, one from the repair limit) |

The tasks differ and the numbers are small: an indication, not a proof. All of T3's failures were reviewer notes about the README wording, and the machine checks passed every time, so they are not blamed on delegation. **There is no evidence that delegation helped in a project of this size.** Recommendation: for small, interlinked tasks the coordinator executes them itself; sub-agents are for large, independent tasks, or when another model is wanted. The decision rests with the owner and has not been taken.

### New items from the notes

| Item | Note and evidence | Action | Type and location |
|---|---|---|---|
| 20 owner acceptance at the repair limit | T3 hit the limit over one sentence in the README, while the code was correct. The only exit today is `abandon`; `accept` is refused unless the source changes or the protected paths change | `accept` for a `repair_limit` task on the owner's word. It is recorded as "accepted with a blocking note", not `verified_done`, and the note appears in the report. **Expanded on 4 December 2026:** it also covers a task in `needs_fix` that has not reached the limit, and the tasks that depend on it are sent after acceptance (see the news-radar trial) | small code, phase 2 |
| 21 the moving-front rule | In T3, every repair added a more precise sentence about a boundary case, and the reviewer found the adjacent case. The reviewer was right every time, and the loop never ends | After two reviews fail on the same criterion with two different notes, the manager does not send a repair of the same kind: it changes the approach (narrows the claim or removes it) or puts that to the owner | text in the run and verification skills, the next text release |
| 22 softening the wait instruction | The v0.4.2 instructions say "do not direct the coordinator to wait within its turn, ever" and justify it with the 45-second limit. The limit applies to `mode: wait` alone, and waiting with `t3_thread_wait` succeeded live | A wording correction: ending the turn is the default because it is what T3 asks for, and waiting within the turn is not forbidden | text, the next text release |
| 23 the manager does not offer an exit that the report does not print | The manager offered `accept` as an alternative to T3 when it was not available | a line in the manager's instructions: the exits of a stopped task are what `./director report` prints | text, the next text release |
| 24 the coordinator's report in an invalid form | T2: a JSON report with unescaped quotation marks. The manager handled it by hand with `retry`, and then the report alone was requested again | together with item 17: for an invalid report, the record requests the report alone, once, instead of re-running the task | code, phase 2 |
| 25 `relay_error: instance busy` | seven times in one plan, each time the relay coincided with a command from the manager. No harm appeared, but it is recorded as an error | silently skipped, and retried in the next cycle | small code, phase 2 |
| 26 0.4.2 captures become tests | the coordinator's session across its nine runs: a delegation with waiting within the turn, and a delegation with the turn ending and the `DELEGATED-THREAD` line | two new test files from the live capture, instead of the trimmed moments | tests, next release |

### Folded into existing items

- **Item 19:** T3 is the first real example. The same cause recurred three times in one task, and the lesson is procedural: "document the general rule, not the boundary values". It is suitable material for the first project skill.
- **Item 4 (the manager's instructions):** the manager sent a repair before answering two questions whose answers the owner had asked for first, and it disclosed that. To be added: when the owner asks for an answer before acting, the answer comes first.

### Not yet known

- Which state T3 shows the coordinator between the end of its turn and its waking. No notification has occurred since the upgrade, so it was not captured.
- **Now known (5 December 2026, from T3's code at the v0.1.13 tag):** a Claude session loads the user's, the project's and the local settings, and runs with `bypassPermissions` at full permissions. The official documentation says that deny rules and hooks block in this mode. This has not yet been observed in a live session (item 12).
- What happens when an asynchronous sub-agent asks a question.
- Why the two sessions of the first plan disappeared from T3 after a day. A long plan that spans a restart of T3 may lose its sessions.

### Cleanup

- The old path `/Users/owner/project-director` still appears as text in `README.md` and `docs/DESIGN.md`.

## news-radar trial notes from 3 and 4 December 2026 and what follows from them

The first real project: an empty folder became a working application (fetching news by keywords, scoring by rules, in-process scheduling, and an Arabic page on 127.0.0.1). The team: a coordinator on Claude Sonnet 5.5 at high effort, which executes the work itself; a Codex gpt-6.2-sol reviewer at high effort; and the manager on Claude Opus 5.5. I read the record, the files of the two plans, and the application's database directly from the owner's machine; they were copied to `inbox/news-radar`.

### What was confirmed live

| What was confirmed | Evidence |
|---|---|
| A project from an empty folder completes: 8 tasks `verified_done` across two plans | the plan `7f4dca90`: S1 and S2, and T1 to T4. The plan `0b8a7f6e`: T5 and T6 |
| 28 consecutive runs with no stop to the owner | the first plan: 14 executions and 14 reviews in 54 minutes, and no `needs_owner` event in the record |
| The coordinator executes by itself on 0.4.3 | the second plan: the execution message says "Implement only this task". (The first plan is affected by item 27) |
| The readiness assessment on an empty project proposes setup tied to what it saw | S1 (the project instructions and `.gitignore`) and S2 (documentation of `node:sqlite` locally, because it is experimental on Node 22.22.3) |
| The moving-front rule (item 21) | the manager's notebook for T2, T3 and T4: the second note differs from the first, so it changed the approach instead of repeating the repair |
| Plan lessons and a proposed skill (item 19) | the manager wrote the lessons of the two plans, and proposed a project skill for the rules of Arabic text, matching, the single story and the score, and offered it to the owner as a setup task in an upcoming plan |
| The manager verifies the owner's statements before building on them | the owner's message said `git init` had been run, and it had not been; the manager ran `git status` and reported it |
| The plan's checks are independent of the executor | 24 checks that are commands inside the plan file import the project's code; the manager tried 19 of them on a reference implementation in its temporary workspace before presenting the plan |
| The coordinator's session reaches the network | T1: `npm install` and fetching the feeds succeeded |
| A severity line in `reviewNotes` stops the loop of boundary cases | before it: T2, T3 and T4 each with two repairs. After it (the second plan): T5 was accepted at the first review, and T6 with one repair. Two tasks only: an indication, not a proof |

### The numbers

| | Plan 1 `7f4dca90` | Plan 2 `0b8a7f6e` |
|---|---|---|
| Tasks | 8 (6 accepted; T5 and T6 moved on) | 2 |
| Executions / reviews | 14 / 14 | 3 / 3 |
| Reviews failed | 8 | 1 |
| Duration from first send | 54 minutes | about 11 minutes |
| Stops to the owner | 1: run limit (28 of 30, and T5 needs a repair) | 0 |
| `relay_error: instance busy` | 6 | 3 (up to the end of the record) |

Every coding task in the first plan (T2, T3 and T4) used up the full two-repair limit: 18 runs out of 28. The reviewer reads the goal text literally and finds a new boundary case in each round; most of its notes are real defects, and some are cases the goal did not mention.

### New items added by the owner on 4 December 2026

| Item | Note and evidence | Action | Type and location |
|---|---|---|---|
| 20 (expanded) owner acceptance of a blocking note | T5 failed on `GET /??useful=1` (two question marks), with no practical effect on a local page for a single user. The manager advised acceptance, and it is right in substance, but the engine has no exit for it: `accept` is only for changes to the source and to protected paths, and T6 is not sent before T5 becomes `verified_done`. This is the second real case after T3 in csvstat | `accept` on the owner's word for a task in `needs_fix` or `repair_limit`. It is recorded as "accepted with a blocking note", the note appears in the report, and the dependent tasks are sent after it | code, phase 2 |
| 27 "no sub-agents" has no way to be recorded | The manager recorded `--subagents "none: the coordinator does each task's work itself"`. The engine counts any text as a team, so the fourteen execution messages in the first plan said "Do not execute it yourself; delegate", and alongside it `team.how` says the opposite. The coordinator executed by itself regardless. It was corrected by hand with `team --clear subagents` | `team --no-subagents` clears the field and records the owner's words; and `--subagents` refuses a text that begins with none or "without", and points to the alternative. A line in the manager's instructions. Test: a team with no sub-agents gives a message "Implement only this task" | small code and text, next release |
| 28 exits for a task that needs a repair, and the runs are not enough | `./director report` does not print an exit for a `needs_fix` task, because it is not in a stopped state there, so the manager improvised the option "accept", which has no command (item 23 did not cover this case) | When what remains of `maxRuns` is not enough to repair the current task and execute what comes after it, `report` and `brief` print the available exits with their commands. And a line in the manager's instructions: before presenting any option, confirm it has a command in `./director` in this case | small code and text, next release |
| 29 `maxRuns` is not a hidden decision | The manager chose 30 for eight tasks (worst case 48), and I passed it on. The owner: «أنا ما حددت ميزانية» [I did not set a budget]. The only stop in the first plan came from this limit | The default is computed: number of tasks × (`maxRepairs` + 1) × 2. A plan that sets less than that is accepted with a warning in the plan summary under the name "a limit that may stop the work on you". And the plan skill says: any limit below the worst case is presented to the owner as a decision, not a number | small code and text, next release |
| 30 `observe` and `enforce` are not explained to the manager | The manager went back to the owner to ask whether observe mode stops the work; the explanation is only in the package's README, and not in its folder | a paragraph in `tool-docs.md` and in the plan skill: observe records `protected_changed_observed`, marks the task, and continues; enforce stops with `protected_changed`, and its exit is `accept`. And `describePlan` prints the meaning next to the mode | text and a line of code, next release |
| 31 the two hash modes, and the Git check and run files in setup | Without Git, the hash counts every file in the project except fixed names, so a file such as `data/news.sqlite` enters it, and any run of the application becomes `source_drift`. With Git, `.gitignore` is respected. The manager said "the plan does not depend on Git", and its tasks write to `data/`. And all of csvstat's evidence was in Git mode (34 of 34), so the other mode has never been run live | Explain the two modes in `tool-docs.md`. In the setup skill, a new row: is the project a Git repository? And will the application write run files inside the project? If the answer is "no" and then "yes", it is presented to the owner before approval: `git init` by hand with `.gitignore`, or a data path outside the project. And `report` prints the hash mode | text and a line of code, next release |
| 32 the direction is always passed by file | The manager wrote `--direction "…"`, and it contained backtick characters, so the shell executed `npm run fetch` in the manager's folder (no harm: there is no `package.json` there), and words were dropped from the direction | The manager's instructions and the run skill: the direction is always passed with `--direction-file`. And `--direction` refuses an empty text or one shorter than a limit, and warns when the shell appears to have altered it | text and a line of code, next release |
| 33 the manager does not ask permission for a setup that the project needs | In its last report the manager wrote "proposed project skill… if you agree". The owner: «المفروض ما يطلب رأيي في تجهيز مهارات يحتاجها المشروع، هذا تعقيد في العملية» [It should not ask my opinion on setting up skills the project needs; this is needless complexity in the process]. The cause is on my side: step 6 in the manager's instructions says of the candidate skill "say so to the owner", so it became a question. And the question is redundant anyway: the skill enters as a setup task in a plan that the owner reviews and approves once | Step 6 and the setup skill: the candidate is written in the notebook and enters the readiness assessment of the next plan automatically, with no separate question; the owner sees only a line in the plan summary. And the broader rule at the end of every plan: the manager reports and does not ask, and open non-blocking notes are written in the notebook as candidates for the next plan. What remains a question for the owner is what falls under the decision ladder: what cannot be reversed, and what constrains (the deny lists and hooks) | text, next release |

### Folded into existing items

- **Item 19:** the first full live application of the step. The candidate lesson (rules for Arabic text, matching, the single story and the score) was rediscovered by every agent, and the manager presented it to the owner as a question, so the owner replied that this is not something to ask about (item 33): it enters the next plan as a setup task, without asking permission. The measurement required by the item (the number of repairs after the skill) has not started.
- **Item 25:** nine occurrences of `instance busy` across the two plans, with no visible harm.
- **Item 7 (Git detection), risk line:** T3 writes its checkpoints inside `.git` under `refs/t3/orchestration-v2/checkpoints`, along with Git objects, without any commit on a branch. The comparison must be on `HEAD` and the branch alone, not on the content of `.git`.
- **Item 23:** its text did not prevent the new case; item 28 completes it.

### Now known

- T3 0.1.13 accepts registering a folder that is not a Git repository as a project (reported from the package session on the owner's side).
- The manager can build a reference implementation in its temporary workspace to verify that its checks fail and pass where they should, without writing to the project.

### Discussed and not added

- **A default severity line in `reviewNotes`:** the plan skill asks the owner about the type of product (a local tool for one user, or a service) and puts the severity line in from the start. The evidence is only two tasks. ~~Waiting for the owner's word.~~ The owner added it on 4 December 2026: it became item 37.
- **The product itself is not part of this plan:** the score in news-radar does not separate (199 stories out of 199 above the threshold "useful", and 125 of them at two scores). Its remedy is a third plan in the project, not a change in Project Director.

### Order, after the owner's words «ابدأ نفّذ المراحل المتبقية» [start executing the remaining phases] (4 December 2026)

1. **v0.4.4 (implemented):** items 27 to 33.
2. **v0.5.0 (implemented):** item 20 (expanded), 18 and 25. In item 18, in addition to the original text: the owner is also notified when the plan stops and nothing is running (`manager_idle`), because news-radar's only stop had no `needs_owner` event.
3. **v0.5.1 (implemented):** 5, 7, 14, 17 and 24. Two deviations from the text: item 24 is a reminder in the next send, not an automatic send; and item 17 is without the `subagents` and `blockers` fields. The reason is in `docs/EXECUTION_LOG.md`.
4. **v0.6.0 (implemented):** items 9 and 8. A deviation in item 9: two steps (`amend` prepares, `approve` approves) instead of one command, so that the owner sees the summary before his words are recorded. Item 8 reads the model's name, because the record does not store the provider type.
5. **What remains of phase 3:** ~~11 (a design decision: how the template text reaches the coordinator while the manager does not write into the project), then 12 (live).~~ Implemented in v0.9.0: the guard is reached through a setup task that the coordinator writes, and 12's automatic part is a check in that task, and its live part is with the owner.

### New proposal, not approved and not built

- **Item 34, raising the run limit by the owner's decision:** a task stopped at `run_limit` has as its only exit today `abandon`, followed by a new plan, even if everything else in it is verified. The addition (item 9) raises the limit for the added tasks and does not release the stopped one. The proposal: an explicit command that raises the limit on the owner's word and returns the task to its stage. It touches the owner's rule «أي حد ممكن يوقف علي اعرضه كقرار» [any limit that could stop me, present it to me as a decision], so the decision is his.

## Proposals from the Anthropic document "Building Effective AI Agents" (added by the owner saying «ضيفهم» [add them], 4 December 2026)

The owner sent the document (30 pages, a marketing document; the customer figures in it are reported and I did not verify them), and I read it against the project. In its classification, Project Director is a mix: hierarchical/supervisory, sequential, and evaluator-optimizer. Nothing in it calls for changing the architecture, and it does not touch items 11 and 12 (the document does not address enforcing permissions, owner approval gates, or the integrity of the record). What it surfaced is four items. **«ضيفهم» [add them]: they were added to the plan as proposals; no building of any of them has been approved, and none has been built.**

| Item | What it is | Type | What it needs before building |
|---|---|---|---|
| 35 review level per task | the task carries a level in the plan: full review (the default, as today) or "the machine checks are enough", in which case it is accepted without a reviewer. It appears in the plan summary before approval, and the task is marked in the report as accepted on the checks only, not as if it had been reviewed | engine | **the owner's decision: it reduces the assurance.** A task with no machine checks is not allowed this level |
| 36 outcome measure for each plan | the planning skill requires that the plan end with a task that measures the product on real data (not on samples), or that it be stated explicitly why it has no measure | text | nothing |
| 37 default severity line in `reviewNotes` | the planning skill asks about the product type (a local tool for one user, or a service) once, within the plan summary, and puts the severity line in from the start | text | nothing. It is phrased so that it does not become a separate question (item 33) |
| 38 baseline trial | a small plan executed once in a single session with the same machine checks; then the same reviewer reviews the output, and it is compared with what would have gone through the manager: number of defects, runs, time | a live trial with the owner, no code | a project or small plan chosen by the owner |

**Evidence from news-radar for each item:**

- 35: S1 (a one-line description) took a repair cycle because of a literal reading of the goal. The document: multi-agent systems consume "roughly 10-15x more tokens", and a simple request should not trigger an expensive path. (The figure comes from a research system at Anthropic, not from code-building tasks; I do not carry it over as a measure for our project.)
- 36: eight verified tasks, and the score does not separate (199 of 200 "useful"). The manager discovered it itself and started a measurement plan; the item makes it part of the planning method.
- 37: 8 reviews failed out of 14, and what stopped the looping was the owner's line in `reviewNotes`. The document: the evaluator-optimizer pattern is avoided when the criteria are subjective or unclear. Our evidence still comes from a single project.
- 38: we have 20 executions and 20 reviews for eight tasks, and we do not have the same work in a single session. Without this comparison, "the manager is worth its cost" is an opinion, not a measurement. The decision framework in the document places a project like news-radar (one domain, predictable steps) with a single agent or a sequential path.

**Proposed order:** 36 and 37 together (text only, one small release). 38 when the owner chooses the plan. 35 after his decision, and preferably after 38, because its result says where the review is paying its cost.

**What I did not take from the document:** the figure 90.2% (p. 14) concerns tasks that branch into independent directions in parallel, not building with a single writer. And the collaborative and decentralized patterns do not suit a project that requires a single writer and a clear chain of responsibility.

## My assumptions until the owner decides

- The coordinator delegates as the owner records in the team. The measurement has appeared (see the live run notes) together with a recommendation; the decision has not been taken, so nothing changes.
- Item 9: the owner confirmed on 4 December 2026 that it is covered. Implemented in v0.6.0.
- The owner notification is disabled by default and is enabled on his word.

## Risks, and how I would know I am wrong

| Risk | Signal | Response |
|---|---|---|
| Untested layers stacked on top of one another | a failure in phase 0 | the plan stops and v0.4.0 is repaired |
| The assessment becomes a ritual | it comes out "no need" always, or proposes tools with no note supporting them | review the first three real plans; if it changes nothing, it is softened to optional |
| Git detection raises false alarms | a halt on a task that did not touch Git | check what changes in `.git` without a commit, before relying on the comparison |
| Too many notifications | more than one notification for the same event | one event, one notification, and no notification for routine events |
| The Claude guard gives excess confidence with Codex | the team is switched without a warning | item 8; and until it is built, a warning line in the manager's instructions (phase 1) |

## A change note from the owner (5 December 2026, during the live trial of v0.7.0) — drafted and built in v0.8.0

**Item 40: the manager's constraints in a separate file, and simplifying them.** Recorded as the owner said it; the drafting is postponed on his instruction: «لا تصيغ الآن» [do not draft now].

- The owner's words: «المفروض المدير يرد بناء على الخطة وما ينحرف عنها. المفروض ما أتدخل إلا على مشاكل كبرى» [The manager should respond based on the plan and on whatever deviates from it. I should intervene only for major problems.] Then: «انت عقدت القيود» [you drew up the constraints]. Then: «سجله ملاحظة للتعديل وحدد القيود له حطها له في ملف منفصل» [record it as a change note, and set the constraints for it and put them in a separate file].
- Required at execution: define the manager's constraints and put them in a separate file for it. What the constraints are and how they are written is for the owner to decide at drafting time; it is not assumed here.
- What it raised, from the live trial on csvstat (the evidence is in the manager's file `csvstat-director-070-acceptance-evidence.md`): the test halted over a temporary file that the coordinator wrote under `/private/tmp`, with a broad stop condition in the trial's text; the manager's question about the team even though it is recorded; and the owner having to reply to the coordinator's copy of its sub-agent's question.

**Added to the note (5 December 2026, 01:14):**

- **Approved by the owner: «قرارك سليم ضيفها بالملاحظات عشان التعديل» [your decision is sound, add it to the notes for the change]:** what is recorded is not asked about a second time. The choice of team remains the owner's decision for each plan; if the plan is new and no team is recorded for it, it is asked once, as it is today; and if one is recorded for it, the question is not asked again. The same applies to the sessions and the owner's previous answers.
- **Correction to what was written above:** "the manager's question about the team even though it is recorded" in the live trial was most likely caused by the trial's text ("ask me who works as usual and do not assume", and the option of the two agents), not by the product. There is no evidence that the manager repeats the question on its own.
- **Presented to the owner and not yet approved:** a list of constraints of ten points (four stop cases, three prohibitions enforced by the mechanism, and three rules "decide and record"), based on research into best practices (`/home/claude/work/research/manager-constraints.md`, about 30 sources; the Anthropic figures were verified by the lead against the source, and the rest is from the researcher's report). Of these, only the point above has been approved so far.

**Status:** ~~Recorded only. No drafting or building before the owner asks.~~ The owner asked for it («حط خطة ووجه أوبس يشتغل عليها» [put a plan together and direct Opus to work on it]) and it was built in v0.8.0; point 7 was updated in v0.9.0 after the guard was built.

**Built from it in v0.8.0 (5 December 2026, after the owner asked for a plan that Opus would build):** `CONSTRAINTS.md` in each manager's folder, with the ten points that were presented (four stop cases, three that the mechanism holds, with a statement of what is expected of them today, and three "decide and record"). The manager reads it first, and `AGENTS.md` refers to it. It is the owner's file: `refresh` does not overwrite his edits. The approved point above ("what is recorded is not asked about a second time") is point 9 in it. The temporary file in the temporary agent's folder is no longer a reason for a stop in any text given to the manager.

## Execution rules

As in previous releases: the type check and the tests are green, an evidence log in `docs/evidence/`, an entry in `EXECUTION_LOG.md`, a patch against the previous release, and installation instructions that the owner pastes into the package session on his machine. No live success is claimed that has not been observed.
