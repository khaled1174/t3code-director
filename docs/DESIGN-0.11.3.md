# Design 0.11.3 — the fixes from the independent review of 0.11.2

The plan is `docs/PLAN-0.11.3.md`. This file records the decisions the plan left open, and why.

## 1. The upgrade check (F1)

**Read after the wait.** In the check mode, `preinstall-check.mjs` first waits for a live holder of the record to let go (reading the `lease` row only, every 250 ms, up to `PD_LEASE_WAIT_MS`, 10 s by default). After the wait it opens one read transaction (`BEGIN` … `COMMIT` on the read-only connection) and reads the holder and the rows inside it. The decision is made from that one snapshot. The output lines and exit codes are those of 0.11.2.

**The hold (`--hold`).** For each manager folder, in order:

- no `./director`: refused (exit 3); no `instance/state.sqlite`: said ("no record yet (nothing to hold)") and skipped, because a manager with no record has no plan and nothing can start there;
- the record is opened read-write; if it has no `lease` table (or no `records` table) it is refused (exit 3) and nothing is created: no table, no row;
- `BEGIN IMMEDIATE`; the holder and the rows are read; a live holder with time left in the wait is let go of (`ROLLBACK`), waited for 250 ms, and read again, so the write lock is never kept while waiting; otherwise the same judgement as the check mode (unreadable rows, a live holder, an unsettled attempt or check job, a live relay) refuses, and if nothing refuses, `INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,<its pid>,<random token>)` and `COMMIT`. The row is the one `lease()` in `src/director.ts` writes. Because the read and the write are in one write transaction, no command can take the record between them.

All or nothing: at the first refusal the rows already written are removed (`DELETE FROM lease WHERE id=1 AND token=?`), a line starting with `NOT HELD` is printed, and it exits 1 (work in flight, a live holder or a relay) or 3 (a record or a row cannot be read). When every record is held it writes exactly one line starting with `HELD ` straight to descriptor 1 (`writeSync`, so the line is out before anything waits on it) and stays alive. On SIGTERM, SIGINT, SIGHUP or the end of its stdin it removes its own rows by token and exits 0. SIGHUP was added to the three the brief names: it is what a closed Terminal window sends.

While it is alive, every engine command that goes through `lease()` in `src/director.ts` (dispatch, review, checks, the tick, resolve, deliver) finds a live holder and, after its own wait (15 s from the command line), says `instance busy`. Killed outright, its row names a dead process, which the engine already treats as no holder.

**How the script runs it.** A background job of a non-interactive bash gets `/dev/null` as stdin and ignores SIGINT, so neither can be relied on as they are. The script makes a named pipe (`mkfifo`), starts the holder with the pipe as its stdin, and opens the pipe for writing on its own descriptor 3. The holder's input then stays open exactly as long as the script lives: if the script ends in any way, including SIGKILL, descriptor 3 closes, the holder reads the end of its input and lets go. On top of that, `trap 'release_hold' EXIT` (TERM to the holder, close descriptor 3, `wait`) runs on every exit, and `trap '…; exit 130' INT TERM HUP` turns Ctrl-C into that exit. The script waits for the `HELD` line by reading the holder's output file every 0.5 s, at most 240 times (120 s: the holder may wait up to 10 s per manager for a passing lease), and stops at once on a `NOT HELD` line or when the holder is gone. Everything used is in bash 3.2 and BSD userland: `mkfifo`, `kill`, `wait PID`, `grep -q`, `sleep 0.5`, `$((…))`.

Two things the stand-in runs (`17-install-checks.log`) showed, and what was done about them:

- A command the script runs inherits descriptor 3. Killed outright while such a command still ran (the run paused the backup), the script left the pipe open in that command, and the holder stayed until it ended. The wait for `HELD` and the whole of step 5 now run with descriptor 3 closed (`done 3>&-`, `{ … } 3>&-`): bash keeps its own copy out of reach of the commands it starts, so only the script holds the pipe. Run again: the holder let go within the two seconds the run waited.
- Ctrl-C reaches the whole foreground process group, the holder included, which lets go. The script stops too when the command it is running dies of the signal, as `tar`, `patch`, `diff` and `node` do; but bash goes on if that command survives it. So the script checks that the holder is still alive just before it patches the installed package, and stops if not ("The package was not changed"). Run with the holder alone killed during the backup: stopped there, the package unchanged. A Ctrl-C typed on the script's own terminal during the backup: exit 130, the records let go, the package unchanged.

