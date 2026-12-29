# Manager folder — one project

This is the office of a manager for one project. The execution project is somewhere else and stays clean: nothing is written to it from here.

## Getting started

1. Once: add this folder as a project in T3 and open a session in it. This is the manager's session.
2. Write it one message:

> Start. Project folder: `/path/to/the/project`. Goal: … (or: the plan in `plans/file-name.json`)

The manager finds the project in T3 by itself, then **asks you one question: who does the work?** The coordinator (any agent, model and effort), the sub-agents that execute under it, and the reviewer. It shows you what is actually available in T3. The coordinator does not execute the work itself: it distributes each task to the sub-agents and replies to the manager.

3. After you choose, it creates the sessions, links them, records your team in your own words, then writes the plan and **assesses the readiness of the project**: does it need anything before starting (instruction files, protection of secret files, documentation of a library)? Everything it sees becomes a setup task at the start of the plan, with a check, and the result may be "no need". It shows you the plan summary and the assessment together. Tell it in the chat: "approved". It records your approval in your exact words and starts.

The manager writes nothing in your project. The setup files are written by the coordinator through tasks from the plan, and are protected from editing after that.

## Change who works whenever you like

The plan is approved once and then locked. Who works is your decision: you change it by speaking, at any time, without a new approval, and it applies from the next task:

- "set the sub-agents to Codex at high effort"
- "task T3 on Claude Opus"
- "change the coordinator's model" or "I want a Codex coordinator instead of Claude"
- "task T4 on the second coordinator"
- "put it back the way it was"

The manager checks that your choice is available in T3, applies it, and records it in your exact words. If it is not available, it tells you what is available and waits.

After that it leads: it sends each task, waits for it, gathers the evidence, requests the review, and writes the next prompt. It comes back to you when there is a decision that concerns you or when the plan is complete. You do not need a terminal or identifiers.

The relay that wakes the manager when its turn has ended runs on its own with its commands, and stops when the plan is complete.

## The manager's constraints

`CONSTRAINTS.md` in this folder is your file: when the manager stops and asks you (four cases only), what the mechanism safeguards, and what it decides and records itself. It reads it at the start of every session. Edit it whenever you like; `refresh` does not write over your edit, and it places the text of the new version beside it, as `CONSTRAINTS.md.new`, if it differs.

`PRINCIPLES.md` is yours too (v0.17.3): what you usually choose, so that the manager chooses and recommends the same way. Change its lines to your own; an update never touches it, and it gives the manager no authority.

## What the manager reads, and when

At the start of every session the manager reads `CONSTRAINTS.md` and `AGENTS.md`: its role, its boundaries (each with its reason), what is its to decide and what is yours, and how it talks to you. How to do each part of the work is in a file it reads when that moment comes, and `AGENTS.md` ends with a table that names each file and the moment: `guides/start.md` (starting a plan), `guides/team.md` (who works), `.claude/skills/director-run/SKILL.md` (the loop, task by task), `guides/stops.md` (a stop and its exits), `guides/map-and-skills.md` (the project map and the skills for the agents), and the plan, setup and verify skills. When `./director` prints the next move, it names the file for it. These files are replaced by `refresh` like the others; one the manager changed is kept beside the new one.

## The manager's notebook

`notes.md` in this folder is the manager's memory between sessions: how you like the work done, what the project has taught it, who worked on what and how it ended, and the readiness assessment of each plan. Tell it "remember that…" and it writes that there. The notebook is context, not authority: approval and changes of team are recorded from your words in the chat, not from a line in the notebook. And the update (`refresh`) does not touch it.

If you move the work from Claude to Codex or the reverse, the manager first tells you which protection stops: the project settings bind Claude sessions only.

## When you want to look yourself

```sh
./director report                 # where we have reached, and the output for each stop
./director brief --task T1        # everything recorded about a task
./director team                   # who works now
./director watch --check          # macOS: can the relay run outside the T3 session? run it once, in a terminal
./director watch --stop           # stop the automatic relay
```

## After updating Project Director

```sh
./director refresh                # updates the instructions, the guides and the skills here; the record, the plans and the notebook are not touched
```

## Another project

Do not copy this folder: it holds the record of this project. Create a new manager with a clean context:

```sh
"<project-director>/bin/director" new --dir "/path/to/another-manager"
```

`instance/` holds the state database. Do not edit it by hand, and put the manager folder on a local disk, not on a network drive.
