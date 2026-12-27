# Design 0.16.0: the work goes on

The third version of `docs/PLAN-0.14-0.17.md`. 0.15 lets a plan start without the owner. This one lets a stage run to its end and the next one
begin, with one message to the owner instead of many questions. **Everything here holds only while the mandate is active** (`alone()` in
`src/director.ts`). Without one, in shadow, suspended or revoked, each behaviour is that of 0.15. In shadow and after a revocation the one thing
left is what was kept for the owner before: they are told of it at once.

## Records

- `review-list/<L1>`: what one task left for the owner. `held: true`: the task waits for them; without it the task is accepted and the entry is
  only to look at. `decided` has their words; `result` says what became of it; `asked` counts how often it came to them.
- `question/<Q1>`: with the recommendation. `by: "engine"` and `exit` are the engine's own question about a stage's exit checks.
- `exit-run/<stage>:<commit>:<checks>`: one run of a stage's exit checks.
- An inbox record of type `letter`: the one message. `waits` names each need by a key; a key told once is not told again.
- On a task: `held`, `entry`, `taking` (the owner takes it and its work is on its way back), `dropped` (their decision took it out of the plan),
  `answers` (entries it puts right). On a plan's delivery: `stands`, `on`, `aside`.

## A task that used up its repairs

It is set aside as accepted, `via: "mandate"`, when all of this is so; otherwise it is held.

- A review failed it, its machine checks passed on that very source, at least one check ran, and the project is still that source.
- Every blocking finding of that review has the risk `other`. `security`, `data_loss`, `unsaid`, or a record without risks: held.
- Nothing that judges the work was changed.

It applies to every plan of a stage while the mandate is active, also one the owner approved in person: they are away in both cases. A task that
had stopped before the mandate was given is taken up too.

**Held work leaves the project.** Delivery is a condition of the mandate, and its gate sends nothing while another task's work is in the
project. So the engine keeps that work as a commit on a ref of its own (`refs/director/held/...`, no branch, never pushed, never removed) and then
puts the files back as the branch has them. HEAD does not move. Files that look like secrets are not kept there either: delivery stops, as at a commit. Its exit is `.git/info/exclude`: an edit of `.gitignore` is a change of the project.

| The owner says | A task that is held | An entry to look at |
|---|---|---|
| `--keep`, checks pass | Taken: its change comes back on what was done since, its machine checks run again on that, then it is theirs, in their words. A conflict or a failed check brings it back to the list | It stays as it is |
| `--keep`, checks do not pass | Left out, with what waited for it: a failed check is never accepted | - |
| `--fix` | Out of the plan with what waited for it; the entry is open until a task names it in `answers` | The same; its work stays on the branch |

An open `--fix` keeps its stage from closing by itself. A new plan that leaves it out fails `as_agreed` by code, and the decider is told that a task
which answers one is in the stage by the owner's word. A finding the owner decided on no longer counts as an open danger: they were shown it.

## At once, or together

The line: **what stops everything, or gets worse with time, is told at once. What waits only for the owner's opinion is told together.**

| At once, as before | Together, in one message |
|---|---|
| a suspended mandate; a delivery stop; a run or a decider T3 does not show, or that asks in its session; a protected file or Git changed by an agent; source that drifted; two reviews that judged nothing; a shortage of runs; a check of a stage that left a process running | held tasks; the manager's questions; a stage that is the owner's to close; exit checks that used up their rounds; the review list |

The message goes when no move is left that is not the owner's (`othersMove`), when the engine closes a stage, and at the end of the main plan. A
question with no next plan is taken, after ten minutes, as the manager waiting for the answer. A plan the mandate did not pass is told by itself, as
in 0.15, and within the message when both come in one step; added tasks it did not pass wait while the plan in force has work left. "The plan is complete" is no longer told to the owner under a mandate.

## A stage

`exitChecks` have the form and limits of a task's checks and run through the same supervisor, in the project, on the delivered branch. They run
when the stage's plan is complete, nothing of it waits, and its work is committed (and, for a pull request, pushed and opened).

- **Once for each delivered commit.** Once more after the owner answered about it, because they may have put right what a check needs.
- **They pass:** the engine closes the stage, with the checks, their times and the commit as the evidence. With `ownerSees` it asks the owner instead.
- **They fail:** the manager gets the output. A stage can take several plans and fails until the last, so rounds are counted from the first plan
  that says `"ends": true`. After 3 such plans (`EXIT_ROUNDS`, as many as a task has), or 8 in all (`EXIT_PLANS`), it is the owner's question and no plan of the stage passes the law
  until they answer; the answer starts the count again.
- **They judge nothing** (a program that does not start, a time limit for the first time, a check that writes in the project): tried again after a
  minute, 3 times in all, then the same question. A run cut by a crash is a try too: a check can be what ends the engine.
- **Same reading, same protection.** They are read as a task's checks are (`judges`). What code knows to judge them must be under `protectedPaths` of
  every plan of the stage; what it can only guess is given to the decider with each plan. A command that can never fail (`npm test || true`) is refused
  with the main plan. Before the engine closes, it looks once more: a judge that Git does not show, one that a plan the owner approved changed
  without protecting it, or a package script that can never fail, makes the closing theirs.

## Where the next plan starts

The last delivered branch, merged or not. `holds()` proves the exception: the approved base holds the work when the last commit is its ancestor,
or when merging it would change nothing (a squash). A branch removed here starts from its commit. A branch that was moved, or a commit that is gone, is a
problem that names itself, never a guess. A pull request is opened against that other branch and says so; when the base holds the work by then,
against the base; when the remote no longer has that branch, against the base, saying that it holds that work too. GitHub moving a request to the approved
base is not a stop. Nothing merges, nothing is pushed to the base, no history is rewritten.

