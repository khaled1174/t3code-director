# Plan v0.9.0 — Permissions and what remains of the setup plan

**The owner's request (5 December 2026, 20:38):** «حط خطة وابدأ نفذ الصلاحيات والمتبقي من الخطة كلها» [make a plan, and start executing the permissions and all of the remaining plan].

## What was verified before the design (confirmed)

- **T3 0.1.13 loads the project settings for Claude sessions:** `settingSources: ["user","project","local"]` (or `["project","local"]` with a custom home folder), from the code of that same release (`apps/server/src/orchestration-v2/Adapters/ClaudeAdapterV2.ts`, the tag `v0.1.13`). And a session with full permissions runs in `bypassPermissions` mode.
- **Official documentation (code.claude.com):** `deny` rules in the project settings block even in `bypassPermissions`. A `PreToolUse` hook works in this mode and can refuse. The project settings hooks are used in SDK sessions without "folder trust", and `deny` rules do not need it. And `Read`/`Edit` rules cover, in Bash, the commands that Claude Code parses (`cat`, `head`, `tail`, `sed`, `tee` and redirection), not a script that opens the file itself. And an edit to the settings file is loaded into the running session.
- **Not yet proven:** the Claude Code version that T3 carries on the owner's machine, and whether all of this actually happens in a live T3 session. That is the job of item 12 (live).

## Items

| # | Item | What is built | Acceptance |
|---|---|---|---|
| A | A run in which the provider failed is not counted | A run that ended with a platform error (`provider_error` or `quota`) with no result is marked, and does not enter the count of `maxRuns`. This was found in a news-radar run today | A red test on 0.8.2: a plan in the full worst case with one provider failure stops at `run_limit`. Green afterwards |
| 11 | The project guard (permissions) | A template in the package: `templates/project-guard/` with a `director-guard.mjs` hook and a block list. For Claude sessions, it blocks: reading secrets and printing them, any change in Git, publishing, writing outside the project and the temporary folder, and disabling the guard itself. **Open design decision:** the manager does not write to the project, so the guard arrives through a setup task that the coordinator writes, and `./director guard-task` prints it, ready with its checks | A test for each rule with typical commands: what must be blocked, and what must not be blocked (the patterns that used to block by mistake, and the `test` loophole) |
| 12 | Testing the guard | The automatic part: a check in the setup task that runs the installed hook on samples and compares. The live part: trial text for the owner on csvstat | The check fails on a broken or missing hook. The live part is at the owner's |
| 36 | A result measure for each plan | A line in the planning skill | Text |
| 37 | Severity line in `reviewNotes` | A line in the planning skill, within the summary rather than as a separate question | Text |
| 35 | Review level for each task | An optional field `review: "checks"`: a task that has machine checks is accepted with no reviewer. The default is a full review. It appears in the plan summary as a separate decision for the owner, and the task is marked in the report | A plan that asks for it for a task with no checks is rejected. The task is not sent to the reviewer. The report says "accepted on the checks alone" |
| — | Constraints file and texts | Point 7 in `CONSTRAINTS.md` says what is now enforced and for whom. The setup skill proposes the guard for a Claude coordinator, instead of "do not propose hooks" | Text |
| 38 | Baseline trial | A written protocol that the owner runs (a small plan with one session, against the manager) | Live, at the owner's |
| — | Notification channel | `notify` already accepts a command from the owner. Two ready recipes are written for it (an iMessage to himself, and ntfy) | The owner chooses it and tries it |
| — | Documentation | `PLAN-setup.md` (the title, item 40, and today's two runs), and removal of the old path | Text |

## What is not built, and why

- **34 (raising the run limit by the owner's decision):** with item A, the run limit at its default value is not reached before the third repair. And an added task can push the run count up in its worst case. So the new command adds a surface for a case that does not happen. If it does happen, it is a fault to be fixed.
- **Notes 1, 2, 4 and 6 of the seventh check:** by the owner's decision («صلح ٥ و ٣ فقط» [fix 5 and 3 only]).
- **Blocking for Codex sessions:** there is no tested equivalent mechanism. Detection (Git and the protected files) and the instructions remain. `team` warns in advance when the work moves to a model that the guard does not cover (item 8).

## Limits of the guard (written to the owner as they are)

The hook reads the text of the command. A script that opens a file itself (`node -e`, `python`), or a command that reads a file without naming it (`grep -r` from the folder), is not seen. So detection after execution remains the guarantee for Git and the protected files, and the hook is a layer that blocks the common forms before they happen. The hook refuses and does not ask: a question inside an unsupervised session would stop the work until the owner acts.

## Order

A, then 36 and 37 (small) ← 11 and 12 (the largest) ← 35 ← the texts and documentation ← full verification (the test set, the properties, and the mutants on the new code) ← an install rehearsal from 0.8.2 ← the delivery, with the texts of the two live trials.
