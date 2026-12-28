# Design 0.15.0: the mandate

The second version of `docs/PLAN-0.14-0.17.md`. The owner writes the law once; code and an independent decider hold each plan to it.

## Records

- `mandate/main`: one grant (`id`), its `state` (active, shadow, suspended, revoked, ended), the owner's words, and what it is bound to: the
  main plan's hash, the team, the models, the delivery. The remote is kept as a fingerprint of its address, never the address, which can hold a token.
- `decision-wanted/<hash>`: from the transaction that records a plan or additions. It holds the count of tries, what code settled, and
  `agreed`: a digest of the main plan, the team, the models and the delivery the decider was shown.
- `decision/<id>`: five criteria with who judged each and what was read, the outcome (`go`, `back`, `owner`), and `agreed`.
- The decider's run is an attempt of kind `decide` with `planHash` null (`decides` names the plan). So "one run at a time", receipts, the
  absence proof and `resolve` apply to it as to any run, and no plan's count holds it.

## The road

A plan is recorded with its request in one transaction. `decide` (the manager's act; `plan` and `amend` do it by themselves) reads the
isolation, then the law's code. A failure there is a decision, with no run. Otherwise the decider is sent. When its run ends, the run and the
decision are one write. Then the isolation and the law's code are read again, and the approval, its event and its notice are one write, inside
which `mandateMay` checks everything once more. Stopped at any write and started again there is one decision, one approval, one notice.

While the decider runs, no plan and no additions can be recorded. After it, a decision holds only for its hash and for what was agreed when it
was asked: when the owner changed the team or the main plan meanwhile, it is undone and asked again.

The relay approves what was decided and takes up a suspended mandate. It never asks the decider: that is a run, and the manager's to start.
`--lead engine` asks by itself.

## Who judges what

| | Code | The decider |
|---|---|---|
| `in_stage` | the plan names the current stage; the main plan is the mandate's | each task is needed for the exit condition |
| `reversible` | mode, remote and its address, base, draft, the branch's name, the repository's own readiness | what the tasks and checks do |
| `checked` | what it knows | - |
| `no_open_danger` | all of it | facts only: open findings that did not block |
| `as_agreed` | the team, the models of the sessions the plan can use, `allowedModels` | the specification, the order, what agents may do, and what code could not settle about the checks |

**`checked`, read safely.** Every task has at least one machine check. `"review": "checks"` fails: taking the reader away is the owner's
decision. `maxRepairs` is 2 and `maxRuns` covers the worst case, so the one stop left is a third repair of one task. What code knows to
judge a check is under `protectedPaths`, enforced.

**Code refuses what it knows; what it can only guess goes to the decider** (`unsure` in the request, judged under `as_agreed`). A law that sends
sound plans back would put the owner back in the loop. Read over the records of four projects, which hold 56 versions of plans (one for each
hash, drafts and additions among them), 46 versions pass `checked`. The other 10 are refused rightly: `observe` (7), another number of repairs
(3), a run limit below the worst case (2). Counted as plans, with the versions that begin with the same text taken as one, it is 36 of 46. The
first form of the rule passed 8 of the 56 versions.

- Known: the test files a runner is given, the folder it is told to search when it is given no file, a script of the project whose own name says
  it judges (test, check, verify), a package or make file and what a package script runs in turn, the settings of a known runner. A runner that
  names nothing is judged by every test file of the project; where there is none yet, the plan names one.
- A name is looked for where the command suggests, in the folder of an option (`-s`, `--rootdir`), then anywhere in the project as the end of a
  path, and among what the tasks write (`files`, `allowProtected`). Every place found must be protected. A judge that is nowhere, and whose place
  is not protected, is refused in words of its own.
- Guessed: another script of the project (it may be the work itself), names given to a program outside the project, names in code the command
  carries. That code is fixed by the plan, and a program outside the project is nothing its agents can change, so neither needs protection. Where
  such code loads tests, the ones it names are known; when it names none, the decider is told.
- Not followed, and always said to the decider: a make target, a shell script's body, a script of another package or one `package.json` does not
  have, conditions and loops in a shell line, and any command of which code knows nothing that judges. `settled.checked` names the files that code
  found and how many points it could not settle, and claims no more.
- Known and refused: a command that can never fail (`true`, `echo`, a line that ends in `|| true` or `exit 0`).

A judge also has to be seen. The engine's file lists leave out folders named `node_modules`, `dist`, `build`, `coverage` or a cache, what Git
ignores, and names that look like secrets; one of those fails `checked`, protected or not. A protected path that matches no file the engine
sees fails it too, by name, unless a task of the plan is to write it (`allowProtected`): the guard then holds it from its first line on.

**Criteria that only the owner can judge** have no field in the engine. A criterion with no check is the reviewer's, as before. One that only
the owner can judge must say so in its words, and the decider fails `as_agreed` for it.

## What the lists leave out, under a mandate

Delivery commits everything Git sees, and the lists of what changed do not name all of it. Without a mandate that is said in the guide. Under one
nobody looks, so for a task the mandate approved:

- The review request has `notListed`: the files Git shows as changed and the lists leave out. The reviewer says what each is. More than 100 new
  files are named by their folder and their number, which the reviewer reads; a file that Git tracks is always named.
- At the commit they are compared with what the reviewer was told: other files, other content, or more
  tracked files than could be named (100), and nothing is committed. It is a delivery stop (`not_listed`) with its exits: put them back, or the owner takes the plan on themselves; then `deliver`.
- `.DS_Store` stops nothing. A cache folder that Git does not track is named, and its content does not count: a test run changes it.
- A file whose name looks like a secret is told by name and compared by size and time. It is never opened, and never printed. One that delivery
  itself takes for a secret stops the commit, as before.

What remains unseen: what Git ignores (it is not committed either); the content of a file that looks like a secret; and, between the machine checks
and the review, a change in one of those folders, because the source hash does not hold them. The reviewer reads them after the checks, so the
content that is committed is the one the reviewer could read, but not always the one the checks ran on.

## Decisions the plan left open

- A second fail of the decider in a stage is the owner's question for the rest of that grant, also after they answered the first one.
- A version that replaces an unanswered question is the owner's too: it is not decided around them. Since 0.17.1 only until they give the
  mandate again, which is their answer: the version is then judged like any other.
- The same text is not judged twice. Exceptions: only code failed it, no judgement was given, or it was judged in shadow.
- A finding the owner accepted still holds its stage. They open it with `--knowing`, which names the findings they were shown.
- In shadow the isolation is not required, since nothing goes on by it, and the grant says what is missing. What was decided is not shown before
  the owner answers. A version that replaces another, and `abandon`, count as the owner's no.
- `abandon` of a plan that is the owner's question needs their words, and a new plan that takes the place of additions they were asked about
  is their question too.
- A `go` that cannot be applied keeps its reason (`applying` on the request) and is tried again at every cycle.
- `pause` (and `revoke`, of a plan) outlasts the plan it was said in while a mandate is on record: the next plan would otherwise go on without the owner.
- A pull request of a plan the mandate approved is pushed only while the mandate stands. The commits on the branch here go on.
- Every "<" in the request to the decider is written as `\u003c`, so that no text of a plan can close its part and speak as the engine.

## Left out

- The review list, holding a task and going on with the rest, and closing stages: 0.16.
- Judging a task's own new test. It is protected from every other task; the reviewer reads it.
- Proof that the words of a grant are the owner's. It is the guarded level, as with every approval.
