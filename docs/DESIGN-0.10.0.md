# DESIGN 0.10.0 — delivery: the engine does Git, agents never do

Source of truth: the work order of 6 December 2026 (English) and `docs/PLAN-0.10.0.md` (Arabic). Where they differ the work order wins; differences are listed at the end.

## Where each item lands

| Item | Code |
|---|---|
| D1 plan field | `normalize()` in `src/director.ts` calls `normalizeDelivery()` from `src/delivery.ts`. Absent field: the spec, its hash and every code path are unchanged (no delivery record, no Git call). `setPlan` creates the delivery record (no Git). Amendments carry the base spec's field; `prepareAmendment` already refuses any key but `tasks`. |
| D2 summary | `describePlan` (English, two `DECISION for the owner:` lines); `describeAmendment` drops them and says the added tasks go to the same branch; `report()` in `src/cli.ts` shows `التسليم (قرار المالك): …` next to the team line, the same place the owner's other decisions are shown in Arabic. |
| D3 preflight | `preflight()` in `src/delivery.ts`, read-only except `git fetch` / `git ls-remote` when asked. Called by the CLI `plan` / `plan-show` (WARNING lines, no network), by `Director.approve` (refuses, network allowed in `pr`), and by the send gate at the first execute send (owner stop `delivery_blocked`). |
| D4 branch | `Director.deliveryGate` → `createBranch()`, at the first execute send, before the fingerprint of that send. |
| D5 commits | `Director.deliveryStep()` (the reconcile step) → `commitTask()` in `src/delivery.ts`. |
| D6 clean tree | `Director.deliveryGate` (send gate) and the engine-lead loop in `step` (a wait is skipped there, not thrown, so the relay does not log an error every cycle). |
| D7 never committed | `SECRET` (copied from `templates/project-guard/director-guard.mjs`, test keeps them equal) + the fingerprint's own secret names; `commitTask` unstages (`git reset -q`, index only) and blocks. |
| D8 push / PR | `publish()` in `src/delivery.ts`, called from `deliveryStep` when every task of the plan is settled and mode is `pr`. |
| D9 failure, `deliver` | `deliveryBlock()` records `blocked` and raises one `needs_owner`/`delivery_blocked` notice per distinct cause. CLI `deliver` and `deliver --status`. |
| D10 git_changed | unchanged in `afterExecution`; the gate adds the HEAD/branch check at every send. |
| D11 texts | CONSTRAINTS points 2 and 7, `SHIPPED_CONSTRAINTS` + 0.9.x hash, tool-docs "Delivery", AGENTS.md (deliver), coordinator prompt sentence, skills, README. |
| V1 | `checkTask` stores `ms` on each result; `report()` and the PR body total it. |
| V2 | `describePlan`: argv repeated in 3+ tasks → one WARNING per argv. |
| V3 | text in `director-plan` and `director-setup`. |

## The delivery record

Kind `delivery`, id = the root plan hash (the hash of the plan the owner approved first; amendments keep it). Shape:

```
{ root, mode, base?, branch, remote, draft,          // branch: as named, or the default director/<slug>-<root[0:8]>
  state: 'pending' | 'active',                        // pending until the branch exists
  creating?: { base, startRef, startCommit, at },     // intent recorded before `git switch -c`
  base: <resolved name>, start: <sha>, baseAtStart: <sha>, createdAt,
  head: <sha>,                                        // the last commit the engine made or adopted (start at first)
  dirtyBy: <taskId> | null,                           // the task of the last execute send since the tree was last clean
  tasks: { [id]: { intent?: at, commit?: sha, empty?: true, at, plan } },
  push: { head, at } | null,
  pr: { url, bodyFor? } | { manual: true, compareUrl } | null,
  blocked: { cause, detail[], at, task? } | null }
```

States: `pending` → (first execute send, preflight passes, branch created) `active`. `blocked` is orthogonal: set by any failure, cleared by the reconcile step when it finds nothing wrong. Tasks stopped for it (reason `delivery_blocked`) keep what they were in `deliveryHeld` and get it back when it clears.

