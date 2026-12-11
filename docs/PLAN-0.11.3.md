# Plan for v0.11.3 — the fixes from the independent review of 0.11.2

**The owner's request (7 December 2026):** «وكل اوبس بالاصلاح» [assign Opus to the fixes], after he handed the lead an independent review of the 0.11.2 archive and the lead confirmed its ten notes in the code.

**Written by the lead. Built by Opus. Verified a second time by the lead, who also packages and rehearses the install.**

## What the review found, and what the lead confirmed

The review ran the archive on Linux with Node 22.22.3 (391 tests; the crash sweep; 300 random sequences) and reported five faults in operation and five in the documents. The lead read each place in the code and measured the second one. All ten stand. Three of the document faults are the lead's own: the notification guide was left saying "the name generated for you" above a placeholder when the owner's topic was removed in 0.11.1, and two instructions went stale in 0.11.0 without being noticed.

## Faults in operation

### F1 — the upgrade check can call a manager idle after work has started (first in priority)

`docs/install/preinstall-check.mjs` reads the tasks and attempts, then waits for the holder of the record to let go, then decides from the rows it read before the wait. An attempt that began while it waited is not seen. The install script uses this check as its last step before it replaces the package.

**Fix, in two parts.**

1. **Read after the wait.** The holder and the rows are read together, in one read transaction, after the wait has ended. A manager that goes from "record held" to "attempt running" during the wait is refused on the first run.
2. **Hold the record while the package is replaced.** Re-reading narrows the gap and does not close it: work can still start between the last check and the patch. The engine already has one mechanism that stops work from starting: the single-holder row in the table `lease`, which every command that starts or settles work takes, and which counts only while its process is alive. `preinstall-check.mjs` gets a mode `--hold`: for each manager, in one write transaction, it confirms that no live process holds the record, that no attempt or check is unsettled and that no relay runs, and writes its own process as the holder. If any manager fails, it lets go of those it took, says which and why, and exits non-zero. Otherwise it prints one line saying the records are held and stays alive until it is told to stop, then removes its own rows (by token) and exits. The install script starts it after the relays are stopped, waits for that line, backs up, patches and compares, then stops it, and only then refreshes the managers. Any stop of the script after the hold began also ends the holder. If the holder is killed outright, its row names a dead process, which the engine already treats as no holder: no manager is left locked.

**What does not change:** `src/`. The engine's own reading of the row (a live process means busy; a command waits fifteen seconds and then says `instance busy`) is the behaviour the hold relies on. A manager folder whose record has no `lease` table is refused with a sentence that says so; the check creates nothing.

**Acceptance:**
- red first on 0.11.2: a test that holds a manager's record with a live process, starts the check, and while it waits records a running attempt and releases the record in one transaction: 0.11.2 exits 0, the fix exits 1 and counts the attempt;
- while `--hold` is alive, a real `./director` command that starts work in that manager folder ends with `instance busy` and records no attempt; after the holder is stopped, the same command is no longer refused for that reason;
- `--hold` refuses, and holds nothing, when one of two managers has a running attempt, a live holder, or a live relay;
- a holder killed with SIGKILL leaves a row that the engine ignores (a command is not refused);
- the install script is read by a test for the order: relays stopped, hold, backup, patch, compare, release, refresh; and for the release on every stop after the hold.

### F2 — the reviewer's section loses check results when a task has many checks

`checkResultsReport` (`src/director.ts`) cuts the first line (the list of checks) to a third of the limit and then cuts the whole section to the limit, silently. Measured by the lead on 0.11.2 with outputs of about 600 characters: up to 25 checks every check has its section; with 40, 15 sections are gone; with 75, 54. The record in SQLite is complete; only what the reviewer is sent is short.

**Fix:** every check is always named with its exit status, timeout and time, however many there are. Output is given first to checks that failed, timed out or could not be started, then to the others in order. A check whose output is not shown is named in an explicit line that says its output was left out for room, that the director's record holds it, and that the reviewer can run the check's argv from the task contract to see it. Nothing is cut without a line that says so. The section stays bounded: the limit for output stays 6000 characters, and the list of names is added to it rather than taken from it.

**Acceptance:** red first on 0.11.2 with 75 checks (a section missing with no line saying so); a property test over 1 to 200 checks with ids of varying length and mixed results: every id appears with its exit status, and every id either has its output or is named in the left-out line; a failing check among 75 passing ones has its output; the existing tests for one and four checks pass unchanged.

