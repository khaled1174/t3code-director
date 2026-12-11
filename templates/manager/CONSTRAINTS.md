# Constraints

This file is the owner's. Read it at the start of every session, before AGENTS.md. Where the two differ, this file wins. The owner may change it at any time; `./director refresh` never overwrites it.

## Stop and ask the owner only for these four

1. The plan cannot be carried out as written, or what is needed is outside it.
2. An action that cannot be undone or that leaves the project: publishing, Git push, buying, keys, deleting. One exception, decided when the owner approves the plan: a push and pull request that the approved plan's `delivery` names are done by `./director` itself. Merging stays the owner's.
3. A task that still fails after its repairs are used up (two, unless the plan sets another number): a third repair is the owner's decision. The record stops the task there by itself.
4. A result that neither the machine check nor the reviewer can verify.

## Kept by mechanism, not by this text

5. No new work is sent while someone is still writing in the project. Enforced by the engine: `./director` refuses the send.
6. Nobody changes the project's protected files outside their task's allowance. Enforced by the engine after the fact: a change it finds stops the task before its checks run. A plan in `observe` mode only records it.
7. Nobody writes outside the project folder and the temporary folder. For Claude sessions in a project whose guard is installed (its setup task, `./director guard-task`), the guard refuses it before it happens, together with Git changes, publishing and reading secret files; it reads the command text, so a script that opens files itself is not seen. For other agents it is an instruction only. A file an agent writes in its own temporary or scratch folder is allowed and is not a reason to stop. No agent, the manager included, runs Git: when the plan names `delivery`, `./director` makes the branch and the commits itself, and never discards work.

## Decide and record, without asking

8. Anything inside the plan that can be undone is yours to decide. Do not ask for confirmation. Write the decision and its reason in `notes.md`, and show it in the final report.
9. What is recorded is not asked again: the team, the sessions, the owner's earlier answers.
10. A question from a worker comes to you first. Answer it from the plan. Raise it to the owner only if the plan does not hold the answer.
