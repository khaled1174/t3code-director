# Changed assertions of earlier tests (v0.12.4)

Each entry: the file and test, the assertion before (0.12.3) and after (0.12.4), and why. No test was deleted. Where the lab's stand-in for gh
changed, that is listed too (it is test infrastructure, not an assertion, but every test that uses it reads through it).

## Stand-ins for gh

- `tests/delivery-lab.ts` (the lab's gh): gains `pr list --head BRANCH --state open --json …` (exit 0 with `[]` and a newline when none is
  open); a reading (`pr list`, `pr view URL`) fails while `view-refusals` is above zero in one of three ways (`fail-how`: `exit1` exit 1 and an
  error text; `503`, the default, exit 1 with empty stdout and `HTTP 503: Service Unavailable (https://api.github.com/graphql)` on stderr, as
  the lead's addendum measured on gh 2.46.0; `junk` exit 0 and HTML). `pr view BRANCH` (no longer used by the engine) now exits 1 both for
  "none" and on a failure, as measured. New helpers: `authFail`, `foreignPush`, `remoteSha`. `refuseViews(root, n)` keeps its name and its
  default (a server error); it now counts readings of either kind, because a reading is now a `pr list`.
- `tests/v0.10.0.test.ts` (its node stand-in): answers `pr list` from the request it opened (kept beside its log), #7 for mode `exists`, a
  fork's request for mode `fork`; mode `authfail` fails every `gh pr …` with exit 4 as a gh that is not signed in does.
- `tests/delivery-random.test.ts` (its node stand-in): answers `pr list` from the request it opened (see below).

## tests/v0.10.0.test.ts

| Test | Before | After | Why |
|---|---|---|---|
| D3 (red): each preflight problem is named | warning ends "the branch will be pushed and the owner gets a compare link" (auth fail) and "…compare link instead of a pull request" (gh missing) | "nothing will be pushed and no pull request opened; the director commits on the branch here and stops (gh_unavailable)" | Plan A7: without a working gh nothing is pushed. |
| D8 (red): mode pr: pushed and one pull request opened | a `gh pr view` call was made; three delivers read `['pr','view',URL]` each | a `gh pr list` call was made; three delivers read `['pr','list','--head']` each (the recorded request is in the list, so it is not read by its address) | Plan A1: the reading is `pr list --head`; `pr view URL` only for a recorded request not in the list. |
| D9 (red): a push that fails blocks delivery | with the remote removed: `push_failed` "git push origin … failed" | `pr_branch` "git ls-remote origin could not read … on the remote" (no push is tried) | Lead's addendum (A2): the remote's branch is read before the first push; a failed reading of it stops `pr_branch`. The rest of the test (after the fix: one push, one request) is unchanged. |
| D8: without gh, or with gh not signed in | blocked null, pushed true, `compareUrl` set, the bare repository has the branch | blocked `gh_unavailable`, pushed false, the detail holds the push command and the compare link (or "on the remote's page"), the bare repository has only main | Plan A7 and acceptance (i). The test's name says so now. |
| D8: a push is never forced | blocked `push_failed`; the remote keeps the other commit | blocked `pr_branch` naming the other commit; the remote keeps it (unchanged) | Addendum A2: the foreign commit is seen before any push is tried. |
| D8: only an open request of this repository is adopted | `G.findPr(…)` gives `approved` / `base` / null for merged / null for a fork | `G.listOpenPrs` + `G.judge`: `adopt` / `pr_base` / `create` for merged (not listed) / `pr_branch` for a fork's request of the same branch name | `findPr` (`gh pr view BRANCH`) is gone (R1). A fork's request of the same name is no longer ignored: the director cannot prove which request a push writes into, so it stops (the direction that writes less). |

## tests/v0.12.2.test.ts

| Test | Before | After | Why |
|---|---|---|---|
| A: a pull request to the plan's base is adopted as before … retargeted by the owner is adopted at deliver | the request was planted for a branch that was not on the remote | the owner pushes the branch (at its start) before planting the request; the assertions are unchanged | Setup only. A real request exists only for a branch on the remote; the lab then gave an empty `headRefOid`, and the gate (rightly) proves nothing from a missing field (`pr_unverified`). |
| A (lead): a request adopted by a delivery step … has its base on record at once | the same planting | the same change of setup; assertions unchanged | As above. |
| A: a recorded pull request with no base is looked up at the next deliver | counted `gh pr view` calls ("a relay step does not look", "deliver looks once", "read again at every deliver") | counts `gh pr list` calls, the same numbers | Plan A1: the reading is `pr list`; the recorded request is in the list, so it is not read by its address. |

## tests/v0.12.3.test.ts

| Test | Before | After | Why |
|---|---|---|---|
| A (d): a gh without the merged head | merged with no `headRefOid`: no block, the request taken to hold the head; later work `pr_merged`; replacement adopted | merged with no `headRefOid`: `pr_unverified` ("does not report headRefOid"), `prDelivered` false, nothing written; with the head given again: delivered; later work `pr_merged`; replacement adopted (the last three as before) | Plan A2/A3: a field gh does not give is no proof; 0.12.3's assumption ("merged at the head when everything was pushed") was a belief, not a reading. |
| A (f): a reading that fails writes nothing … | counted `gh pr view` calls per try | counts `gh pr list` calls per try; every other assertion unchanged | Plan A1. |
| A: one reading before a write, one at each deliver … | deliver: `[['pr','view',PR(1)]]`; a write: `[['pr','view',PR(1)],['pr','edit',PR(1)]]` | deliver: `[['pr','list','--head']]`; a write: `[['pr','list','--head'],['pr','edit',PR(1)]]` | Plan A1 and the cost rule (one `pr list` per write; `pr view` only for a recorded request not in the list). |
| B: the first write of a command outside the lease is checked; later writes … are not cut off by the mark | after a first write passed, the mark appeared and `approve` still wrote (`approved === h`) | `approve` after the mark is refused (`upgraded`), nothing written | Plan B1 (R7): "once per process" goes; every transaction outside the lease is checked after it has the write lock. The test's name says so now. The first and last parts (refused before any write; no new record while marked) are unchanged. |

## Second verification (the lead)

- `tests/v0.12.4.test.ts`, "A (i): without a working gh nothing is pushed": for a gh that is there and fails, the stop was asserted right after the relay's step. Now: no stop and a failed reading on record after that step, then `deliver`, then the same assertions. Why: the lead's change (a failing gh is retried by the relay and stops only when the tries are used up, or at `deliver`).
- `tests/v0.10.0.test.ts`, "D8: without gh, or with gh not signed in": the same, for the signed-out case (one line added before the assertions).
- `tests/v0.12.4.test.ts`, "A (a): a failed reading is never none": two more ways of answering wrongly in its loop (`object`, `entries`); the lab's gh gained them. No assertion changed.
- Three tests added, marked `(lead)` in their names: see `mutation.md`, second table.