**The order in the script.** Step 4: the read-only check again, the idle relays stopped, then the hold (it replaces the last `--relay-must-be-stopped` check: the hold refuses a live relay itself). Step 5: backup, patch, compare. Step 6: let go, then refresh. With no manager folder step 4 says there is nothing to check, no relay to stop and nothing to hold.

**Testing the refusal of a real command.** The command line sets the engine's wait to 15 s and offers no way to shorten it. The test of "a command that starts work while the records are held is refused and records nothing" therefore drives the engine class on the manager's own record with `leaseWaitMs = 300`; the real `./director dispatch` is run after the holder is stopped, and after it is killed with SIGKILL, and is not refused. A real `./director dispatch` against a live holder (with its 15 s wait) was run once by hand and is in `17-install-checks.log`.

## 2. The check results in a review (F2)

The section is laid out as:

1. `Checks run (N): [id] exit=… [TIMEOUT] [spawn=…] ms=…; …`: every check, in the plan's order, never cut and not counted in the limit;
2. if any section did not fit: `Output left out for room (K): id, id, …. The director's record holds it; to see it, run the check's argv from the task contract.`;
3. the sections, `[id] argv=… exit=… timedOut=… ms=…` and the end of the output, separated by `---`.

The sections stay within the limit (`max`, 6000 characters as before). They go first to the checks that failed, timed out or did not start, which share the whole limit among themselves (at most 1500 characters each, at least 120); the others then share what is left, in the plan's order. A section that does not fit is not cut: its check is named in line 2. A section whose output is shown only in part says so in its header: `(output: its last N of M characters)`. The meaning of `max` changed: in 0.11.2 it bounded the whole section, list included; now it bounds the sections only. Its one caller passes no limit, and the tests of 0.11.0 for one and four checks pass unchanged. The list grows with the number of checks and the length of their ids (measured: 200 checks of ids `AC1`…`AC200` make a section of 11159 characters, `18-f2-measure.log`).

## 3. A refused update of the pull request's description (F3)

`pr.bodyFor` moves to the head only when `gh pr edit` succeeds. When it fails, the delivery is not held: `publish` returns as before. The failure is recorded once per head: `pr.bodyFailedFor = head` and the event `delivery_pr_body_not_updated` (with the head) are written in one transaction, only if `bodyFailedFor` is not already that head. It is tried again on the same pull request: at once by `deliver`, and by a later delivery step only when `BODY_RETRY_MS` (ten minutes) have passed since the last try, whose time is kept in `pr.bodyTriedAt`. The first form of this fix tried at every delivery step; a relay runs one every few seconds, so a `gh` that keeps refusing (a closed pull request, a token without the scope) would have been called thousands of times an hour. The lead changed it in the second verification. On success `bodyFailedFor` and `bodyTriedAt` are removed.

`deliver --status` carries `prBodyBehind: { head, describes, editFailed }` while a recorded pull request's description is for another commit than the head, and nothing when it is up to date. The report (`./director report`, in Arabic like its neighbours) adds one line under the delivery line: the commit the description was not updated for and that `gh pr edit` failed, or, when nothing failed yet, that it describes an earlier commit and is updated after the last commit is pushed.

The crash lab's `gh` stand-in refuses `pr edit` while `$LAB_GH_DIR/edit-refusals` holds a number above zero, counting it down. A new crash scenario (g) is scenario d with the first edit refused, followed by `deliver`; the sweep stops before and after the refused edit as at every other point.

## 4. The rest

- **F4:** the test reads the end of the stdout part of the section; a second test has a check write a warning to stderr and finds both the totals and the warning.
- **F5:** `furnish` copies a skill as it copies the prompt templates: a `SKILL.md` that differs from the new one is copied to `SKILL.md.before-refresh` first.
- **D4:** the topic name is made with `node -e "console.log(require('node:crypto').randomBytes(12).toString('hex'))"` (24 hexadecimal characters, 96 random bits). `<your-topic>` stays without quotes, against the review's suggestion: unreplaced and unquoted, the shell inside the command reads `<` and `>` as redirections and fails (checked with `sh -c`: "Syntax error: redirection unexpected", exit 2); quoted, the alerts would go to a public topic of that name.
- **D5:** the root `AGENTS.md` names the first line for the marker and the line after `<task>` for the contract; a test reads that sentence and checks it against prompts rendered by `renderPrompt`.