## The reconcile step (`deliveryStep`), exact order

Safe to call any number of times; every Git side effect is outside SQLite transactions (intent → do → result).

0. No `delivery` in the plan → return. Record `pending`: if a task is stopped `delivery_blocked`, run the preflight (fetch in `pr`); clean → release those tasks (the next send creates the branch). Return.
1. Plan not approved (abandoned, revoked): no Git writes. Only: tree dirty and the dirt's task abandoned → blocked `abandoned_work` with the paths. Return.
2. A run or a check is in flight → return.
3. Branch must be the delivery branch. Commits in `head..HEAD`: each must carry this plan's (or an amended version's) `Director-Plan` and a `Director-Task` whose task has an intent and no result → adopted (result + head move). Anything else → blocked `head_moved` (`HEAD moved outside the director: <old> -> <new>`). Return on block.
4. For each settled task (plan order) without a result: `dirtyBy` is not that task → `{empty:true}` (its work was never in the tree alone, so there is none); otherwise `commitTask`: status clean → `{empty:true}`; else intent → `git add -A` → staged names → a secret → `git reset -q` (index only) and blocked `secret`; → `git commit -F -` → failure → blocked `commit_failed` (last 20 lines); → result `{commit}`, `head`, `dirtyBy:null` → tree not clean after the commit → blocked `hook_changed_files`.
5. Tree dirty and no unsettled task owns it (`dirtyBy` null, settled or abandoned) → blocked `unattributed` / `abandoned_work` with up to 20 paths (an existing block stays as it is).
6. Every task settled and mode `pr` → `publish`: push (`git push -u <remote> <branch>`) unless `push.head` is `head`; then `gh` (from `DIRECTOR_GH` or PATH) after `gh auth status`: a PR already recorded → `gh pr edit <url> --body-file` once per new head (best-effort, an event if it fails); else `gh pr view <branch> --json url,state,headRefName,isCrossRepository` open and same branch → adopt; else `gh pr create --base --head --title --body-file [--draft] [--repo owner/name]`. No `gh` or auth fails → `{manual:true, compareUrl}` (github.com https/ssh only, else null).
7. Nothing blocked → clear `blocked`, release tasks held for it.

## Every place a Git or gh command runs (all in `src/delivery.ts`, `execFileSync`-style, argument arrays, cwd = project root, `GIT_TERMINAL_PROMPT=0 GH_PROMPT_DISABLED=1 GIT_EDITOR=true GIT_OPTIONAL_LOCKS=0`, 60 s local / 120 s network)

- Reads (preflight, gate, status, reconcile): `rev-parse`, `symbolic-ref`, `--no-optional-locks status --porcelain -z`, `config --get`, `remote get-url`, `check-ref-format --branch`, `rev-list --count`, `log --format`, `diff --cached --name-only -z`, `merge-base --is-ancestor`.
- Network reads: `fetch <remote> <base>` (approve and first send, `pr` only), `ls-remote --heads <remote> <branch>` (same).
- Writes: `switch --no-track -c <branch> <start>` (once per plan), `add -A`, `reset -q` (index only, secret case), `commit -F - --cleanup=whitespace`, `push -u <remote> <branch>`.
- gh: `auth status`, `pr view`, `pr create`, `pr edit`.
- Never: `reset` with a commit or paths, `stash`, `checkout -- <paths>`, `clean`, `restore`, `rebase`, `merge`, `push --force`, `+refspec`, `branch -D`, `--no-verify`, `--allow-empty`, `--amend`, author override.

## Open questions and the choice made

