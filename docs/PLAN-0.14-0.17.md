# Plan, 0.14 to 0.17: the work goes on without the owner

Written 2026-12-27. The owner's aim, in their words: "هدفي انه يشتغل الين ماينتهي عشان اكون بعيد عن اللوب" (it works until it is done, and I am out of the loop).

## Why

Read from two projects' records (510 runs, 347 hours):

- 40 plans were approved, nearly always with one word. 20 tasks stopped at their repair limit and the owner took all 20 as they were.
- Work stood still 73 hours waiting for the owner, and 85 more between the end of one plan and the next plan's summary. Agents worked 128.
- The approvals did not prevent drift: one project ran its first real agent in its seventeenth approved plan.
- In 250 reviews the reviewer was never given the list of files that changed.

So: the owner writes the law once, the engine and an independent decider apply it, and the owner gets the hard cases together at the end of a stage.

## Rules for every version

- `AGENTS.md` holds. No runtime dependency. The package stays small: extend what is there before adding a file.
- Without a mandate every behaviour is as in 0.13.15. A record of 0.13.15 opens, and its plans go on unchanged.
- The owner's decisions stay recorded with their words. A decision taken under the mandate is recorded as the mandate's (`via: "mandate"`) and never as the owner's.
- Nothing merges into the base branch. Nothing is published beyond the delivery the owner approved.
- No limit may stop the work silently. A new way to stop is written in `EXIT`, in the property test's owner policy and in the plan summary.
- Uncertain counts as no: a missing or unknown value never lets the work go on by itself.
- Every send to T3 goes through the existing outbox, marker, receipt and absence proof. There is no second way to send.
- Tests first. No test reaches a real host or runs a real `t3`. No personal path, topic or secret in the repository.

## 0.14.0: safety

1. **Access.** The adapter reads `runtimeMode` of a session from `t3 thread show --json` (present since T3 0.1.13; the fixtures hold it). It is kept on the attempt at each send (`access`) and shown in the report for each active session. `full-access` is named as no isolation. An absent field is `null` and is said as unknown. Nothing is refused for it in this version.
2. **What changed, for the reviewer.** The review contract carries: `files` (what the plan expected), `protectedPaths` and `mayChangeProtected`, and `changed`: every path that changed since the task's FIRST send (not only the last repair), at most 200 with a count of the rest, with `outsidePlan` and `unreported` (named by none of the task's reports). The review protocol, short and long form together, says: read those files; say in the summary what each one outside the plan or unreported is; being outside is not a finding in itself.
3. **Risk.** A finding carries `risk`: `security`, `data_loss` or `other`. The engine keeps it. A blocking finding without a known risk is kept as `unsaid`. Nothing acts on it in this version.
4. **History of rounds.** Each attempt keeps a bounded copy of its own result (`result`): for an execution its status, summary and files; for a review its status, criteria and findings. Before this only the last round was kept, on the task.

Accept when: a test plants a file the executor did not report and the review message names it; after a repair the message still names what the first run changed; an old record opens and reports.

## 0.15.0: the mandate

1. **The record.** `./director mandate --grant --owner-said "WORDS"`, `mandate` (show), `mandate --revoke --owner-said "WORDS"`, `mandate --shadow --owner-said "WORDS"`. It is bound to the approved main plan's hash, the team on record and the delivery the owner last approved (mode, remote). It is refused without an approved main plan or a recorded team. It ends when the owner revokes it, when the main plan is replaced, or when every stage is closed.
2. **Isolation is a condition.** Granting, each approval under it and each send under it read the access of the coordinator's and the reviewer's sessions. `full-access` or unknown refuses, unless the owner said the agents run on a machine of their own (`--machine-isolated`, recorded with the same words). A mandate that loses its isolation is suspended, not revoked: the plan in force stops sending, the owner is told once, and it goes on by itself when the access is right again.
3. **The law.** A plan under the mandate goes on without the owner when all five hold:
   - `in_stage`: it serves the main plan's current stage. Code, then the decider.
   - `reversible`: it delivers on a branch exactly as the mandate allows, and no task publishes, buys, deletes outside the project or touches keys. Code for the delivery, the decider for the tasks.
   - `checked`: every task has a machine check, the files that judge are protected, and the limits cover the worst case. Code.
   - `no_open_danger`: no earlier work of this stage has an open security or data-loss finding. Code.
   - `as_agreed`: it changes nothing agreed with the owner: the specification, the order of stages, the team. The decider.
4. **The decider.** An independent run on the reviewer's session (never the manager's or the executor's), read only, with the main plan, the stage's exit condition and the plan. It returns for each criterion `pass` or `fail` with the evidence it read. The engine computes the outcome from the criteria; it does not take a verdict. Missing or unreadable counts as `fail`.
5. **The outcome.** All pass: approved, `via: "mandate"`, with the decision's id. A failure code can name goes back to the manager at once and costs no run. A failure of the decider goes back to the manager once, with the reasons; the second for the same stage is the owner's question.
6. **Shadow.** In shadow mode the decider runs and its decision is recorded, and the owner still approves. The report says how often the two agreed.
7. **The team stays.** Under a mandate the team on record carries over to the next plan without being said again.

