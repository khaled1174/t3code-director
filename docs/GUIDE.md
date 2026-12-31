# Project Director — the full guide

The reference for everything the manager and the engine do. The [README](../README.md) is the short version: what it is, how to start, and what is and is not guarded.

## Roles and folders

| | Where | What it does |
|---|---|---|
| **The manager** | its own folder, a separate project in T3 | plans, writes every prompt, judges the evidence, decides the next task |
| **The coordinator** | a session in your project | executes the task and runs its sub-agents |
| **The reviewer** | a second session in your project, on a different model | reads the same files and gives a report; does not edit |
| **The engine** `director` | inside the manager folder | the manager's ledger and referee: it records every dispatch, runs the machine checks, and blocks a task until its predecessor has been verified |

- **Your project stays clean:** no file from the manager or the engine is written into it. The coordinator's and reviewer's instructions reach them with each prompt.
- **The manager folder is separate:** it holds only this project's instructions, skills, plans and record.
- **Another project = another manager** with a clean context, started with one command. Do not copy an existing manager folder.

## Requirements

Node 22.22.3 and a working T3 CLI on the server machine. `node:sqlite` in this Node version emits an Experimental warning; the version is pinned, and the tests include a real database. There are no runtime dependencies outside Node's built-in libraries; TypeScript and @types/node are development tools only. The paths in this section and the next are examples: write the folder where you put the package and a folder of your own for manager folders.

```sh
cd "/Volumes/work/project/project-director"
npm ci
npm test
npm run typecheck
npm run demo
bin/director help
```

`npm ci` installs the development tools named in `package-lock.json`, which the tests need; it writes only inside the package folder. The T3 CLI can be set with `T3_BIN`. The default is `~/.t3/bin/t3`. Nothing is installed globally, and no daemon or scheduled job is created automatically.

## Getting started

**Once per project:**

```sh
"/Volumes/work/project/project-director/bin/director" new --dir "/Users/owner/director-managers/my-app"
```

The program's path, with `bin/director`, is inside one pair of double quotes, and so is the folder after `--dir` (and after `cd` above), so that a folder with a space in its name works. Add the new folder as a project in T3 and open a session in it. This is the manager session.

**Or leave the setup to an agent:** paste the text of `prompts/start.txt` into any T3 session you have, as it is: there is nothing in it to fill in. It asks you one question (the project folder and the goal), then gets Project Director into `~/t3code-director` if it is not there yet, creates the manager folder in `~/director-managers/`, registers it in T3, opens the manager session, sends it the start message, and gives you its link.

**Then one message to the manager:**

> Start. Project folder: `/path/to/my-app`. The goal: … (or: the plan in `plans/plan.json`)

The manager uses the T3 tools in its session and finds the project, then **asks you one question: who does the work**, and lists what is actually available in T3:

- **The coordinator:** which agent, model and effort. It is the only session the manager talks to, and it does not execute tasks itself: it distributes each task to sub-agents, checks what they return, merges it, and replies to the manager.
- **The sub-agents:** which agent, model and effort, and how many at once. The manager records your choice in your exact words (`./director team`), and the record sends it to the coordinator with every task and every repair.
- **The reviewer:** which agent, model and effort, preferably from a different model family.