1. **Which hash in `Director-Plan`.** The plan hash at commit time; adoption accepts any hash of the amendment chain.
2. **Adoption needs an intent.** A commit carrying trailers is adopted only for a task whose intent is on record without a result, so a commit an agent writes with copied trailers is never adopted (it is `git_changed`, then `head_moved`).
3. **Worktree sessions.** Delivery works in the bound project folder. An active executor in another folder is a preflight problem.
4. **Base absent in `branch` mode** is the branch checked out at the first send; a following plan therefore starts from the previous delivery branch (stacked), as the order says "the current branch".
5. **Git writes while paused** are allowed (pause stops runs, not commits of approved, verified work); after `abandon` or `revoke` there are none.
6. **`retry` on `delivery_blocked`** is refused with the pointer to `deliver`: one exit, as the order asks.
7. **An agent's commit the owner accepts** (`git_changed` → `accept`) is not adopted: the next send stops `delivery_blocked` (`HEAD moved`) until HEAD is the recorded commit again (e.g. `git reset --soft <recorded>` by the owner keeps the work in the tree, and the engine commits it with the task). Safer than adopting history the engine did not write.
8. **Trailer commits for an abandoned task** are never made; its dirt blocks.
9. **Commit message "Checks:" line** reads `Checks: <n> machine checks passed` (the order's `<n passed> machine checks` reads oddly in English).
10. **`gh pr view` with no PR**: exit code/text not verifiable here (no GitHub access from this machine). Any non-zero exit or a non-open state leads to `gh pr create`; GitHub itself refuses a second open PR for the same head, so no duplicate can be made by this path.

## Differences from PLAN-0.10.0.md

- The plan asks for two patches (from 0.9.0 and 0.9.1); the work order says not to build patches. None built.
- The plan's D2 line says "ask once"; the work order's D11 puts that in the planning skill. Done there.
- The plan's risk 5 (guard files under `.claude/` entering the setup task's commit when they are not ignored) is not surfaced as its own summary line: the SG task's commit contains them like any other file it wrote. Not in the work order; left as a known risk.
- The work order writes `git switch -c <branch> --no-track <remote>/<base>` (and `<base>`); the engine resolves that ref to a commit first, records it as the intent, and switches to the commit (`git switch --no-track -c <branch> <sha>`). Same result, and the start recorded is exactly the start used, even if the ref moves in between.
- `git fetch` runs at approval and at the first send (mode pr) as ordered; `git ls-remote --heads` is added at the same two points to see a delivery branch that already exists on the remote.

## Checked in T3 Code 0.1.13's source (`/home/claude/pingdotgg/t3-0113`)

Question: does T3 itself create commits or branches in the project folder during a normal (non-worktree) thread?
Answer, from reading the source (strong inference, not seen live): no. Its checkpoints are refs under `refs/t3/orchestration-v2/checkpoints` (`apps/server/src/orchestration-v2/CheckpointService.ts`), built with a temporary index (`GIT_INDEX_FILE`), so HEAD, the branch and the index are untouched. It commits, pushes and opens pull requests only when the user asks from its Git panel (`gitRunStackedAction` in `ws.ts` → `GitManager.runStackedAction`). It renames a branch by itself only for a worktree thread on a temporary branch, at launch (`ThreadLaunchService.ts`, `worktreePath !== null`). So the delivery HEAD/branch check cannot be tripped by T3 in the supported setup (sessions on the project folder); a session on a worktree is refused by the delivery preflight anyway.

## Verified rather than assumed (work order, "Things I have NOT verified")

- Only three places set `verified_done` / `accepted`: `checkTask` (checks-only), `afterReview` (review pass, returned to `completeAttempt`), `acceptFindings`. `applyAmendment` copies states, it does not change them.
- Two execute attempts are never in flight together: `sendTask`'s `eligible` refuses any send while any attempt is `prepared`/`running`/`unknown`, and refuses an execute send while another task is `running`/`reported_done`/`verifying`/`needs_fix`/`delivery_unknown`. It does NOT refuse one while another task is `awaiting_owner` or `blocked_external`: that is exactly where D6's wait applies.
- `fingerprint` in git mode is unchanged by a commit of the same files (test "fingerprint (git mode) …").
- The `plan_complete` raise site (`step`) is outside any transaction; `deliveryStep` runs after it, outside any transaction (test "the commit runs outside any transaction …").