## The manager is woken

A complete plan, a closed stage, an exit check that failed, an answer and a decision each wake it. One with a move in front of it is reminded after
10, 40 and 100 minutes (`REMIND_AT`); with the last the owner is told, once. This now covers the middle of a plan and a decision that came
back, where 0.15 told both at ten minutes. A clock runs only while the thing can be done: not while the owner stopped the work or the mandate is
suspended, and not before an allowance returns: it starts at the first look after that. A stage whose checks cannot run says why in the report and in the manager's next move. The relay stays while the mandate is active and a stage is open. With nothing in flight it reads one number of the
database between steps, and takes a step (local, no T3) once a minute.

## Bounds, and where the owner sees them

3 rounds (or 8 plans) and 3 tries of exit checks, the three reminders: in the summary of the main plan and in what `mandate --grant` prints. None stops work without a question or a message.

## Left out

- Holding a task for another reason than its repairs (a protected file, a commit by an agent): told at once, as before.
- Closing a stage whose plan names no delivery: there is no delivered branch. The manager asks.
- Taking back a question. It is answered, or it stands in the list.
- A picture or a look: `ownerSees`.

## What the review found

An independent review before release found five faults that would have mattered, and more that were small. What each changed:

- **The project is the owner's folder too.** Work moved out of it took along what they had changed after it was judged. Now every move and every commit
  under the mandate first compares the project with the last look at that task's work (`changedMeanwhile`; files on no list by `hiddenSeen`),
  before and after staging, and stops with the names. The move itself is `git read-tree -m -u`, which moves nothing when a file is not as it was
  staged; what is in the way, ignored files too (Git would write over those), is looked for first (`inTheWay`). It does not follow submodules. The merge back is made in Git alone
  (`merge-tree`), its tree is kept, and a stop in the middle knows the files of that tree. Work kept twice has two refs.
- **Rules of ignoring.** Files that show only because the work took a rule out stay where they are and are not kept with it; taken back, they are named
  before anything is committed. What it built under a rule it added goes with it (see the second look).
- **Whose move it is.** An open question the owner knew of stopped the clocks of the manager's own move. Only what the owner alone can move does.
- **What judges a stage** is read with what each plan changed or removed, by folder too. What
  code can only guess at (`node app.js` may be the work itself) does not keep the stage open; the evidence names it when a plan changed it. An open danger the mandate was not given over leaves the closing to them. A task that may write such a judge is said to the decider and in the evidence.
- **Whose T1.** A question keeps its plan, and the entry it is about. Only that one is answered by the decision on the entry.
- **Ends to everything.** A plan that delivers nothing is a round. Eight plans that never say `ends` are the question. A check that ends the engine is a try.
  Reminders come one at a time, so a computer that slept begins with the first.
- **Work the owner turned down** (`abandon --drop-work` with their words, or a request closed unmerged, read again before the start) is passed over. When later work stands on
  it only they can say where to start: `approve --from-base`.

## The second look

The same reviewer tried to break those repairs in the joined 0.17.0. Three of them had brought faults: two let undelivered work pass or lost work, one stopped
ordinary work. For each guard the tests now hold both sides (`tests/v0.17.0-review.test.ts`).

**Nothing is hidden from Git.** What held work built under an ignore rule of its own was hidden by a line in `.git/info/exclude`. The line outlived the
task, so a later task that wrote there passed its checks from the disk and was never committed. Now it is renamed, whole, into `.git/director-held/<task>/<commit>/`
(found with `git rev-parse --git-path`), on record before the move, and back when the work returns. It is never copied, never put over something and never removed. When
the work done since put something in its place, the task returns to the list. Lines an earlier build wrote are taken out.

**A file Git ignores is not on the branch, whoever made it.** Three places, because the same fact weighs differently:

| Where | What happens | Why so |
|---|---|---|
| A name in the plan's `files` | The plan goes back by code (`checked`); when a rule came later, the task's checks fail (`on-the-branch`) and the worker puts it right | The plan says it is to be made. No opinion is needed, and nobody is asked |
| A name only in the worker's report | A fact for the reviewer (`notCommitted`), who fails the task when a criterion needs it | Reports name outputs and local settings all the time: a stop here would be false most of the time |
| Beside the exit checks | In the evidence. A doubt, so the owner closes, when it was last written while a task was at work that is not in the plan any more | They run in the project folder. A build a finished task made is ordinary; one nobody will deliver is what the check may be passing on |

Dependencies, caches and logs (`node_modules`, `.venv`, `.next`, `*.log` and the like) are left out of the last two.

*Exit checks are not run on a clean checkout of the commit.* It would be the stronger proof, and most projects would fail it: a fresh folder has no `node_modules`, no
`.env`, no local database. Linking those in makes it neither clean nor simple. So the evidence says what else was there. **What this does not see:** a check that passes
on an ignored file which a finished task, or the owner, left there; it is named in the evidence, and the stage closes.

**A failing check that writes** (a report, a lock file) was taken for the owner's change, and stopped everything. The work is now what the project is after its checks.

**Work that is done is the start of the next plan** also when its plan was abandoned: that is how the rest is planned again. It is left out only by the owner's words
(`abandon --drop-work --owner-said`) or a request they closed. The decider is told of what a plan does not start from (`passedOver`), and the owner's next message names it, once.

**For a commit, a file put back as the branch has it is a change too:** what was verified would not be in it.
