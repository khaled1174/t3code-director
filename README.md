# Project Director for T3 Code

**A manager agent that runs one software project for you across [T3 Code](https://github.com/pingdotgg/t3code) sessions.** It plans the work, sends each task to a coordinator, checks the evidence itself, gets a review from a different model, and delivers the result as a branch or a pull request. You approve the plan once, and it comes back to you only when a decision is yours.

![version](https://img.shields.io/badge/version-0.13.3-blue) ![node](https://img.shields.io/badge/node-22.x-green) ![licence](https://img.shields.io/badge/licence-MIT-lightgrey) ![runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)

> Coding agents write code faster than anyone can check it. Project Director moves the checking out of the agents' hands: an engine that keeps its own record decides whether a task is done, from evidence it gathered, before anything leaves your machine.

---

## How it works

```mermaid
flowchart LR
    You(["You"]) -- "goal · «approved» · decisions" --> M["Manager<br/>(its own folder, outside the project)"]
    M -- "./director" --> E[("Engine<br/>record · checks · gate")]
    E -- "one task at a time" --> C["Coordinator<br/>T3 session"]
    C --> S1["Sub-agent"]
    C --> S2["Sub-agent"]
    C -- "report" --> E
    E -- "evidence" --> R["Reviewer<br/>another model family"]
    R -- "verdict" --> E
    E -- "verified tasks" --> D["Branch or<br/>pull request"]
    D -. "you merge" .-> You
```

1. **You give the goal.** The manager writes a plan: tasks, the files each may touch, an automated check for each, and the rule each must keep. It asks you **who does the work** (coordinator, sub-agents, reviewer: agent, model and effort) and records your answer in your words.
2. **You say «موافق» / "approved" once.** Nothing is sent before.
3. **Each task goes to the coordinator,** which hands it to sub-agents. When it reports, the engine runs the task's checks itself and compares the files that really changed with the ones the report names.
4. **A reviewer from another model family** reads the evidence and the diff and gives a verdict. A task that fails is sent back with the findings, up to a repair limit.
5. **Verified tasks are delivered:** each one committed on a branch, and, if you chose it, pushed and opened as a pull request. **Merging is always yours.**

You hear from it when the plan needs your decision (a third repair on the same task, a stop it cannot clear, a run budget that would run short) and when the plan is complete — on the Mac, or on your phone through [ntfy](docs/notify-channels.md).

## What it does, and what stays yours

| The manager and the engine | You |
|---|---|
| Write the plan, the prompts and the repairs | Approve the plan, once |
| Run every task's checks themselves | Choose who does the work, and change it whenever you like |
| Compare what really changed with what the report says | Decide at a third repair, or when a limit would stop the work |
| Get an independent review for every task | Merge the pull request |
| Commit, push and open the pull request (only for a plan you approved with delivery) | Deploy, buy, or add keys: never done without you |
| Keep a record of every run, verdict and decision | Read `./director report` whenever you want the truth |

## Quick start

**Paste one text, choose no folder.** Copy the whole of [`prompts/start.txt`](prompts/start.txt) into any T3 session and send it as it is. The agent asks you one question (your project's folder and the goal), then gets Project Director into `~/t3code-director` if it is not there yet, makes the project's manager folder in `~/director-managers/`, registers it in T3, opens the manager's session, and gives you its link. From then on you talk only to the manager.

**By hand:**

```sh
git clone https://github.com/khaled1174/t3code-director "$HOME/t3code-director"
"$HOME/t3code-director/bin/director" new --dir "$HOME/director-managers/my-app"
```

Add the new folder to T3 as a project, open a session in it, and send: *Start. Project folder: /path/to/my-app. The goal: …*

Installed **once per machine, not once per project.** Nothing of the manager goes into your project: its folder is outside on purpose, because its record changes all the time and the engine reads every change in the project folder as the team's work.

**For a first real project,** start with `"delivery": {"mode": "branch"}` (committed on a branch, nothing pushed) and move to `"pr"` once you have seen a plan through. [The guide](docs/GUIDE.md#your-first-real-run) has the checklist.

## Requirements

- **macOS** (Linux: the test suite only, no live run yet) with **Node 22** (22.22.3 or a later 22.x). No other runtime dependency: the engine uses Node's built-in SQLite.
- **[T3 Code](https://github.com/pingdotgg/t3code)** with its CLI (`~/.t3/bin/t3`, or set `T3_BIN`), and the agents you want to use signed in there.
- **`git`**, and **`gh` signed in** for pull-request delivery.
- `npm ci && npm test` installs the development tools and runs the suite; neither is needed to run it.

## Is it safe?

It is **guarded, not sandboxed.** Be clear about the difference:

- **Enforced by the engine:** no task is done without its checks passing on the engine's own run; a task that changed a protected file (the tests that judge it) is stopped before its checks run; nothing is pushed, and no pull request is opened or edited, except through one gate that re-reads the remote first; secrets are refused at commit; no agent runs Git.
- **Asked of the agents, and detected when broken:** the manager does not write into the project; your words are recorded verbatim before an approval counts. An agent that breaks its instructions is caught at review, not prevented.
- **Not a security boundary:** the agents run under your account with your permissions. Do not point it at anything you would not let a coding agent touch.

## What has been tested, and what has not

- **963 tests** (property tests over random sequences, a crash at every stop of the delivery path, red-first reproductions of every review finding), run on Linux and on macOS.
- **Live:** plans run end to end in T3 0.1.13 on two projects, and a pull request delivered on a real GitHub repository on 11 December 2026 (two tasks, four runs, no repair).
- **Not yet tried:** Node 24, T3 versions other than 0.1.13, a live run on Linux or Windows, a notification reaching a phone, and large projects with many tasks.

## Documentation

- **[docs/GUIDE.md](docs/GUIDE.md)** — the full guide: the manager loop, the plan format, the review protocol, delivery, every stop and the way out of it.
- **[CHANGELOG.md](CHANGELOG.md)** — what each version changed, and the evidence.
- **[docs/DESIGN.md](docs/DESIGN.md)** and the `DESIGN-x.md` notes — why it is built this way.
- **[docs/ar/](docs/ar/)** — the original Arabic documents.

**Updating** a machine that already has managers: run the install script of the new version (`docs/install/install-<version>.sh`). It tests a patched copy before it touches anything, stops what must be stopped, and refreshes the managers you name. A `git pull` alone does none of that.

## Licence

MIT; see [LICENSE](LICENSE). Project Director is an independent project, not affiliated with or endorsed by the makers of T3 Code.