Accept when: in the scripted T3, two plans in a row are written, decided and carried out with no owner act; a plan outside the stage, one that changes the team and one on a `full-access` session are each refused for the right reason; a crash at each step of the decision leaves one decision and one approval.

## 0.16.0: the work goes on

1. **The review list.** Under an active mandate a task that used up its repairs is set aside, not stopped: it is `accepted` with `via: "mandate"`, its finding kept, and an entry is made in the review list (task, plan, stage, finding, risk, source). No new repair is opened by itself. This holds only when its machine checks pass on the reviewed source and no blocking finding is `security`, `data_loss` or `unsaid`.
2. **Otherwise it is held.** The task waits for the owner, and so does what depends on it. Everything else goes on.
3. **One message.** A question of the manager or a held task does not reach the owner while other work can go on. When nothing can go on, or a stage ends, the owner gets one message: the questions with the manager's recommendation, then the review list. `./director list` shows it; `./director list --decide ID --fix|--keep --owner-said "WORDS"` settles an entry.
4. **A stage closes by its checks.** A stage of the main plan may carry `exitChecks` (machine checks) and `ownerSees: true`. Under a mandate the engine closes a stage whose plan is complete and whose exit checks pass on the delivered branch. A stage without `exitChecks`, or with `ownerSees`, is the owner's to close, as today.
5. **The next stage starts from the last branch.** The base of the next plan is the branch of the last one, merged or not.
6. **The relay stays** while a mandate is active and a stage is open, so a manager that ended its turn between two plans is woken.

Accept when: a task fails on purpose, the stage runs to its end and the list reaches the owner once; a security finding holds its dependents and nothing else; a stage whose exit check fails does not close.

## 0.17.0: the interface

`./director view`: a local web page, read only, for every manager the owner names. Four screens, in Arabic, right to left, with live updates.

| Screen | Holds |
| --- | --- |
| Home | every project: its stage, what runs now, whether the relay is alive, what waits for the owner |
| Project | the stages, the plans, the review list, search and filters |
| Plan | a timeline with a lane for each role, real times, where the time went |
| Task | what was asked, files changed, checks, the verdict of each round, the events |

- Its own files: `src/view.ts` and `src/view/`. One command in `src/cli.ts`. No framework, no build step, nothing fetched from outside.
- It listens on 127.0.0.1 only, answers GET only, checks the Host header, and sends a strict content policy. Every text from an agent is shown as text, never as markup.
- It opens records read only and never writes, starts, sends or approves. Approvals stay in the chat, with the owner's words.
- It shows only fields it knows by name. The owner's notification command and topic are never read into it.
- Nothing is estimated: a run whose end is not on record says so. The end of a run is when the engine saw it, and the page says that. Cost is not on record and is not shown.
- It reads records of 0.13.x too: what a version did not record is said as not recorded.
- `./director view --snapshot FILE` writes the same page with its data inside, for a look on another device. Refused inside the target project.

### What 0.14 to 0.16 will record, for the interface

Kinds and fields the page reads when present and does without when absent:

```
attempt.access        "full-access" | "auto" | "auto-accept-edits" | "approval-required" | null
attempt.result        execute: {status, summary, files[]}   review: {status, criteria{}, findings[]}
finding.risk          "security" | "data_loss" | "other" | "unsaid"
task.changedAll       {files[], more, outsidePlan[], unreported[]}     since the task's first send
mandate/main          {state: "active"|"shadow"|"suspended"|"revoked"|"ended", mainPlan, said, at, why?, machineIsolated?}
decision/<id>         {id, planHash, stage, at, criteria: {in_stage|reversible|checked|no_open_danger|as_agreed: {verdict, by: "code"|"decider", evidence}}, outcome: "go"|"back"|"owner", shadow?, owner?: "approved"|"refused"}
review-list/<id>      {id, taskId, planHash, stage, finding, risk, at, decided?: {as: "fix"|"keep", said, at}}
question/<id>         {id, taskId?, stage, text, recommend, at, answered?: {said, at}}
event plan_approved   via: "terminal" | "chat" | "mandate"
```

## Later, not in this plan

- The relay on Linux (systemd), needed before a project moves to a machine of its own.
- Pictures taken by the reviewer and checked by the engine, for screens.
- A named substitute when a team member's allowance runs out. Until then the work waits for the allowance.

## How it is built

- One engine version at a time, each on its own branch from the one before. The interface is built beside them, on its own branch from 0.13.15.
- Each version: a short design (`docs/DESIGN-<version>.md`), tests, code, the guides and skills it changes, `CHANGELOG.md`. Then a review by an agent that did not write it, then repairs, then the full suite.
- Nothing is pushed, installed or tried on the owner's machine without their word.
