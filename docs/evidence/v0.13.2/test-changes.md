# v0.13.2: changed assertions of earlier tests

No assertion was deleted to make a test pass, and none was loosened where the behaviour it held stays. Four kinds of change: the version
(0.13.1 to 0.13.2, as at every release); a stop of the same cause with other facts is now rewritten (A.4: 0.13.1's plan said "word for
word", the plan's error); refresh writes every file beside its target and renames it (C.3), so the order of the writes is the order of the
renames and a write that fails leaves no target changed; the install runs the package's own refresh by path and reads `refresh --check
--json` (C.4), and says only what was tried about the relay and a watch (C.5).

## The version

| Test file | Test | Was | Now |
|---|---|---|---|
| `tests/v0.11.0.test.ts` | release: 0.12.4 is printed and installed | 0.13.1, `install-0.13.1.sh` | 0.13.2, `install-0.13.2.sh`; `install-0.13.1.sh` added to the scripts that must be gone |
| `tests/v0.11.3.test.ts` | F1: the install script… | `install-0.13.1.sh`, `TARGET="0.13.1"` | `install-0.13.2.sh`, `TARGET="0.13.2"`; `install-0.13.1.sh` must be gone |
| `tests/review-0.7.0.test.ts` | D2: the install script refuses while a manager's lease is held… | `install-0.13.1.sh`, `TARGET="0.13.1"` | `install-0.13.2.sh`, `TARGET="0.13.2"` |
| `tests/publish-clean.test.ts` | the install script has no default folders and refuses without a package | `install-0.13.1.sh` (three times: the name, the message, the usage line) | `install-0.13.2.sh` |
| `tests/news-radar.test.ts` | item 27, command line | help matches `v0.13.1` | `v0.13.2` |
| `tests/phase3.test.ts` | item 9, command line | help matches `v0.13.1` | `v0.13.2` |
| `tests/v0.10.0.test.ts` | D2, D3, D9, V1 (red): the command line | help matches `v0.13.1` | `v0.13.2` |

## A.4: the same cause with other facts is told as it is now

| Test file | Test | Was | Now | Why |
|---|---|---|---|---|
| `tests/v0.13.1.test.ts` | C2: with a task open the same cause stays word for word… (title now ends "(v0.13.2: the same cause with other facts is rewritten)") | the request moved from `staging` to `dev`: `assert.deepEqual(again.st.blocked.detail, first.detail)` (the stop word for word) | the stop is still `pr_base`, its sentence says `targets dev`, and the task is still held | the plan's A.4: 0.13.1 kept the old sentence (the plan's error). The first half of the test (the same base read again: the stop word for word) and the second (`pr_merged` stays while merged with work to come) are unchanged |

## C.3: every write beside its target, then renamed

| Test file | Test | Was | Now | Why |
|---|---|---|---|---|
| `tests/v0.13.1.test.ts` | A2: the index is written after every file it names… | the writer logged writes by path; the order assertions read `AGENTS.md`, `CLAUDE.md`, the record (renamed from its `.tmp`) and `director`; at least 16 files the index names were written before it; a write of `README.md` that failed left the guides written before it (this version's text) | the writer logs renames by their target and fails a write beside (`README.md.refresh-…`), and has the `remove` the Writer now needs; the order assertions read the renames; the files the index names that this refresh changes (the guides and the run skill, at least 5) are renamed before it, the record after it; `README.md` is made older first so that it is written; after the failed write no guide is renamed into place (`guides/` is empty), and the old index, record and command are as they were | C.3: "when a write fails before the renames begin, what was written beside is removed and no target has changed"; C.1: a file already as shipped is not written, so the count of files written is the count that changes |

## C.4: the install runs the package's own refresh by path and reads its JSON

| Test file | Test | Was | Now | Why |
|---|---|---|---|---|
| `tests/v0.13.1.test.ts` | A4: the install script checks every manager with the new refresh --check… | the check found as `"$S/src/cli.ts" refresh --check --state "$M/instance/state.sqlite"`; step 6 matched `(cd "$M" && ./director refresh)` and `(cd "$M" && ./director refresh --check)` | the check found as the call `check "$S/src/cli.ts" "$M"` (the function runs `refresh --check --json` by path and reads its exit code and JSON); step 6: `node --experimental-strip-types --no-warnings "$PKG/src/cli.ts" refresh --state "$M/instance/state.sqlite" \|\| say "refresh failed in $M (above)"`, then `check "$PKG/src/cli.ts" "$M"`; the order assertions (checked after every refresh, DONE after the checks, NOT DONE and exit 1 before DONE) are kept | C.4 |
| `tests/v0.11.3.test.ts` | F1: the install script: relays stopped, hold, backup, patch, compare, release, refresh… | the last step found as `./director refresh)` after `== 6.` | found as `"$PKG/src/cli.ts" refresh --state "$M/instance/state.sqlite"` after `== 6.`; the order is unchanged | C.4 |
| `tests/v0.12.2.test.ts` | B2: the install script: .upgrading written, hold, backup, patch, compare, .upgrading removed, release, refresh… | the same, `./director refresh)` | the same as F1 | C.4 |

## C.5: the install says only what was tried

| Test file | Test | Was | Now | Why |
|---|---|---|---|---|
| `tests/v0.13.1.test.ts` | F: the install stops idle relays and any watch… | `said_stopped` matched "the next ./director command starts the relay" and "started again by whoever ran it"; each stop recorded as `$M\|$KIND\|$PID` | matches "the manager's next ./director collect starts the relay again; report and brief do not start it" and "whoever ran it starts it again, as it ran"; recorded as `$M\|$KIND\|$PID\|$OPTS` (the options the watch ran with); the other assertions (which it is by `ps -o args=`, named after DONE and in every stop after step 4, nothing started in step 6) are unchanged | C.5: report and brief do not start the relay; `collect` does (tests/v0.13.2.test.ts C5 runs it) |

## The run limit as the engine counts it (found by B.5)

| Test file | Test | Was | Now | Why |
|---|---|---|---|---|
| `tests/properties.test.ts` | property: under random faults no step breaks safety… (`safety()`, "run limit exceeded") | every run of the plan that was sent counted against `maxRuns`, a run the platform failed before any result included | such a run (`uncounted`: `quota`, `provider_error`) left out, as `counted()` and the limit have defined it since v0.9.0 | the limit (12 runs for two tasks) was never reached in this property before B.5's runs spent elsewhere made it reachable; then the first `npm run test:property` failed on a sequence where a review ended in `quota` (uncounted) and the engine, rightly by its own rule, sent one more run (`/home/claude/scratch/logs/v0132/12-property-first-failed.log`, seed 283925949). The assertion counted what the rule does not; it now counts what the rule counts, and still fails on any run past it |

## A test file of this version that is not new

`tests/properties.test.ts`: two properties gain what the plan asks (A.3, B.5); no assertion of them was changed or removed. The engine's
property gains three owner actions (runs spent elsewhere, `spend`, the owner told), a statement (one notice per shortage episode; a notice
handed over only while its episode is on) and, in the owner's way out, `spend` when the runs are held; the gate property gains two
actions (a remedy of the stop that stands, and a stop built and then remedied with a task open), its liveness statements, and a time of
its own for every step, with which the comparison of `pushed` with the far side (0.12.5 A2) runs whenever the reading on record changed,
not only when its time changed.

## Second verification by the lead (10 December 2026)

No assertion was changed. Two tests added to `tests/v0.13.2.test.ts`, named "(lead)": `abandoned_work` stands while any of the abandoned
work is still in the tree; with no run left, `collect` is named as the step that spends no run for a report whose checks have not run.

