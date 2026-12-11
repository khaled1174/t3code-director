# v0.13.1: changed assertions of earlier tests

No assertion was deleted to make a test pass, and none was loosened where the behaviour it held stays. Four kinds of change: the version
(0.13.0 to 0.13.1, as at every release); a run limit that cannot cover the plan now waits for the owner's choice (B.3), so the tests that
spend runs under such a limit record that choice first; gh is told its host (C.5); and the limit of 0.12.5 that C.2 removes (deliver with a
task open did not read the remote's branch or the push destinations).

## The version

| Test file | Test | Was | Now |
|---|---|---|---|
| `tests/v0.11.0.test.ts` | release: 0.12.4 is printed and installed | 0.13.0, `install-0.13.0.sh` | 0.13.1, `install-0.13.1.sh`; `install-0.13.0.sh` added to the scripts that must be gone |
| `tests/v0.11.3.test.ts` | F1: the install script… | `install-0.13.0.sh`, `TARGET="0.13.0"` | `install-0.13.1.sh`, `TARGET="0.13.1"`; `install-0.13.0.sh` must be gone |
| `tests/review-0.7.0.test.ts` | D2: the install script refuses while a manager's lease is held… | `install-0.13.0.sh`, `TARGET="0.13.0"` | `install-0.13.1.sh`, `TARGET="0.13.1"` |
| `tests/publish-clean.test.ts` | the install script has no default folders and refuses without a package | `install-0.13.0.sh` (twice) | `install-0.13.1.sh` |
| `tests/news-radar.test.ts` | item 27, command line | help matches `v0.13.0` | `v0.13.1` |
| `tests/phase3.test.ts` | item 9, command line | help matches `v0.13.0` | `v0.13.1` |
| `tests/v0.10.0.test.ts` | D2, D3, D9, V1 (red): the command line | help matches `v0.13.0` | `v0.13.1` |

## B.3: the owner's choice before a run is spent under a short limit

Each of these tests spends runs while the runs left cannot cover the plan. In 0.13.0 nothing waited; now `dispatch` and `verify` are
refused until `spend --owner-said` is recorded. Each test records it at the point where the plan became short, and then asserts what it
asserted before.

| Test file | Test | Change | Why it is short there |
|---|---|---|---|
| `tests/hardening.test.ts` | a pause after preparing the outbox but before calling transport is known not sent | `f.d.spend(…)` after the approval | `maxRuns: 1`, two runs needed |
| `tests/news-radar.test.ts` | item 28: the run account is told before the limit is hit… | asserts first that the dispatch is refused with the decision, then `f.d.spend(…)` | `maxRuns: 4`, six needed |
| same | same | `nextStep('T3')` matched "`accept` does not apply to this state"; now it matches "(3) if the owner takes T2 as it is" | B.1: the decision is one sentence for the plan, whatever task it is asked about (departure 4) |
| `tests/phase3.test.ts` | item 9: adding tasks does not release a task that stopped at the run limit… | `f.d.spend(…)` after the approval | `maxRuns: 1` |
| same | item 9, command line | `./director spend --owner-said …` after the approval | `maxRuns: 1` |
| `tests/v0.10.0.test.ts` | D6 (red): another task's unsettled work in the tree makes a send wait… | (second verification by the lead) no `spend`: the runs are asserted not short (2 left, 2 needed), and `spend` refused | a task at its repair limit needs no run; the build had added `f.d.spend(…)` here, and in D6 (defence), because it counted two |
| same | D6 (defence): should a settled task ever be seen… | the same | the same |

## C.5: gh is told its host

| Test file | Test | Was | Now | Why |
|---|---|---|---|---|
| `tests/v0.10.0.test.ts` | D8 (red): mode pr: at completion the branch is pushed… | `--repo acme/demo` | `--repo github.com/acme/demo` | C.5 |
| same | D8: draft:true opens a draft… | `--repo acme/demo` | `--repo github.com/acme/demo` | C.5 |
| same | D8: only an open pull request of this repository is adopted… | `G.listOpenPrs(…, null)` | `G.listOpenPrs(…, 'acme/demo')` | C.5: gh is not asked without a named repository (it would choose the host itself) |
| same | D9 (red): a push that fails blocks delivery… | with the remote removed: `pr_branch`, "git ls-remote origin could not read" | `push_destination`, "could not read where a push goes" | departure 6: with no github.com repository named, gh is not called, and where a push goes cannot be read; the rest of the test (the remote put back, one push, one request) is unchanged |
| same | D8: without gh, or with gh not signed in, nothing is pushed… | the fourth case (a local remote, gh missing): `gh_unavailable` with the push command | `push_destination` ("not a GitHub repository"), nothing pushed | departure 6; the three github.com cases are unchanged |
| `tests/v0.12.5.test.ts` | A (c) (guard): the same repository in another spelling… | every `pr` call has `--repo acme/demo` | `--repo github.com/acme/demo` | C.5 |
| `tests/delivery-lab.ts` | (the lab's gh) | took `--repo OWNER/NAME` | refuses `--repo` without its host, takes `github.com/OWNER/NAME` | C.5 says so |

## C.2: the limit of 0.12.5 that this version removes

`tests/v0.12.5.test.ts`, "A (e): with a task open, a reading that cannot prove the stop gone leaves it standing (pr_merged; push_destination;
pr_branch from the remote's branch)". Its comment said that deliver with a task open does not read the remote's branch or where a push goes.

| Part | Was | Now | Why |
|---|---|---|---|
| comment, and the push_destination case's comment | "where a push goes is not read with a task open" | the reading finds the cause again, and the stop stands | C.1 |
| the third case | `deliver` while T2 is open: `blocked` null ("the remote is not read then"); T2 reviewed; `pr_branch` at completion; T3 added and held | `deliver` while T2 is open: no write, `pr_branch` now; T2's review is held; `deliver` again: still `pr_branch`, T2 held, the outside world unchanged | C.1: the remote's branch is read with a task open, so the stop comes before T2's review and holds it |

The push_destination and pr_merged cases are unchanged: their causes are still there, so the stops stand (the same cause stays word for word).

## Tests that gained, not changed

- `tests/properties.test.ts` (the gate): two owner actions (`open`: a task added, sent and checked, left open; `finish`: its review), one
  judgement (a deliver or a relay step that starts with a task open runs no write command), and the count of such delivers asserted above 0.
- `tests/delivery-crash.test.ts`: scenario k (the owner's deliver while T2 is open; nothing written; then the rest), swept by `test:crash`.
- `tests/v0.13.0.test.ts` is unchanged; `docs/evidence/v0.13.0/rules.md`, which it reads, has one phrase changed (design note, departure 8).