### F3 — a failed update of the pull request's description is recorded as done

In the delivery step (`src/director.ts`, the line that calls `editPr`), `pr.bodyFor` is set to the head whether or not the edit succeeded, so `deliver` does not try again for that head.

**Fix:** `bodyFor` moves only when the edit succeeded. A failed edit still does not block delivery of the code. `deliver --status` and the report say that the description is behind and for which commit. `deliver` tries again at once on the same pull request; a later delivery step tries again no sooner than ten minutes after the last try (decided by the lead in the second verification: a relay runs a delivery step every few seconds, and a service that keeps refusing must not be asked every time). One failure event per head, not one per attempt.

**Acceptance:** red first on 0.11.2 with the lab's GitHub stand-in refusing one edit: after the service is back, `deliver` updates the description of the same pull request, and still exactly one pull request exists; the status line is present while it is behind and gone afterwards; the crash sweep (`npm run test:crash`) passes with the edit failing and with a stop before and after it.

### F4 — a warning on stderr fails a test, and so stops an upgrade

`tests/v0.11.0.test.ts` (the test of what the review carries) requires the line with the totals to be the last text of the section. With `NODE_USE_ENV_PROXY=1` Node writes a warning to stderr, the section correctly carries it after stdout, and the test fails. The product is right (`checkOutput` keeps the end of both streams); the test is wrong.

**Fix:** the test reads the end of the stdout part by itself, and a second case gives a check that writes a warning to stderr and asserts that both the totals and the warning are in the section. Run the whole suite once with `NODE_USE_ENV_PROXY=1` (and, if this Node prints no warning for it, with a `NODE_OPTIONS` that makes every child print one) and report what else fails.

### F5 — `refresh` discards a manager's own changes to a skill

`refresh` (`src/cli.ts`) copies the four skills over the manager's copies. Prompt templates and instructions that the manager changed are kept beside the new file as `.before-refresh`; skills are not.

**Fix:** the same rule for skills: a `SKILL.md` that differs from the new one is kept as `SKILL.md.before-refresh` before it is replaced. The guide says so where it describes `refresh`.

**Acceptance:** red first on 0.11.2; an unchanged skill gets no extra file; a changed one is kept byte for byte.

## Faults in the documents

- **D1, the guide's Requirements:** `npm ci` before the first `npm test`.
- **D2, `prompts/start.txt`:** the program's path, with `bin/director`, inside one pair of double quotes, so that a package folder with a space in its name works. The same in the guide wherever it shows that command.
- **D3, the guide's example of the cycle:** `--direction "..."` is refused since 0.11.0. The example uses `--direction-file` with a file filled from the template in `prompts/`, and the lines must be accepted by the engine as written when the file is filled (a test runs the guide's example against the form check).
- **D4, `docs/notify-channels.md`:** it says how to make a random topic name (one command with Node, no new tool), and that the name goes in two places, the phone and the command. The sentence "the name generated for you" goes. **The placeholder stays unquoted on purpose:** quoted, a reader who forgets to replace it would send his alerts to a topic named by the placeholder, which anyone can read; unquoted, the command fails instead. The guide says so in one sentence. This differs from the review's suggestion, and the reason is recorded.
- **D5, `AGENTS.md`:** the instruction to keep the contract JSON on line 3 of every dispatch is replaced by what the engine does since 0.11.0 (the marker on the first line, the contract inside the `<task>` part), and a test reads the instruction against a rendered prompt so it cannot go stale again.

## Not in this version

- The recorded news-radar sample (43 records, 28 of them attempts with their prompts and identifiers). Whether to replace it with an invented sample before the repository is made public is the owner's decision.
- Anything in the engine beyond F2, F3 and F5.

## Method

1. Each fix has an acceptance test that fails on an untouched 0.11.2 and passes after; the red logs are kept.
2. Mutants on a separate copy: at least one per fix that takes the fix back out, and one per new guard.
3. `npm test`, `npm run typecheck`, `npm run test:property`, `npm run test:crash`, with full output saved.
4. The lead verifies a second time, runs his own mutants, re-runs the crash sweep, builds the patches, and rehearses the install from 0.10.2 and from 0.11.2 with managers that are idle, and once with a manager that starts work during the tests.
