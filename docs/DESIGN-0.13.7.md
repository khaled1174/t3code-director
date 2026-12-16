# Design 0.13.7 — `git-init`: the owner's decision to keep a new project in Git

The owner, on 16 December 2026, after the swarm project's manager stopped on a project that was not a Git repository: «ليش مو موجودة في
اعدادت المدير هو سوي القت» [why isn't it in the manager's settings that it does Git], then «نعم» [yes] to a command for it.

## The gap

No agent runs Git: the engine alone commits, and only for a plan the owner approved with `delivery`. But delivery needs a repository with
commits, and nothing in the engine made one. A project begun from nothing (the owner's swarm project: two files of specification) could
not be delivered, and the manager, forbidden Git, could only ask the owner to run `git init` by hand.

## The command

`./director git-init [--owner-said "WORDS"]`: the owner's decision, recorded like an approval (in a terminal, or by the manager with the
owner's words from the chat; refused without them outside a terminal). The engine:

1. Refuses, with nothing done, when: a run or a machine check is in flight; any task is between its run and its settlement (anything
   but not started, `needs_fix`, or settled); the folder is already a repository, or inside another one; Git is missing; no Git identity
   (`user.name`, `user.email`) is set. The task rule matters: in a repository the project's fingerprint is read through Git
   (`git-source-v1`), outside one by walking the folder (`filesystem-source-v1`), and the policy is part of the hash, so a task whose
   source hash was taken before `git init` would read as drifted after it.
2. Records `git_init_started` (with the owner's words), then runs `git init`, on `main` unless the owner configured `init.defaultBranch`.
3. Writes `.git/info/exclude`, inside `.git` (no file of the project is written): the names the fingerprint never reads, at any depth
   (`node_modules`, `__pycache__`, `.director`, …), and each file that looks like a secret by its exact path (`secretPath`, as delivery
   judges a commit: `.env` out, `.env.example` in).
4. Stages everything else, refuses if a secret-looking path is staged anyway (unstaged again), and commits it as one first commit with
   `--no-verify` (no hook of the machine runs) and `--allow-empty`. The commit names no words of the owner.
5. Records `git_init` with the words, the commit, the branch, the count of files and what was kept out; prints them, and whether the tree
   is clean (delivery needs it clean).

A first attempt that stopped after `git init` (recorded as started, a repository at the folder, no commit) is taken up again, not refused.

A plan approved without delivery is not changed: delivery applies from a plan that names it. The manager is told so in the plan skill,
`tool-docs.md` ("Delivery") and `AGENTS.md`'s list of decisions recorded with the owner's words.

## Tests

`tests/v0.13.7.test.ts` (A to E): the first commit of what the project holds, secrets and caches out, nothing of the project written, a
later cache not an untracked change, the words on the record and not in the commit; every refusal with nothing done; the owner's default
branch and the resumed first attempt; delivery's preflight passes afterwards; the command in help and refused on a manager with no record.
Five mutants of the lead's, each killed: no mid-task refusal, no in-flight refusal, secrets not excluded, `main` forced, no resumption.