No default and no choice carries over from an earlier plan; «اختر أنت» [choose for yourself] is a delegation for this plan only. **You can change the team whenever you like, just by saying so**, for the whole plan or for a single task, without a new approval: «خلّ الوكلاء الفرعيين Codex» [make the sub-agents Codex], «المهمة T3 على Opus» [task T3 on Opus], «غيّر موديل المنسّق» [change the coordinator's model]. All the relationships, and what the record enforces, are in [docs/RELATIONSHIPS.md](RELATIONSHIPS.md). After that it creates the sessions (on the project folder itself, not in a worktree), runs `adopt`, finds its own session, records the plan, and shows you its summary.

**Then one word from you in the chat:** «موافق» [approved]. The manager records it verbatim (`approve --owner-said`) and starts. You need no terminal and no IDs.

- **The approval is your decision.** What goes on under a mandate of yours ([below](#the-mandate)) is recorded as the mandate's and never as yours. The manager cannot record your approval without your exact words, and the words are saved next to the hash of the plan you approved. You can also run `./director approve --hash …` yourself from a terminal.
- This is a textual barrier, not a technical one: a manager that breaks its instructions can write words you never said. The record shows this at review time but does not prevent it. (This is the guarded level.)
- `./director` inside the manager folder is pinned to that folder's record and rejects `--state`. A copied folder is refused until you say the move is intended (`rehome --reason`).
- After updating the package, `./director refresh` in the manager folder updates its instructions and skills. It does not touch the record or the plans. Since 0.13.1 anything in its way is named before anything is written, and `./director refresh --check` says what it would do without writing; since 0.13.3 that includes a folder it would have to make inside one it cannot write. What a refresh guarantees (0.13.3, as `docs/DESIGN-0.13.2.md` says it): a failure before the renames begin changes no file; a failure among the renames can leave some files replaced and others not, the index last, and running `./director refresh` again completes it. Since 0.13.2 it writes only what changes: a file already as this version ships it is not touched, and a read-only file it would have to change is named as in its way. Since 0.12.2 `new` and `refresh` record the hash of each file they write (`.director-furnished.json` in the manager folder): a file that still has that hash holds nothing of the manager's and is replaced with no copy; an instruction file, prompt template or skill that the manager changed is kept beside the new one as `X.before-refresh`, and a later one as `X.before-refresh.2`, `.3` and so on, so a kept copy is never overwritten. A manager folder from before 0.12.2 has no such record, so every file that differs from the new text is kept once.
- While the install script replaces the package (since 0.12.2) it leaves a file `.upgrading` in the package folder, and every `./director` command refuses to start until the script has finished (exit status 3, one sentence that names the version being installed). A file left behind by an install that was killed locks nothing: it is ignored when the process it names is gone, and in any case once it is half an hour old. A process that was already running when the package changed (a command waiting for the record, the relay) acts for the version it loaded only: when it next takes the record it finds the package changed, does nothing and ends, and the next command starts again with the new code. Both are code of 0.12.2, so they protect upgrades from 0.12.2 on: during the upgrade to 0.12.2 itself, give no work to the managers while the install runs. Since 0.12.3 a command that started before the mark and waited (for T3, for a fetch, for a busy record) is refused too, before its first write or when it would take the record: an `adopt` that was waiting creates no record. A command that already holds the record for work (a dispatch sending its task) finishes and records what it did, and the install's hold waits for it. Every refusal for an upgrade exits with status 3 and one sentence. This part protects upgrades from 0.12.3 on.

## Your first real run

- **Start in `branch` delivery mode.** In the plan, `"delivery": {"mode": "branch"}`: the engine commits each verified task on one branch and pushes nothing. Move to a pull request once you have seen a plan through.
- **After the install, look once:** the version line (`./director help` says `Project Director v0.16.0`); `guides/` in the manager folder (`start.md`, `team.md`, `stops.md`, `map-and-skills.md`); `./director report` itself; and, once a plan has open tasks, whether the relay is running (the last line of the report then says `المتابعة التلقائية: تعمل`, or that it is stopped and which command starts it).
- **`./director report` is the truth; a notification is only a nudge.** A notification outside T3 tells you once that something waits for you; what it is and what you can do is in the report. When the two seem to disagree, the report is right.
- **When the install stops on a failed test,** nothing was changed: it stops before the package is touched. Run the same line again (one test of the suite can fail by chance; see the limits below). If it fails again, send the log it names.
- **The limits that stay:**
  - A notice of another kind than a shortage or a delivery stop (a task stopped, a run that ended with no report, a question, the manager idle) that was made before you or the manager acted can still reach you after you acted: it is a message about something already handled. Check the report.
  - A stop of the process in the middle of a refresh's renames can leave some files replaced and others not; `./director refresh` again completes it.
  - A pull request's description edited just before a stop of the process may be sent once more after the restart (the same request, the same text).
  - A remote that is not on github.com cannot be delivered as a pull request.
  - A run that T3 cannot show (`run_unavailable` and its kin) is told once per run: when the reading comes back and fails again, there is no second message, and the report shows it. (Told at every return, a connection that fails every other reading would message you every other cycle.)
  - A delivery stop whose facts change and change back while it stands (A, then B, then A again) is told for A and for B, not a second time for A.
  - Nobody has yet tried: a live run in T3, a real GitHub, the install script on macOS, or a notification reaching your device.

## The manager loop

```sh
# the direction for this send, on the form in prompts/direction-first.md
cat > direction-T1.md <<'EOF'
Since the last task: nothing; this is the first task.
Focus: the parser and its error for an empty file.
Watch: an empty file must not be reported as a missing one.
Done when: AC1 passes.
EOF
./director dispatch --task T1 --direction-file direction-T1.md   # sends and records it, and prints the run id
# the manager waits for the run with the T3 tool: t3_thread_wait
./director collect --task T1                       # collects the result, runs the checks, prints the evidence
# the reviewer's direction, on the form in prompts/direction-review.md
cat > review-T1.md <<'EOF'
Judge: AC1, by reading the parser.
Challenge: would the tests pass without the change?
Evidence: the director attaches the results of the approved checks on this source hash.
EOF
./director verify --task T1 --direction-file review-T1.md      # requests the independent review
# wait, then:
./director collect --task T1                       # the verdict: verified_done or needs_fix
cat > direction-T2.md <<'EOF'
Since the last task: T1 is verified; the parser now reports an empty file.
Focus: the summary line that T2 adds.
Watch: the summary must count an empty file as zero rows.
Done when: AC1 passes.
EOF
./director dispatch --task T2 --direction-file direction-T2.md   # the next prompt, written by the manager
```

- **`--direction-file`** is the manager's text for this run (`--direction` takes the same text inline, but a shell alters quoted text: inside double quotes it runs backticks and `$(...)` as commands). It guides how the work is done. It does not change the goal, the criteria or the approved checks, and it does not cancel them. It is saved in the record. Since 0.11.0 it is written onto the template for the dispatch type (`prompts/direction-first|repair|review|answer.md` in the manager folder), and the engine rejects a direction that is missing a field. The engine itself attaches the check results to the review.
- **`collect`** sends no prompt. The engine runs the machine checks itself, with no model.
- **`brief --task`** shows everything recorded about a task: the coordinator's summary, the result and output of each check, the reviewer's verdict and notes, and the next step. A new manager continues from it.
- **The project map** (since 0.12.0): a report may offer, in `learned`, up to five facts about the code that the next task would otherwise have to find again, each naming a path inside the project. The engine keeps them only once the task is `verified_done`, after the reviewer has seen them (the reviewer can keep one out, or remove one already kept, with `mapWrong`); every later execute and repair send carries them in a `<project_map>` part, as a memory and not as instructions. Before each send the engine judges each note against the folder of the session it is sent to (the project, or an authorized worktree): it leaves out a note whose path is not there, marks one whose file changed, and marks one whose file it cannot compare (a file over 1 MB) as such; a note learned in a worktree is kept with the hash of the worktree's file. A note is marked gone only when no authorized folder has its path. `./director map` lists the notes and `./director report` counts them, with how many paths are gone, files changed, or files the engine could not compare; `./director map --forget ID --reason "..."` removes a wrong one; nothing is added by hand. The map belongs to the manager folder and outlasts plans. Its limits (300 notes, 3000 characters per send, 5 offers per report) decide what is remembered and sent; none of them stops, fails or delays a task.
- **How you decide** (0.17.3): `CONSTRAINTS.md` in the manager folder says when to stop and ask you; `PRINCIPLES.md` beside it says what you usually choose, so the manager chooses the same way and recommends it to you. It is made once and no update touches it: put your own lines there. They give it no authority. It writes down what it expects you to say before it asks, and tells you after ten questions how often it was right.
- **What only you can write** (0.17.3): Codex on `auto` believes only what you wrote in its own session, not an approval your manager passes on. The manager gives you one short text for it before the first task; without it a task that touches a safety boundary stops while you are away.
- **The win hunt** (0.18.1): say to your manager "start a win hunt on APP" (or 10WH). It sends the coordinator the two messages in `prompts/win-hunt.md`, which tell it that a friend found a win of ten times in the app. That is a device to keep the search going, not a fact, and it stays out of plans, pull requests and reports. Each win is one plan and one pull request titled `10WH (10x Win Hunt): …`, measured before and after by a check the director runs itself, also in bad conditions, and ranked by size and risk. It is two rounds at most, each message sent once, and at most three wins built in a round; it ends after the first round when no win came back, or when you say one round (0.18.2).
- **Skills for the agents** (since 0.12.1): a skill says how this project does one kind of work. The manager writes it in `prompts/skills/NAME.md` in the manager folder, on the form in `prompts/skill.md` (`# NAME`, then `Use when:`, `Steps:`, `Watch:`, `Done when:`, at most 3000 characters), and a task names up to three in the plan (`"skills": ["NAME"]`). `./director skill check NAME` and `./director skill list` say whether each is in form. `./director plan` refuses a plan that names a skill absent or out of form, before anything is recorded, and stores each text with the plan, so the hash you approve covers it; the summary shows each text once. Execute and repair sends carry one `<skill name="NAME">` part per skill, after the task, with the text you approved even if the file changed since; the reviewer is told the names and that they are not criteria. A skill is never published. When a file differs from what was approved, `./director report` says so and names the remedy (put it back, or `amend`). Nothing about skills stops, fails or delays a running task.
- **The engine starts no work on its own.** Dispatching a task, a repair or a review is the manager's decision.
- **No direct dispatch with T3 tools:** a dispatch outside the record cannot be reconstructed, and it is not verified.

### The automatic relay

The manager may wait for a run within its turn, or end its turn. In the second case it needs someone to wake it, and that is the relay's job: a small process with no model that collects the evidence and sends the manager a message at each decision (evidence ready, checks failed, the reviewer's verdict, an agent asking the owner, completion).

- **When it cannot work, you are told** (0.17.2): if T3 does not answer it for five minutes you get one notification, and one more when it is back. Turn notifications on for each project (`./director notify --on`), or nothing reaches you outside T3.
- **It runs on its own.** Any command the manager runs on an approved, unfinished plan makes sure one relay is running; if it has died, the next command restarts it. It stops when the plan is complete. Under a mandate it runs until every stage is closed, also between two plans (0.16.0): idle, it asks T3 nothing.
- **It does not wake a manager that is already active.** If the manager's session is in a running turn, the event waits: the manager will collect it with `collect`, and a message sent now would queue behind its turn and arrive late. That is why waiting within the turn and the relay work safely together.
- `./director report` shows its status, and `./director watch --stop` stops it. Its log is in `instance/relay.log`.
- **On macOS it is run by the system, not by the session (since 0.13.15).** T3 closes a Claude session about two minutes after its turn ended and kills what the session started, a detached process too; before 0.13.15 that ended the relay just when it was needed. The relay is now started through `launchd`: nothing is installed, nothing starts at login, and it still stops when the plan is complete. Its environment is that of the command that started it.
- **`./director watch --check` says whether macOS can do it**, by running a short job the same way. Run it in a terminal, at the screen: macOS may ask whether `node` may read a folder or a network volume. The install script runs it for each manager. When macOS cannot, the session starts the relay as before, the report says so, and the manager waits inside its turn.
- **On other systems** the relay is started by the session, and T3 may end it with the session.

`./director watch` run from a terminal still works for anyone who wants it, and `watch --lead engine` restores the old automatic sequence.

### Manual binding (alternative)

`init --binding binding.json` still works for anyone who wants to write the binding by hand:

```json
{
  "environmentId":"actual-environment-id",
  "projectId":"target-project-id",
  "root":"/absolute/target/root",
  "manager":{"threadId":"manager-thread-id","projectId":"management-project-id","workspace":"/absolute/manager/root"},
  "sessions":[
    {"threadId":"executor-thread-id","projectId":"target-project-id","workspace":"/absolute/target/root","role":"executor","model":"actual-model"},
    {"threadId":"review-thread-id","projectId":"target-project-id","workspace":"/absolute/target/root","role":"reviewer","model":"actual-model"}
  ]
}
```
 The `approve` command is a clear step for the owner; it is not an identity proof that cannot be bypassed by an agent with the same OS account.

## The main plan

A project that takes more than one plan has an order: what comes first, what each stage gives you, and what ends it. Record it once, and no plan leaves it without your decision (v0.13.14):

```json
{
  "title":"The product",
  "source":"SPEC.md, section 26",
  "departures":"none",
  "stages":[
    {"id":"S1","title":"Engine and runner","usable":"I can run a small task with real agents","exit":"a real agent finishes a small task through it"},
    {"id":"S2","title":"Merge gate","usable":"merges are checked","exit":"a bad merge is refused on a real branch"}
  ]
}
```

```sh
./director main-plan --file plans/main-plan.json                 # shows the stages; prints the hash
./director main-plan --approve HASH --owner-said "..."
./director main-plan --close S1 --evidence "..." --owner-said "..."
./director main-plan --allow S2 --owner-said "..."               # one plan out of the order
```

Each plan then carries `"stage":{"id":"S1","closes":"which part of the exit condition it meets"}`, and `plan` and `approve` refuse one that is not for the current stage. A stage may also carry `"exitChecks":[{"id":"...","argv":[...],"timeoutMs":60000}]` and `"ownerSees": true` (0.16.0): what they do is [below](#the-work-goes-on). The report opens with the stage and what you can use today. The engine checks the stage a plan names; whether its tasks really serve that stage is for you to read in the summary, or for the decider under a mandate. Without a main plan nothing is refused, and each summary says that none is recorded.

## The mandate

By default each plan waits for your approval. Since 0.15.0 you can say once that plans inside a law go on without you:

```sh
./director mandate --shadow --owner-said "..."     # try it: the decider decides, you still approve, the report compares
./director mandate --grant --owner-said "..."      # from now on a plan inside the law goes on
./director mandate                                 # its state, what went on under it, the last decision with its reasons
./director mandate --allow --owner-said "..." --at-most "11 live sessions"    # permitted beforehand, for the current stage
./director mandate --withdraw A1 --owner-said "..." # one permission taken back
./director mandate --revoke --owner-said "..."     # over; nothing more of a plan it approved is sent
```

**The law.** A plan, or tasks added to one, goes on without you when all five hold:

| | Holds when | Who says so |
|---|---|---|
| `in_stage` | It is for the current stage of the main plan, and every task is needed for the stage's exit condition | Code for the stage, the decider for the tasks |
| `reversible` | It delivers exactly as the mandate allows, and nothing publishes, buys, deletes outside the project (a check's own temporary files are no matter) or touches keys | Code for the delivery, the decider for the tasks |
| `checked` | Every task has a machine check, what judges the work is protected and enforced, and the limits cover the worst case | Code |
| `no_open_danger` | No earlier work of the stage has an open blocking finding of security, data loss or unsaid risk | Code |
| `as_agreed` | It changes neither the specification, nor the order of the stages, nor the team | Code for the team and the models, the decider for the rest |

- **The decider** is an independent run on the reviewer's session. It is read only, never the manager's or the coordinator's, and costs the plan none of its runs. It says pass or fail for its three with what it read; the engine computes the outcome. What is missing, unreadable or not exactly `pass` is a fail.
- **What code finds goes back to the manager at once** and costs no run. The first fail of the decider in a stage goes back to the manager with its reasons; the next one is your question, until you answer it or give the mandate again (0.17.1). A run that ended with no answer is no decision: it is asked again, three times at most, then it is your question too.
- **What you allow beforehand** (0.18.0): the law stops at a live run with your sign-in, and rightly. Say once what is permitted, where and up to how much, and plans inside it go on. Your words are kept whole and the decider reads them; when you give a number, the engine holds it: what was spent and what the plan may still take must stay under it. It lasts until the stage closes (`--stage all`: every open stage) and never covers publishing, paying, passwords and keys as such, deleting outside the project, or merging. The count of what was spent is the manager's, and the decider looks it up where the plan says it can be read; no program of yours is metered.
- **A plan that could not be carried out** (0.18.0): when something outside the work stopped it, your manager may close it and submit one with the same aim (`abandon --replace`), twice in a stage. The decider sees both. It is refused when a task failed a check or a review or waits for you, so it is no way round a finding or a limit.
- **What the stages need of you** is asked in one question before the work (0.18.0), and a trial that needs a permission nobody gave is written down as not checked instead of standing still.
- **What it is bound to:** the main plan you approved, the team on record, and the delivery of the plan you approved last (mode, remote, base, draft). It is refused without them. The team then stays for the next plan without being said again.
- **Isolation is a condition.** Both sessions must have an access other than `full-access`, and T3 must say it. It is read at the grant, at each approval and at each send. Lost, the mandate is suspended: nothing is sent, you are told once, and it goes on by itself when it is right again. `auto` is the setting for these two. The manager's own session is not part of this: leave it as it was (0.17.1). On `auto` it may stop to ask you about each command, and then you are not away. If the agents run on a machine of their own, say so: `--machine-isolated`.
- **What it never does:** merge, close a stage that has no exit checks or that you said you look at first, publish beyond that delivery, make a repository, or answer in your place (`resolve`, `accept`, `abandon` but for the case above, `spend`, `notify`).
- **Open findings:** the grant names the ones that would hold the stage. `--knowing` says that you were shown them and give it all the same. A finding about security or data that you accept later holds the mandate in the same way; `accept … --knowing` says both at once, and your manager is told to ask you both in one question (0.17.3).
- **`pause`** stops it at once, for the next plans too, until `resume`. It ends when you revoke it, when the main plan is replaced, and when every stage is closed.
- **What the lists leave out:** files in folders such as `build` or `dist` that Git tracks are on no list of what changed. For a plan the mandate approved, the reviewer is told of them by name, and what it was not told of is not committed.
- A plan with `"review": "checks"`, or with a result that only you can judge, is yours to approve. So is one out of the stages' order.

| What the report says | The way out |
|---|---|
| The decision is yours | `approve --hash HASH --owner-said`, a changed version (yours to approve too), or `abandon --reason WHY --owner-said`: your question does not go away without your words |
| Let through, and not approved yet | It is tried again by itself; the report says why. Put the cause right, or approve it yourself |
| The decider's allowance is out | Nothing until it returns; the manager is woken after it |
| No judgement after every try | The same, or `mandate --grant` again and `decide` once the cause is gone |
| Suspended | Set both sessions to `auto` in T3; or `mandate --grant --machine-isolated`; or approve this plan yourself |
| The plan went on under a mandate that is not in force | Approve it yourself, give the mandate again, or `abandon` |
| Delivery stopped: `not_listed` | Files changed in a folder such as `build` or `dist`, which no list names, and the reviewer was not told of them as they are now. Look at them; put them back, or approve this plan yourself; then `deliver` |
| Committed here and not pushed | The same, then `deliver`; or leave the work on its branch |
| The decider's run is not settled | Answer in the reviewer's session, or `resolve --attempt ID --as stopped`, then `decide` |

### The work goes on

Since 0.16.0 an active mandate also carries a stage to its end and begins the next one. You get one message, when a stage ends or when nothing goes on without you, and one command shows it all:

```sh
./director list                                              # what was done, what waits for you with the recommendation, then the review list
./director list --decide L1 --fix --owner-said "..."         # done again, by a task of the next plan or an added one
./director list --decide L1 --keep --owner-said "..."        # it stays as it is; a task that waited is taken as it is
./director list --answer Q1 --owner-said "..."               # your answer to a question
```

- **A task that used up its repairs** no longer stops the plan. When its machine checks pass on the very source that was reviewed and its finding puts no security or data at risk, it is set aside: committed, and on your review list. It is recorded as the mandate's and never as accepted by you, in the report, the commit and the pull request.
- **Otherwise it is held**: it and what depends on it wait for you, and the rest goes on. Its work is kept as a commit outside the branches and leaves the project meanwhile. Only its own files move: a file that changed since the engine last looked at the work is named to you, and nothing moves until it is out of the way. What it built under an ignore rule of its own goes too, whole, to `.git/director-held/`, and comes back with it; `list` says where it is. `--keep` brings it back on what was done since and runs its checks again; `--fix` takes it out of the plan. A task whose checks fail is never taken: `--keep` then leaves it out.
- **`--fix` is a fact the manager must act on**: the entry stays open until a task names it, a plan that leaves it out is sent back, and the stage does not close.
- **A run that gave nothing to judge costs no round** (0.17.1): one that ended with no report, twice for one task at most, and a review with no verdict that is done again. Nor does one that was blocked before it did anything (0.17.3), twice for one task at most: Codex's own safety review refused it, for example, and no file and no sub-agent shows that it began. The run limit is set to the rounds, and none of these is one.
- **The manager's questions** come with its recommendation (`./director question`, which is the manager's) and stop nothing.
- **A stage closes by its checks.** When its plan is complete, the engine runs its `exitChecks` on the delivered branch, once for each delivered commit, as it runs a task's checks. They pass, and nothing of the stage waits for you: it is closed, with the evidence. They fail: the manager plans the repair; three plans that were to end the stage and did not, or eight plans of the stage in all, are your question. A test that judges the stage and was changed or removed unprotected, or an open danger you did not give the mandate over, leaves the closing to you. So do build files that Git ignores and that a dropped task left behind (an old `target/` or `obj/`): nobody will deliver them, and the list names them. A stage without `exitChecks`, or with `"ownerSees": true`, is yours to close. The summary of the main plan says which is which.
- **What Git ignores is not delivered.** A file the plan expects and Git ignores fails the task's checks; one the worker only reports is put to the reviewer. The exit checks run in the project folder, so the evidence of a stage names what else lay there; when a task that is out of the plan left it, closing the stage is yours.
- **The next plan starts from the last branch**, merged or not. When you merged it meanwhile (a merge or a squash), Git proves that and the plan starts from the base. A pull request that stands on another says so: merge that one first. It does so also when the last plan was abandoned to plan the rest again. Work you turned down is passed over, and your next message names it: a plan abandoned with `--drop-work` and your words, or a pull request you closed without merging. To choose the start yourself, name the branch in `delivery.base` and approve that plan with `--from-base`.
- **The manager is woken** after a plan, a stage, a decision and an answer. One that does nothing is reminded after 10 and 40 minutes, and after 100 you are told, once. A computer that slept through them starts with the first.
- **Told at once, as before:** a suspended mandate, a stopped delivery, a run T3 does not show or that asks a question in its session, a protected file changed, files changed by someone else, a shortage of runs.
- **At the end** every stage is closed, the mandate ends, and a last message has the review list.

| What the list or the report says | The way out |
|---|---|
| A held task | `list --decide ID --keep` or `--fix` (`accept` sends you there), or `abandon` for the whole plan |
| A question | `list --answer ID` |
| Exit checks kept failing, or could not be judged | `list --answer ID`, and the manager goes on for three more rounds; or `main-plan --close`; or a new version of the main plan |
| A stage passed its checks and is yours to close | `main-plan --close STAGE --evidence ... --owner-said`, or say what is missing |
| A check of a stage left a process running | Stop that process; the checks run again by themselves |
| Delivery stopped: `aside_failed` | The work of a held task could not be moved; it is kept (`git show`). Keep what is yours outside the project, put right what the lines name, then `deliver` |

What code only guesses about a check (a script that may be the work itself, a name inside the check's own code) is no refusal: the decider is told and looks. What code cannot see: a file that judges the work and that no check command names; and whether a task's own test is a good one. The reviewer still reads every task. This too is the guarded level: the words of the grant are the manager's to relay.

## The plan

```json
{
  "title":"The required outcome",
  "allowedModels":["actual-model"],
  "maxRuns":10,"maxRepairs":2,
  "protectedPaths":["tests","scripts/verify.sh"],
  "reviewNotes":"What the reviewer must watch for in this project",
  "readiness":{"summary":"What the project was found to need before work starts, or: nothing","items":[]},
  "tasks":[
    {"id":"T1","goal":"Only the authorized change","criteria":["AC1"],
     "checks":[{"id":"AC1","argv":["node","--test"],"timeoutMs":60000}]},
    {"id":"T2","goal":"The next step","dependsOn":["T1"],"criteria":["AC1"],"checks":[]}
  ]
}
```

The lead records its choices in the plan: the number of executors, the sessions and their models, and the effort available. Automatic execution in v0.1 runs in sequence across the registered sessions, and does not swap the model inside a busy session, buy credits, or create workers on its own. To create/initialize additional sessions, the lead uses the T3 tools authorized within the owner's plan, and then registers them. This program does not claim to fully discover the model catalog from the limited CLI.

`allowedModels` is the list of authorized models, and `model` in the session's record shows its current choice. Changing the model requires updating the session's record after a live check. The effort is a decision the manager records when it sets up a T3 session; the current CLI connector does not confirm its value from metadata. The manager's instructions template is `templates/manager/AGENTS.md`, read whole at the start of every session, with the guides in `templates/manager/guides/`, each read at the moment its row in `AGENTS.md` names (since 0.13.0). The template has not yet been installed in a real project of yours.

`plan` prints the plan hash to stdout, and to stderr a summary of what you are about to approve: each check command verbatim, the limits, the protected paths, and a warning for each task with no machine check. `plan-show` displays it again. Read the summary before `approve`: the commands run with your permissions.

A task may name up to three skills (`"skills": ["NAME"]`, files in `prompts/skills/` of the manager folder). The summary lists each with the first 12 characters of its SHA-256 and prints each text once, marked as going to the agents and not published: what you approve is that text.

The task text in the plan (`goal`) is what you approved. The manager adds its direction at each dispatch, and does not change what you approved. Changing the goal or the criteria means `abandon`, then a new plan that you approve.

## Review protocol

Every review request carries the reviewer's method of work, whatever skills its session has:

- **Refute before rejecting:** the reviewer tries to refute every note by reading the code and running the check, and keeps only what survives.
- **Classification by impact:** `blocking` for a defect in the changed code, a security or data-integrity issue, a violation of an acceptance criterion, a migration risk, or a failing check. `non_blocking` for naming, structure, documentation and preferences.
- **The verdict:** `fail` needs at least one blocking note, with evidence (file:line or command output). `pass` with non-blocking notes remains `pass`.

- **What changed (since 0.14.0):** the request carries the files the plan expected (`files`), the protected paths and what the task may change in them, and `changed`: every path that differs from the project as it was at the task's first send, over all its runs, also after a repair or an added task. It marks what the plan did not expect (`outsidePlan`) and what no report of the task named (`unreported`), and the reviewer says in its summary what each of those is. The list is of the folder, whoever changed it: another task's file or yours can be on it, and being on it is not a finding. It names at most 200 files of each kind and counts the rest; fewer when the message would pass T3's limit. Ignored files, files that look like secrets, and anything in a folder named `node_modules`, `dist`, `build`, `coverage` or a cache (`.cache`, `.pytest_cache`, `__pycache__`) are not on it, even when Git tracks them. A report that names only a folder names none of its files. When the first send's file list is not on record (an older record, or a project of more than 5,000 files), the request says so.
- **Risk (since 0.14.0):** each finding says what it puts at risk: `security`, `data_loss` or `other`. A blocking finding that does not say is kept as `unsaid`. `./director brief` shows it. Under a mandate (0.15.0) an open blocking one of `security`, `data_loss` or `unsaid` keeps the next plan of its stage for you; without a mandate nothing acts on it.

The engine enforces what it can of this:

| Reviewer's reply | What the engine does |
|---|---|
| `fail` with a blocking note and evidence | Repair: only the blocking notes return to the executor, with their evidence |
| `fail` without a blocking note, or without evidence | Rejected: a second review that does not use up a repair, then the owner |
| `pass` that mentions a blocking note, or does not confirm every criterion | Rejected in the same way |
| `pass` with non-blocking notes | Approved; the notes are saved for the owner, and their count appears in `report` |
| `fail` as free text | Accepted as written, and `review_unstructured` is recorded |
| `mapWrong` naming a project-map note it was shown, with a reason (since 0.12.0) | From a `pass` or a `fail` the engine uses: the offer is not learned, or the entry is removed (both, when the note was offered again and is also stored), and the reason is recorded. The verdict is the same as without it. From a reply the engine rejects, nothing |

**The executor responds to the note and does not apply it blindly.** At a repair it receives a protocol: check the note against the code, reproduce it before fixing it, and if it is wrong, change nothing and reply with the evidence in `responses`. Its reply reaches the next reviewer in `executorResponse`, so that the reviewer can judge which side the code supports.

`reviewNotes` in the plan stays for focus that concerns your project, and `verify --direction` for focus that concerns one review. The full version of the reviewer's method in `skills/director-review/SKILL.md` is a reference for you and for the manager; nothing is installed in the target project. The method is adapted with some modifications from amElnagdy/review-skills (MIT).

## The check is kept out of reach of what it checks

The plan hash protects the text of the check command, not the files it runs. The executor writes in the same workspace, so it can edit a test to match wrong work. `protectedPaths` (simple paths or globs: `tests`, `**/*.test.ts`) name the files that judge the work:

- At the task's first dispatch, their hashes are saved. A later repair does not reset them.
- If the executor edits or deletes one of them, or **adds a new file under a protected path**, the task stops with `protected_changed` before any check runs, listing the file names. Adding a file has been a violation since v0.2.1: a new config file or fixture beside a test changes what the test establishes, just as an edit does.
- A task that must edit or add a test declares it: `"allowProtected":["tests/login.test.ts"]` (a glob such as `tests/login/**` is accepted).
- Known limit: a new file that `.gitignore` ignores does not enter the source hash, so it is not seen here.
- `"protectedMode":"observe"` records what would have been blocked and tags the task without stopping it. Start with it on a new project to measure the false alarms, then remove it (the default is `enforce`).

**What an agent may do without asking is T3's setting, not this engine's (since 0.14.0 it is shown).** `./director report` has a line for each active session with its access as T3 last showed it, and when. `full-access` is said as «بلا عزل» (no isolation): the agent runs any command and edits any file of your account without asking. «غير معروفة» (unknown) means T3 did not say, or no send or session command has read the session since 0.14.0. The report asks T3 nothing, so a mode changed in T3 shows after the next send, or at once after `./director session-sync --thread ID`. The engine refuses nothing for it, except under a mandate (0.15.0), where both sessions must be isolated.

This is detection, not prevention: the level is guarded. `reviewNotes` is text that reaches the reviewer with every review; it lives in the approved plan, outside the target project.

Each verified task carries a label for how it was verified, which appears in `report`: `فحوص آلية: n + مراجع` ("machine checks: n + reviewer") or `مراجع فقط، بلا فحص آلي` ("reviewer only, no machine check"); the report is printed in Arabic. The progress line states the number of tasks approved on reviewer alone.

## Changing sessions without changing the project

```sh
bin/director session-add --state state.sqlite --file new-session.json
bin/director session-retire --state state.sqlite --thread old-thread-id
bin/director manager --state state.sqlite --thread new-manager-thread-id
```

new-session.json has the same fields as the session row above. Retirement stops new assignments, and it does not claim to kill external work. The old attempt stays linked to its session and runId until both its end and its children's end are proven. If a known run has stopped and has become quiescent, you can request `retry --task T1`, and then choose a replacement executor. A dispatch whose delivery is unknown may not be sent again.

A worktree outside the root needs `session-add ... --allow-worktree`; it is approved only if T3 returns the same projectId and the actual worktreePath. The reviewer must open the same source workspace; a single matching projectId is not enough.

## Administration

```sh
bin/director status --state state.sqlite
bin/director status --state state.sqlite --json
bin/director report --state state.sqlite
bin/director map --state state.sqlite                  # the project map, with each note's path gone, changed or not comparable as of now
bin/director skill list --state state.sqlite           # the skills in prompts/skills/ beside the record, each in form or not
bin/director pause --state state.sqlite
bin/director resume --state state.sqlite
bin/director revoke --state state.sqlite
```

## The interface (0.17.0)

```sh
./director view                               # this manager, on http://127.0.0.1:4317/ (the next free port when that one is busy)
./director view --also ~/managers/other,~/managers/third
./director view --port 5000
./director view --snapshot ~/Desktop/director.html   # the same page as one file, for a look on another device
```

A local page that only reads, in Arabic or English (the switch is in the bar; the first visit is Arabic and dark, and the choice is kept). It runs in the owner's terminal until Ctrl-C and prints its address. It opens each record read only, creates no file beside it, takes no lease, calls neither T3 nor Git, and runs nothing. Approvals stay in the chat.

- **Home.** What waits for the owner, one line each; opened, a line shows what he does himself, the words to say to the manager with a copy button, and the engine's exit. Then a card for each project: its state, the stage by its position, what runs now with a clock, whether the relay is alive, the open plan's tasks as cells, the last recorded work. A project with an approved plan, nothing running and nothing waiting for three minutes is shown as stalled.
- **Project.** The stages, the plans with search and filters, the time between plans, who works, the delivery.
- **Plan.** One row for each task. A settled task is one line with its story as small marks; opened, each round is a group of boxes (execute or repair, checks, review) with its duration and result, and the owner's wait and decision are one box. A step opens a panel with its detail. "Where the time went" is a bar for each kind, with its figure. A run whose end was seen while the relay was dead is marked, and the page says that its real end is not on record.
- **Task.** What was asked, what changed, and each round: the direction, the first 6,000 characters of the prompt, the checks with the end of their output, the verdict and its findings, the events.

A review is shown as passed or failed only when the engine took it as one; a review that stopped (the provider failed, the reply was not a verdict, the engine refused a pass) says "no verdict" with its reason. Under a mandate the page follows `./director list` and `./director report`: "Needs you" holds what stops everything first, then what waits for the owner's word (held tasks, questions, a stage that is theirs to close, a plan the mandate did not pass), then the review list as one line. A project's screen opens with what went on since the owner last spoke, and lists what was decided without them: each plan the mandate approved with its five conditions, and each stage the engine closed with its evidence. A plan that the mandate decides is not listed as waiting for the owner: the page says whether it is with the decider or back with the manager, and why.

A folder that holds no record, a file that is not one, a record that is locked and a copied manager folder are each shown as such, on the home screen and on that project's own; the other projects still show, and the home screen then says that something may wait where it could not read. What a version did not record is said as not recorded. Cost is not recorded and is not shown. A text from the record stays in the language it was written in. The page's font (IBM Plex Sans Arabic, OFL) is in `src/view/`; nothing is fetched from outside. The snapshot holds what the page shows of the records, so it is as private as they are; it is refused inside the target project, and it does not write over a file. Design: `docs/DESIGN-0.17.0.md`.

## Ways out for the owner

The engine does not guess at the unknown, but it does not leave a state without a way out. Every command here is an owner's decision; it requires `--reason` and is recorded in the event record:

```sh
bin/director resolve --state state.sqlite --task T1 --as not-delivered|stopped|finished --reason "..."
bin/director accept  --state state.sqlite --task T1 --reason "..."   # --knowing: the mandate goes on knowing of the finding
bin/director abandon --state state.sqlite --reason "..."
```

| What appears in report | Meaning | The way out |
|---|---|---|
| `delivery_unknown` | A dispatch whose reply was stopped, and whose marker was not found | Read the session in T3: if the task arrived, `resolve --as stopped` or `finished`; if it did not arrive, `--as not-delivered` (see the proof condition below) |
| `input_required` | The agent stopped to ask you inside its session, and T3 still counts the run as active | Open the session in T3 and answer. The relay continues on its own, and the task is not sent again |
| `unrecognized_status` | T3 shows the run a status the engine does not recognize, and it has lasted longer than the stop threshold; the status name is in the details | Open the session: if it is running, wait; if it has stopped, `resolve --as stopped` or `finished` |
| `newer_or_missing_run`, `run_unknown`, `idle_without_result` | A run the session has moved past, and whose status is not established | `resolve --as finished` (execution) or `stopped` |
| `transport_unavailable` | Established that nothing was sent (the T3 CLI did not work) | `retry` after T3 is back; it does not use up a run |
| `source_drift` | The source changed after the report; the files are listed | `accept`, then the checks and the review are repeated, or `abandon` |
| `protected_changed` | The executor edited a protected check file | `accept` after reviewing the diff, or `abandon` |
| `review_inconclusive` | The reviewer could not verify twice | `retry` after enabling the reviewer |
| `repair_limit`, `run_limit` | The plan's limits are used up | `abandon`, then a new plan; where the report prints it (a reviewer's finding on work whose checks pass), `accept` |
| `subagents_unknown` | The record could not establish that nobody is still writing for this task; the reason is in the details (v0.7.0) | Open the coordinator's session and its agents' sessions in T3: anyone working or asking is waited for; if all have finished, `resolve --as finished` or `stopped`, and your decision is recorded |

- `resolve` first checks with T3 that the session is idle with no children, and it rejects `not-delivered` if it finds the marker in the session. Since v0.7.0 it asks the same gate that report acceptance uses: it is refused while T3 shows a sub-agent still working, and unless T3 establishes it, your decision is recorded (`basis: owner`), even without `--unverified`. The command prints what is in the record.
- **Not finding the marker is not proof that it did not arrive.** `not-delivered` is accepted as proven in only two cases: the session's run count has not changed since the moment of dispatch (it is recorded before each dispatch), or the messages read reach back to the run that preceded the dispatch, so everything after it is visible and the marker is not in it. Otherwise it is rejected, the delivery stays `delivery_unknown`, and the task is not sent again.
- `--unverified` skips the live check (a session that has been deleted, or a history too long to read, which you have read yourself in T3). It is recorded as `verified:false, basis:owner`: the owner's decision, not proof from the platform. Proof is recorded as `basis:platform`.
- `finished` does not mean the work can be trusted: the task returns to `reported_done` and goes through the machine checks and the reviewer. The owner does not decide the reviewer's verdict; a lost review is settled as `stopped` and repeated.
- `abandon` closes a plan that is not complete and keeps its history, and after that the same database accepts a new plan. Under a mandate that one starts from what this plan committed; when you do not want that work either, `--drop-work --owner-said "..."`. It is refused while work is still in flight. When the plan is a question put to you under a mandate, it needs your words (`--owner-said`).
- A pull request's description that `gh` refused to update is tried again at once by `./director deliver`, and by the relay no sooner than ten minutes after the last try, at most six tries of the same text (since 0.12.2; the relay stays for them). After six, nothing tries by itself and the report says so: `./director deliver`.
- An open pull request of the plan's branch that targets another base than the plan's is neither adopted nor opened over (since 0.12.2): delivery stops and the report names both bases and the request. Close it or change its base, or approve a plan for that base; then `./director deliver`.
- **Since 0.12.4 one rule decides everything the engine writes to GitHub: it proves it, or it stops.** A push to the plan's branch, opening a pull request and updating its description are each allowed only on a reading made in the same step. The engine lists the open pull requests of the plan's branch; it writes to the one on record only when it is the only one open, of this repository, to the plan's base, and the branch on GitHub holds nothing the engine's own branch does not have; it opens a request only when the list is empty, nothing is on record, and the branch on the remote is absent or the engine's own. A reading that fails is never taken for "no request": nothing is written in that step, it is tried again (at once by `./director deliver`, by the relay at most six times, ten minutes apart), and a stop that stands stays. A relay step with nothing to write asks GitHub nothing; `./director deliver` always reads, even with a task still running. Where the engine cannot prove a write, delivery stops once, says what GitHub showed and how out (each exit ends with `./director deliver`):
  - `pr_base`: a request from the branch targets another branch than the plan's base, or the one on record was merged into another branch (the report names it and does not call the work delivered). Change its base back or close it, open a request to the plan's base, or approve a plan for that base.
  - `pr_closed`: the request on record was closed and no open request from the branch to the base exists. Reopen it, or open one yourself (it is adopted). The engine opens none over the one you closed.
  - `pr_merged`: the request was merged into the plan's base and verified work came after it. That work is pushed to the branch (only when no open request would receive it); open a request from the branch to the base (it is adopted). The engine opens no second request by itself. A request merged into the plan's base that holds every verified commit is reported as delivered and stops nothing.
  - `pr_branch`: the branch on GitHub holds a commit the engine's branch does not contain (someone else pushed to it), the branch was moved back to a commit before the one the engine last pushed (since 0.12.5; the stop names both commits and gives the command that puts it back), more than one request from the branch is open, a request of the same branch name comes from another repository, or the remote could not be read before a first push. Nothing is pushed over it. Put the branch back yourself, close the extra requests, fetch a merged commit the engine does not have here (`git fetch`), or abandon the plan.
  - `push_destination` (since 0.12.5): a push of the remote would not go to exactly the one GitHub repository whose pull requests the engine read: a `pushurl` to another repository, more than one push URL, a `url.*.pushInsteadOf` to another host, or a remote that is not a GitHub repository at all. Nothing is pushed or written. Make the remote push to that one repository (the stop gives the command that shows where it pushes now), or approve a plan that names another remote.
  - `pr_unverified`: `gh` did not give a field the proof needs (the base, the head, the state…). Install a current `gh`.
  - `gh_unavailable`: `gh` is not installed, or it is there and cannot act (not signed in). **Without a working `gh` nothing is pushed**: the work is committed on the branch here, and the stop gives you two commands, the push and the compare link, which are then your own act; or install and sign in `gh`. A `gh` that is not installed stops at once. A `gh` that is there and fails cannot be told from a network that is down for a minute, so the relay does not stop for it: it counts a failed reading and tries again (six times, ten minutes apart), and stops only when those tries are used up and `gh` still cannot act; `./director deliver` stops at once.
- **Since 0.12.5 the engine decides and speaks from what it read in the step, not from what it remembers.** (1) A request's head proves a write only when it is on the engine's own branch and not before the commit the engine last pushed: that commit, or a later one of its branch (a push whose record a stop lost is such a case, and is recorded from the reading). A branch moved back is `pr_branch`; the engine does not push again over it. A request the engine adopted without having pushed anything itself is proven, as before, by any commit its branch contains. (2) "Pushed" in the report and in `./director deliver --status` is what was read: the branch on GitHub at the engine's head when it was last read (or when the engine's own push succeeded), with the time of that reading (`pushedReadAt`). The report reads nothing from GitHub, so it says "as last read at TIME"; `./director deliver` reads. (3) Before any push the engine reads where the remote pushes, as Git resolves it (`git remote get-url --push --all`): exactly one destination, the GitHub repository the requests were read in (owner and name, in any spelling: `git@github.com:o/r.git`, `ssh://git@github.com/o/r`, `https://github.com/o/r`); otherwise `push_destination`. (4) A stop that a reading proved (`pr_base`, `pr_closed`, `pr_merged`, `pr_branch`, `pr_unverified`, `push_destination`) is not replaced when a later reading fails or `gh` cannot act: it stands as it was, with "could not be read again at TIME", and you are not told twice. It is cleared or replaced only by a reading that succeeds, also by `./director deliver` while a task is still running.
- `watch` holds the database lock only during its cycle. If `resolve` replies with `instance busy`, run it again after a moment; during a long check, wait for it to finish.

Every stop produces a `needs_owner` notice instead of a silent wait: an unknown delivery that has lasted more than a minute, a task with no eligible session (with the reason for each session), and a notice to the manager whose arrival was not confirmed (it is sent again once, then recorded as `undelivered`).

Since 0.14.0 each run keeps its own result in the record (`result` on the attempt, in `./director status --json`): for an execution its status, summary and files; for a review its status, summary, criteria and findings. Before that only the last round was kept, on the task. A run that ended with no usable report has `null`; a run from before 0.14.0 has no such field.

status/report launch no model and do not create a missing database. pause prevents a new run; external work already in progress continues, and its status can be collected. revoke withdraws the plan's approval and does not kill other sessions. Actually stopping a worker is done with the authorized T3 tool, and its children must be confirmed finished before it is replaced. There is no fake stop command that claims stopping Relay halts all the work.

An `inconclusive` review is not a failure: the review is repeated once without using up a repair and without re-executing the task, and a second inconclusive result asks the owner. A check that times out is treated as an environmental problem the first time, and the second time on the same task it returns to the executor as a defect, with its output. At a repair, the executor receives the name of the failing check and the last thing it printed.

When the quota runs out, the status shows quota, with no invented reset date, and no repair attempts are used up. Use retry after confirming that quota is available; there are no repeated automatic calls to test the balance, and no fallback to another provider. maxRuns counts execution, review and repair; the manager session's runs are recorded by T3 separately.

If the provider gives a known reset time, the report keeps it; the run is not restarted automatically when it arrives. A dispatch that was locally proven not to have started because of pause does not use up a run. Run limits protect the number of attempts; they are not a spending cap at the provider.

Checks run without shell interpolation, and their process is recorded before the command is allowed to start. The supervisor limits their time and ends their process group, even if Relay was stopped. After a stop, no writer is allowed until the check group is proven to be quiescent. Recovery does not kill an inherited PID or one of unknown ownership. This does not turn the approved commands into a security sandbox; a command that creates a separate daemon needs special handling.

The hash saves the list of files, the selection policy, execute permission, and symbolic links. Use `sourceIncludes` in the plan to add build files that affect results and are excluded by default, such as `["build/nonsecret-input.json"]`; do not add secrets. Tests must write their cache into the excluded folders; otherwise the dependence stops being valid when the source changes.

## Limits of the pinned CLI connector

- It does not show clientRequestId; if the reply is cut off after sending, we match a unique marker in the user's messages. Not finding it within the read window does not prove non-delivery, so it stays delivery_unknown until the owner settles it with `resolve`. A failure to run the CLI itself (missing or not executable) proves that nothing was sent.
- show does not show the status history of each run; if the owner's session has moved past the recorded run and its state can no longer be proven, we do not use the latest turn as a guess, and the owner settles it with `resolve`.
- A worker's result is taken from the last JSON object that carries the task's identity and a status in the last message of the same run, even if a sentence precedes it or a fence surrounds it.
- A session in the `idle` state is not read as a run in progress. Any other state the connector does not recognize stays "in progress" and is recorded once in report. The connector's live state names are guesses that have not been tested against live T3.
- Root verification when worktreePath=null is stored for one minute per session and path, instead of two extra CLI calls with every read.
- The absence of pendingBackgroundTasks means unknown, not zero children.
- When worktreePath=null, only the bound base root is accepted. The CLI confirms that its path resolves to the project and the session, and that the parent folder does not resolve to the same project; this was tested on the pinned version. If this proof fails, it stops dispatch. A previous worktree whose path has disappeared is not accepted as if it were the root.
- Tests outside the code and non-automated tests remain the reviewer's responsibility, and an exit code alone does not prove them.
- There is no supported restore from an older SQLite copy. Old copies may bring back an authorization or a completed task; do not replace the database by hand and then resume.
- Pull requests (since 0.12.4): without a working `gh` nothing is pushed (you get the push command and the compare link). Between the reading and the write (a fraction of a second) a request or the branch can still be changed; the next reading sees it. A commit the engine does not have here is not fetched by it: it stops and asks you to fetch. A network that stays down for the relay's six tries ends in `gh_unavailable` like a `gh` that is signed out (the engine cannot tell them apart); a shorter outage is retried and stops nothing. How a real `gh` reports a merged request's head is not confirmed; the engine uses the request's own head, as GitHub's interface was seen to keep it. The engine never opens a second request by itself.
- Pull requests (since 0.12.5): who created a branch is not something Git can prove. The engine accepts a branch on the remote that is absent or at a commit its own branch contains (and not before its last push); an owner who needs more has no setting for it in this version. The moment between a reading and a write stays (a fraction of a second; the next reading sees what changed). The repository is compared by owner and name without regard to case, as GitHub resolves them; a remote that is not on github.com (GitHub Enterprise on another host, another service, a local path) cannot be proven, so a pull-request delivery stops `push_destination` before any push. A command shown to you (a push, putting a branch back, the compare link) is quoted and whole: paste it as it stands.
- The project map (since 0.12.3): a note's file is taken as unchanged from its size and time only in the folder it was learned in; in another worktree its content is compared (up to 1 MB; past that it is `unknown`). The map is one for the project: a reviewer's rejection removes a note for every worktree. Since 0.12.4 a note a reviewer saw stays `reviewed` for the content the reviewer saw: a task verified by its checks alone that offers it where the content differs does not move it, and an executor in that folder is told the file changed.
- Upgrades (since 0.12.4): a command that started before an install marked the package is refused at each of its writes once it holds the record's write lock (whatever it waited for before), and the relay checks before each notice to you; a notice already sent is always recorded. A command that holds the record for work finishes, as before.
- `source_drift`, or exhaustion of the plan's limits, requires the owner's intervention and does not accept a blind `retry`; their exits are `accept` and `abandon` (see the section on ways out for the owner). Editing a plan that is in progress in place is not among the v0.1 commands: it is closed with `abandon`, and a new plan is approved. Do not edit SQLite by hand. The unknown remains unresolved until real evidence is available or a recorded owner's decision exists.

