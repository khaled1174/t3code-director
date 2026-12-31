# Project Director for T3 Code

Give a T3 manager a project folder and a goal. It turns the goal into tasks, coordinates the coding sessions, checks their work and can deliver the verified changes on a branch or in a pull request. You approve the plan, or give a mandate for plans inside a law you set, and decide what gets merged.

[Quick start](#quick-start) · [How it works](#how-it-works) · [Full guide](docs/GUIDE.md) · [الدليل بالعربية](docs/ar/README.md)

![Three tracks carry ceramic tiles through a single illuminated inspection gate.](docs/assets/readme/director-cover.svg)

## Quick start

1. **Open a T3 Code session** and paste the contents of the [starter prompt](prompts/start.txt). When it asks, give it the path to your project and describe the outcome you want.
2. **Follow the link to your manager session.** The setup creates a separate manager folder. In the new session, choose the coordinator, sub-agents and reviewer, then read the proposed tasks and checks.
3. **Reply `approved` or `موافق`** when the plan matches your goal. For a first run, choose `branch` delivery to inspect the commits locally. You can choose `pr` delivery for a later plan.

For example, try a goal with an observable result: *“An empty CSV file should produce a zero-row summary. Add a regression test and deliver the change on a local branch.”*

### Requirements

Use macOS, Node.js **22.22.3 or later in the 22.x line**, Git and [T3 Code](https://github.com/pingdotgg/t3code) with your chosen agents signed in. The engine uses Node’s built-in SQLite. The default T3 CLI path is `~/.t3/bin/t3`, configurable with `T3_BIN`. For pull-request delivery, sign in to the GitHub CLI (`gh`) as well.

<details>
<summary><strong>Set up the manager from a terminal</strong></summary>

Clone Project Director once per machine. Create a separate manager folder for each project.

```sh
git clone https://github.com/khaled1174/t3code-director "$HOME/t3code-director"
"$HOME/t3code-director/bin/director" new --dir "$HOME/director-managers/my-app"
```

Add the new manager folder as a project in T3 Code. Open a session there and send it your target project’s path and goal. For an existing installation, follow the [update procedure](docs/GUIDE.md#getting-started) to refresh its managers.

</details>

## How it works

One manager looks after **one target project**. Its folder holds the plan and SQLite record. The coordinator and reviewer work in separate sessions bound to the target project, so you can replace a session and keep the plan.

![The manager directs the engine in its own workspace. The engine dispatches work to a coordinator with sub-agents and requests evidence review in a separate target-project session.](docs/assets/readme/session-map.svg)

### How a task earns approval

When the coordinator reports back, the engine compares the reported files with the actual changes and runs the plan’s machine checks on that source. In a full review, a separate reviewer examines the evidence and the diff. A blocking finding goes back to the coordinator for repair, subject to the plan’s limits.

![Full-review loop. The coordinator reports, the engine checks the source, and the reviewer judges the evidence. A failed check or blocking finding leads to repair and a fresh report. A passing review leads to verification.](docs/assets/readme/task-review.svg)

The owner can also approve a **checks-only** task when every acceptance criterion has a matching machine check. Run `./director report` from the manager folder to see how each task was verified and which decision, if any, needs your attention.

### The project keeps its order

For a project of several plans, the manager records your stages once: what you can use after each, and what ends it. A plan for a later stage is refused until you decide otherwise in your own words, and every report opens with the stage and what works today. Under a mandate a stage that has machine checks for its end closes when they pass and the next one begins; what waits for you comes in one message and one list. See [the main plan](docs/GUIDE.md#the-main-plan).

### Look at every project at once

`./director view` opens a local page, in English and Arabic, that only reads: what waits for you and the words to say, what runs now, each task's rounds with their time and outcome, where the time went, and what a mandate decided without you. It listens on this machine only and sends nothing out. See [the interface](docs/GUIDE.md#the-interface-0170).

### Delivery and control

| Plan choice | What happens |
| --- | --- |
| `branch` | The engine commits verified tasks to a local branch. You inspect the result there. |
| `pr` | The engine checks the remote, pushes the delivery branch and opens or updates a GitHub pull request. You decide when to merge. |

The engine checks session routing and detects changes to protected files. In enforcement mode, an unapproved change to a protected file stops the task before its checks run. Agents still run with your operating-system permissions. See the [protection rules and their limits](docs/GUIDE.md#the-check-is-kept-out-of-reach-of-what-it-checks).

## Project evidence

v0.17.1 passed on the owner's Mac during its install on 28 December 2026, with **1,210 passing tests, 40 skipped and zero failures**. The v0.18.2 suite ran on Linux with **1,243 passing tests, 42 skipped and zero failures**.

It has been used on real projects with T3 Code 0.1.13 and 0.1.16 to 0.1.18. The longest is a coding-swarm engine built from a 28-section specification. Its first 32 tasks were verified by checks and an independent review with no repairs, and the project still drifted: a merge gate the specification deferred was built before the first real agent ran. The main plan above is the answer to that. See the [field trial](docs/FIELD-TRIAL-2026-12.md) for the numbers, what went wrong and what it does not show.

On 27 December 2026 the managers of two live projects recorded their stages and their owner approved them, and the relay that macOS runs woke a manager after its turn had ended. A plan refused for being out of order has been seen in tests only. The next day a small project went through the mandate for the first time: one stage closed by its checks and the next one was planned, approved and begun without its owner. It also stopped him four times without need, and v0.17.1 repairs what caused them. On v0.17.1 a second main plan of two stages went from its approval to two open pull requests in 13 minutes with no question to its owner. Both were small, and nothing in that run failed. That night two larger projects took a mandate too: work was repaired, verified and planned without the owner, a dangerous finding was held for him, and v0.17.2 repairs the four things that stopped the work or cost him time. The review list has been seen in tests only. Live operation on Linux and Windows and on newer Node major versions remains unverified. See the [changelog](CHANGELOG.md) for what each version established.

## Documentation

| If you want to… | Open |
| --- | --- |
| Run your first project or resolve a stop | [Operator guide](docs/GUIDE.md) |
| Read the workflow in Arabic | [دليل التشغيل بالعربية](docs/ar/README.md) |
| Understand sessions and delegation | [Roles and relationships](docs/RELATIONSHIPS.md) |
| Set up Mac or phone notifications | [Notification channels](docs/notify-channels.md) |
| Inspect design decisions and release history | [Design](docs/DESIGN.md) · [Changelog](CHANGELOG.md) |

Project Director is an independent project for T3 Code. [MIT license](LICENSE)
