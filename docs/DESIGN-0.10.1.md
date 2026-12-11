# v0.10.1 — design: delivery stopped at every step

Tests and text only. No engine change: `src/director.ts`, `src/delivery.ts`, `src/evidence.ts`, `src/guard.ts`, `src/t3.ts` and `templates/project-guard/*` are as in 0.10.0; `src/cli.ts` changes only its version string. Plan (owner-facing): `docs/PLAN-0.10.1.md`.

## The crash model

A **point** is the moment just before one of these, named by what it is and its occurrence in the process (`git commit #2`, `gh pr create #1`, `transaction in delivery #5`):

- every Git or `gh` command `src/delivery.ts` runs, wherever it is called from (approval's preflight included), seen through `setGitTrace`;
- every write to the record made while `deliveryStep` or `deliveryGate` (and what they call: `commitTask`, `publish`, `deliveryHold`, …) is on the stack: each `tx`, and each single write outside a transaction (`put`; the events recorded after a commit, a push or a pull request are such writes, which the 0.10.0 scratch did not count). Seen by wrapping `tx`, `put`, `deliveryStep`, `deliveryGate` on the instance (`tests/delivery-lab.ts`, `instrument`). No hook was added to the engine.

**Simulated stop (in process).** At the point the record is closed and an exception is thrown from inside the engine. Every later point throws again, and every later record access fails on the closed handle, so nothing after the stop has an effect (in particular, `deliveryStep`'s catch-all cannot record an `error` block for it). The **new process** is a new `Director` on the same file, after the dead process's lease row is deleted (a dead pid's lease is ignored by the engine; ours is alive, so we remove it). The scripted T3 platform lives on, as T3 does.

**Real death (C4).** A child (`tests/delivery-crash-child.ts`) opens the record, arms the same recorder (`record` in the lab, shared, so both name the same points), and at the point sends itself SIGKILL. No `close`, no `finally`, no exit handler; the lease row really holds a dead pid; SQLite really finds a WAL from a connection that never closed. A second child finishes. (The order asked for `process.exit(137)`; SIGKILL is the same exit status and runs no exit path at all, so it was used.)

**What this represents.** A stop between any two steps of delivery, where every step is one external command or one SQLite transaction. "Just after a command or write" is "just before the next point". A stop inside a transaction is the stop before it (SQLite is atomic). A stop of the engine while `git commit` or `git push` itself runs is, for Git, the command completing (a child is not killed with its parent) and so equals "just before the next point".

**What it does not represent.** Git itself killed mid-command (an `index.lock` left behind, a half-written ref); `gh` killed after GitHub received the request but before it answered (covered in effect: the far side changed and the answer was lost is exactly "stop after `gh pr create`"); stops in the run machine outside delivery (dispatch, collect, checks: the property test of 0.6+ covers those); two processes at once (the lease serialises them; not swept). Machine checks are left out of the sweep's tasks (each costs a supervising node process, half a run's time); delivery reads no check.

## Scenarios

Each is one resumable function: every process calls it from the start, and it goes on from whatever the record says (submits/approves only what is not yet, amends only if the task is not yet there, abandons only if not yet abandoned). The driver ticks (the relay), sends the next ready task or review (the manager), and fails with state, reason and detail on any state it does not know; it never retries, accepts or runs `deliver` on the owner's behalf. Approving again after a stop during approval is the owner's command failing and being given again, not a decision.

| | Scenario | Mode |
|---|---|---|
| a | two tasks | pr |
| b | two tasks | branch |
| c | T1 fails its first review; the repair rewrites one of its two files and passes; T2 | branch |
| d | one task completes (push, PR); amendment adds T2; it completes (second push, same PR, body edited) | pr |
| e | plan one (T1) completes; plan two, different work, also names T1, completes | branch, no base: plan two starts from plan one's branch, so both plans' commits are on HEAD and the check can see a wrong adoption of plan one's T1 by plan two |
| f | a failing hook refuses T1's commit; the owner abandons; fixes the hook; `deliver`, tick | pr |
| deliver path | one-task pr plan, commit refused, hook fixed: one `deliver` commits, pushes, opens the PR (also C4's path) | pr |

## Invariants (one function, parameterised by scenario)

At every moment, the stop included, before recovery: no task's commit exists twice anywhere in the repository. Once recovery has finished: exactly one commit per task of its plan, holding exactly that task's files with the content the agent left; the record names that commit, and names no commit carrying another plan's trailer; base refs (local, remote-tracking, bare) unmoved; HEAD on the delivery branch; tree clean (not f); mode pr, complete: the bare branch equals HEAD, the far side (the scripted `gh` keeps the pull requests on disk) holds exactly one open pull request for the branch, its number is the record's, its body is the final report (`prBody()`); mode branch: no push and no `gh` call in any process, origin has only `main`; `plan_complete` raised where the scenario completes; no `delivery_blocked` event beyond what the scenario itself causes (none; f: `commit_failed`, `abandoned_work`), no task held for the owner. f: no commit, nothing on origin, no PR, no Git or `gh` write command at all after the abandon in any process, the work still in the tree.

## Determinism of the counts

Plan hashes (and so branch names) depend only on the spec; the scripted T3 and `gh` answer the same way every time; no time threshold is reached (`stallMs` is a minute). Each sweep runs the scenario twice without a stop and asserts that both reach the same points, in the same order, by name. A point not reached when it is the one to stop at is a failure.

## Double stops

For each point after a command that changes something outside (`git switch`, `git commit`, `git push`, `gh pr create`) and up to the write that records its result, the recovery run after that first stop is recorded, and every point of it is a second stop; a third process finishes. Not the full k×k product. Run for the deliver path in `npm test`, for every scenario under `npm run test:crash`.

## Open questions and choices

- Time. The 0.10.0 scratch took 163 s for (a). Runs start from a copied template repository and the sweeps' tasks have no machine check: (a) is about 78 s. `npm test` runs (a) single stops, the deliver path single and double, and C4; the rest is `npm run test:crash`.
- The lease is deleted by hand in the simulation only; C4 shows the engine itself takes over a dead pid's lease.
