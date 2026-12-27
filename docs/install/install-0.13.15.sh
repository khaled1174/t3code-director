#!/bin/bash
# Installs Project Director 0.13.15 on this machine. Run it in Terminal from the folder that holds it and the patch:
#   bash install-0.13.15.sh PACKAGE_FOLDER [MANAGER_FOLDER ...]
# PACKAGE_FOLDER is the installed package; each MANAGER_FOLDER is a manager that uses it (any number, including none).
# Order: check the managers (read only) -> copy the package aside, patch the copy and run npm test THERE -> only if the tests pass:
# check the managers again, stop idle relays, mark the package as being upgraded (.upgrading), hold the managers' records, back up, patch
# the real package, confirm it equals what was tested, remove the mark, let go of the records -> refresh the managers. While the records are held, every ./director command that starts or settles
# work says `instance busy`: no work can start while the package is replaced. The hold ends on every way out of this script after it
# began (a stop, an error, Ctrl-C); if this script is killed outright, the holder sees its input close and lets go too.
# v0.12.2: while the mark is there and this script runs, every ./director command of 0.12.2 or later refuses to start (exit 3), in every
# manager, with a record or not; the mark is removed on every way out, and one left by a script that no longer runs is ignored.
# v0.12.3: a command of 0.12.3 or later that started before the mark (waiting for T3, a fetch or a busy record) is refused too, before
# its first write or when it would take the record (exit 3); one that already holds a record finishes, and then the hold refuses to start.
# v0.12.4: from 0.12.4 on, every write of such a command is checked once it holds the record's write lock, and the relay checks before each notice.
# v0.12.5: a new record (adopt, init) is created exclusively: an adopt refused during the install removes only the file it created itself.
# v0.13.0: the refresh of each named manager places its new AGENTS.md (and CLAUDE.md), the guides in guides/ and the merged run skill.
# v0.13.1: once the copy's tests pass, and before the installed package is touched, the new version's `refresh --check` runs from the copy
# for every manager named: a path in the way in any of them stops the install there. After the package is updated every named manager is
# refreshed, even when one fails, then checked with `refresh --check`; DONE is said only when all are whole. The relays and watches the
# install stops are named per manager, with what brings each back; the install starts nothing itself.
# v0.13.2: every decision is read from an exit code and from `refresh --check --json` on standard output; standard error (a warning of Node,
# for one) is shown to the owner and never parsed. Each manager is refreshed by the package's own `src/cli.ts`, run by path, not through
# the manager's ./director (which refresh restores, its mode included). What the install stopped is named with what was tried: the
# manager's next ./director collect starts its relay again (report and brief do not), and a watch is started again as it ran; when it stops
# one, it says at once how to start it again if this install does not finish.
# v0.13.3: a relay or a watch is stopped through the installed package's own `src/cli.ts watch --stop`, run by path (as the refresh is),
# never through the manager folder's ./director (which may have lost its execute bit); then the process is read, and "stopped" is said only
# once it is gone. One still running after ten seconds is named with its pid and what was tried, and the install stops before the package
# is touched.
# v0.13.15: at the end, on macOS, each named manager's `watch --check` asks launchd to run a short job, as it will run the relay, while the owner
# is at the screen to answer macOS. What it finds is said; it does not change what was installed.
# The managers share one package folder, so that folder is not touched until the new code has passed its tests on this machine.
# It stops at the first step that fails and says so. PD_HERE overrides the folder that holds the patch (default: this script's folder).
set -euo pipefail
TARGET="0.13.15"
usage() { printf '%s\n' "usage: bash install-0.13.15.sh PACKAGE_FOLDER [MANAGER_FOLDER ...]" "  PACKAGE_FOLDER  the installed Project Director package" "  MANAGER_FOLDER  a manager folder that uses it (none, one or more)"; }
if [ "$#" -lt 1 ] || [ -z "$1" ]; then usage; exit 2; fi
PKG="$1"; shift
# From here "$@" holds the manager folders; it is only expanded when there is at least one (bash 3.2 with set -u).
HERE="${PD_HERE:-$(cd "$(dirname "$0")" && pwd)}"
STAMP="$(date +%Y%m%d-%H%M%S)"
LOG="$HERE/npm-test-$STAMP.log"
STAGE="$HERE/stage-$STAMP"

say() { printf '%s\n' "$*"; }
stop() { say ""; say "STOPPED: $*"; say "Nothing after this point was done."; said_stopped; exit 1; }
# v0.13.1 (F): what this script stopped, one line per manager: "FOLDER|relay|PID|" or "FOLDER|watch|PID|OPTIONS". It starts none of them again.
# v0.13.2 (C.5): only what was tried is said. The relay: the manager's next ./director collect starts it (tests/v0.13.2.test.ts runs it and
# sees it start); report and brief do not start it. A watch: started again by whoever ran it, with the options it ran with.
STOPPED_LINES=""
watch_again() { printf '%s' "(cd '$1' && ./director watch$2)"; }
said_stopped() {
  [ -n "$STOPPED_LINES" ] || return 0
  say ""; say "What this install stopped, and what brings it back (the install starts nothing itself):"
  printf '%s' "$STOPPED_LINES" | while IFS='|' read -r SM SK SP SO; do
    [ -n "$SM" ] || continue
    if [ "$SK" = "watch" ]; then say "  $SM: a watch (pid $SP), stopped: whoever ran it starts it again, as it ran: $(watch_again "$SM" "$SO")"
    else say "  $SM: its relay (pid $SP), stopped: the manager's next ./director collect starts the relay again; report and brief do not start it."; fi
  done
}
version() { node -p "require(process.argv[1]).version" "$1/package.json"; }
# v0.13.3 (C.2): stop_watch MANAGER PID: asks the installed package's own cli, by path, to stop the manager's relay or watch, then reads
# whether the process is gone (up to ten seconds). Exit 0 only when it is gone.
# running PID: the process is there and has not ended (a process that ended and that its parent has not yet collected shows Z in ps: gone).
running() { kill -0 "$1" 2>/dev/null || return 1; case "$(ps -o stat= -p "$1" 2>/dev/null)" in Z*) return 1;; esac; return 0; }
stop_watch() {
  local N=0
  node --experimental-strip-types --no-warnings "$PKG/src/cli.ts" watch --stop --state "$1/instance/state.sqlite" || true
  while running "$2"; do N=$((N + 1)); [ "$N" -le 20 ] || return 1; sleep 0.5; done
  return 0
}
# The holder of the managers' records (preinstall-check.mjs --hold), once started: its pid, its output, and the pipe that is its input.
HOLDPID=""; HOLDOUT=""; HOLDFIFO=""; HOLDRC=0
# Ends the holder: it removes its own rows and exits. Safe to call more than once, and called on every exit (the trap below).
release_hold() {
  [ -n "$HOLDPID" ] || return 0
  kill -TERM "$HOLDPID" 2>/dev/null || true
  exec 3>&- || true
  HOLDRC=0; wait "$HOLDPID" 2>/dev/null || HOLDRC=$?
  HOLDPID=""; rm -f "$HOLDFIFO"
  say "the managers' records are no longer held (holder exit $HOLDRC)"
}
# v0.12.2: the mark that the package is being replaced, at its root: this script's pid, the time and the target. Written right before the
# hold; removed after the compare, before the records are let go and the managers refreshed, and on every exit (the trap below).
UPMARK=""
mark_upgrading() {
  UPMARK="$PKG/.upgrading"
  printf '{ "pid": %s, "at": "%s", "target": "%s" }\n' "$$" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$TARGET" > "$UPMARK"
}
unmark_upgrading() {
  [ -n "$UPMARK" ] || return 0
  rm -f "$UPMARK"; UPMARK=""
}
trap 'unmark_upgrading; release_hold' EXIT
trap 'say ""; say "STOPPED: interrupted."; exit 130' INT TERM HUP

say "== 1. What is installed"
[ -f "$PKG/package.json" ] || stop "there is no package at $PKG"
PKG="$(cd "$PKG" && pwd)"
command -v node >/dev/null || stop "node is not on the PATH of this Terminal"
case "$(node -v)" in v22.*) ;; *) stop "this package needs Node 22; this Terminal has $(node -v)";; esac
[ "$(node -p "require(process.argv[1]).name" "$PKG/package.json")" = "project-director" ] || stop "$PKG holds a package, but not Project Director"
CUR="$(version "$PKG")"
say "installed: $CUR   target: $TARGET   node: $(node -v)   managers: $#"
if [ "$CUR" = "$TARGET" ]; then stop "the package is already $TARGET. To refresh the managers only, run ./director refresh in each manager folder"; fi
PATCH="$HERE/project-director-v$CUR-to-v$TARGET.patch"
[ -f "$PATCH" ] || stop "the patch this install needs is missing: $(basename "$PATCH") is not in $HERE. The patches are delivered beside the archive, not in it: put that file in $HERE (beside this script), then run this again"
[ -d "$PKG/node_modules" ] || stop "$PKG has no node_modules (the tests need it). In that folder run: npm ci"

say ""; say "== 2. The managers, read only (they share this package)"
if [ "$#" -gt 0 ]; then
  set +e; node --no-warnings "$HERE/preinstall-check.mjs" "$@" > "$HERE/preinstall-$STAMP.txt" 2>&1; RC=$?; set -e
  cat "$HERE/preinstall-$STAMP.txt"
  [ "$RC" = "0" ] || stop "a manager has a run or a check in flight, a command holds its record, or its record (or a row in it) could not be read (see above). Let it finish (or settle it with the manager), then run this again."
else
  say "no manager folder was named: nothing to check"
fi

say ""; say "== 3. Patch a copy and test it. The installed package is not touched in this step."
mkdir "$STAGE"
tar -cf - --exclude node_modules --exclude .upgrading -C "$(dirname "$PKG")" "$(basename "$PKG")" | tar -xf - -C "$STAGE"
S="$STAGE/$(basename "$PKG")"
ln -s "$PKG/node_modules" "$S/node_modules"
(cd "$S" && patch -p1 --dry-run < "$PATCH" > /dev/null) || stop "the patch does not apply cleanly to what is installed. The package was not changed. (The copy is in $STAGE.)"
(cd "$S" && patch -p1 -E < "$PATCH" > /dev/null)
[ "$(version "$S")" = "$TARGET" ] || stop "after patching, the copy says $(version "$S"), not $TARGET. The package was not changed."
say "npm test on the copy (a few minutes). Full output: $LOG"
set +e; (cd "$S" && npm test > "$LOG" 2>&1); RC=$?; set -e
grep -E '^# (tests|pass|fail)' "$LOG" || true
if [ "$RC" != "0" ]; then
  grep -E '^not ok' "$LOG" | head -20 || true
  stop "npm test FAILED on the copy. The installed package is still $CUR and was not touched. No manager was refreshed. Send the log: $LOG"
fi
# v0.13.1 (A4): the new version's refresh, checked from the tested copy for every manager named, before the installed package is touched.
# It writes nothing; a path in the way of what refresh places (a file where it needs a folder, a folder where it writes a file) stops here.
# v0.13.2 (C.2, C.4): a read-only file it must change too. Decided from the exit code and the JSON on standard output (`check` below);
# standard error is shown, never parsed.
# check CLI MANAGER: refresh --check --json by CLI (a package's src/cli.ts) for MANAGER. Sets CHECKED to `whole` (exit 0 and nothing in the
# way or left to write), `changes` (exit 0, something left to write), `conflicts` (exit 1, something in the way), or `unread` (any other
# exit, or an answer that is not the JSON expected). What it names is shown, one line each.
CHECKED=""
check() {
  local JF EF RC OUT
  JF="$HERE/check-$STAMP-$$.json"; EF="$HERE/check-$STAMP-$$.err"
  set +e; node --experimental-strip-types --no-warnings "$1" refresh --check --json --state "$2/instance/state.sqlite" > "$JF" 2> "$EF"; RC=$?; set -e
  if [ -s "$EF" ]; then say "  (printed on standard error, shown and not read:)"; sed 's/^/    /' "$EF"; fi
  OUT="$(node -e 'let j;try{j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))}catch(e){j=null}if(!j||!Array.isArray(j.conflicts)||!Array.isArray(j.changes)){console.log("unread");process.exit(0)}for(const c of j.conflicts)console.log("  in the way: "+c);for(const c of j.changes)console.log("  to write: "+c);console.log(j.conflicts.length?"conflicts":j.changes.length?"changes":"whole")' "$JF")"
  rm -f "$JF" "$EF"
  printf '%s\n' "$OUT" | sed '$d'
  CHECKED="$(printf '%s\n' "$OUT" | tail -n 1)"
  case "$RC:$CHECKED" in 0:whole|0:changes|1:conflicts) ;; *) say "  the check could not be read (exit $RC)"; CHECKED="unread";; esac
}
if [ "$#" -gt 0 ]; then
  say ""; say "the managers as this version would refresh them (read only):"
  BAD=""
  for M in "$@"; do
    say "$M:"; check "$S/src/cli.ts" "$M"
    # Before the package is touched, what is left to write is what the install is for; only what is in the way (or no answer) stops it.
    case "$CHECKED" in whole|changes) ;; *) BAD="$BAD $M";; esac
  done
  [ -z "$BAD" ] || stop "a refresh by $TARGET could not be whole in:$BAD (the paths in the way are named above, each with what to do: a read-only file is made writable or moved, anything else moved to another name). The installed package is still $CUR and was not touched. Then run this again."
fi

say ""; say "== 4. The managers again (minutes have passed), stop relays that are idle, then hold the managers' records"
if [ "$#" -gt 0 ]; then
  set +e; node --no-warnings "$HERE/preinstall-check.mjs" "$@" > "$HERE/preinstall-$STAMP-b.txt" 2>&1; RC=$?; set -e
  cat "$HERE/preinstall-$STAMP-b.txt"
  [ "$RC" = "0" ] || stop "work started in a manager while the tests ran. The installed package is still $CUR. Let it finish, then run this again."
  for M in "$@"; do
    if grep -qxF "RELAY $M" "$HERE/preinstall-$STAMP-b.txt"; then
      # v0.13.1 (F): which it is, by its command line: the relay (watch --relay, started by the manager's commands) or a watch someone ran.
      PID="$(node -e 'try{process.stdout.write(String(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).pid))}catch(e){}' "$M/instance/relay.json")"
      ARGS="$(ps -o args= -p "$PID" 2>/dev/null || true)"; OPTS=""
      KIND="relay"; case "$ARGS" in *" watch --relay"*) KIND="relay";; *" watch"*) KIND="watch"; OPTS="${ARGS#* watch}"; OPTS="${OPTS%% --state *}";; esac
      # v0.13.3 (C.2): through the package's own cli by path, and "stopped" only once the process is gone (0.13.2 ran the folder's ./director,
      # which the system refused when it had lost its execute bit, and said "stopped" all the same).
      if ! stop_watch "$M" "$PID"; then
        say "$M: tried to stop its $KIND (pid $PID) with the installed package's own command (node $PKG/src/cli.ts watch --stop), and after ten seconds pid $PID is still running."
        stop "the $KIND of $M (pid $PID) is still running. The installed package is still $CUR and was not touched. Stop it yourself (kill $PID), then run this again."
      fi
      # v0.13.2 (C.5): said at the moment it is stopped, so that it can be started again if this install does not finish.
      if [ "$KIND" = "watch" ]; then say "$M: a watch (pid $PID) is stopped now. If this install does not finish, start it again yourself, as it ran: $(watch_again "$M" "$OPTS")"
      else say "$M: its relay (pid $PID) is stopped now. If this install does not finish, the manager's next ./director collect starts it again (report and brief do not)."; fi
      STOPPED_LINES="$STOPPED_LINES$M|$KIND|$PID|$OPTS
"
    fi
  done
  sleep 2
  mark_upgrading
  # The holder's input is a pipe this script keeps open on descriptor 3: when the script ends in any way, the pipe closes and the holder
  # lets go. It prints one line starting with HELD once every record is held, or explains and exits when one cannot be.
  HOLDFIFO="$HERE/hold-$STAMP.fifo"; HOLDOUT="$HERE/hold-$STAMP.txt"
  mkfifo "$HOLDFIFO"
  node --no-warnings "$HERE/preinstall-check.mjs" --hold "$@" < "$HOLDFIFO" > "$HOLDOUT" 2>&1 &
  HOLDPID=$!
  exec 3> "$HOLDFIFO"
  # Here and in step 5 the commands run with descriptor 3 closed (bash keeps its own copy out of their reach): only this script holds the
  # holder's pipe, so the hold ends with the script even if one of them is still running.
  N=0
  until grep -q '^HELD ' "$HOLDOUT" 2>/dev/null; do
    if grep -q '^NOT HELD' "$HOLDOUT" 2>/dev/null || ! kill -0 "$HOLDPID" 2>/dev/null; then cat "$HOLDOUT"; release_hold; stop "a manager's record could not be held: a relay is still running, work started in the meantime, or the record could not be read (see above). The installed package is still $CUR."; fi
    N=$((N + 1)); [ "$N" -le 240 ] || { cat "$HOLDOUT"; release_hold; stop "the managers' records were not held within 120 seconds. The installed package is still $CUR."; }
    sleep 0.5
  done 3>&-
  cat "$HOLDOUT"
else
  say "no manager folder was named: nothing to check, no relay to stop and nothing to hold"
  mark_upgrading
fi

say ""; say "== 5. Back up, then patch the installed package"
{
BACKUP="$HERE/package-$CUR-before-$TARGET-$STAMP.tgz"
tar -czf "$BACKUP" --exclude node_modules --exclude .upgrading -C "$(dirname "$PKG")" "$(basename "$PKG")"
say "backup: $BACKUP"
(cd "$PKG" && patch -p1 --dry-run < "$PATCH" > /dev/null) || stop "the patch applied to the copy but not to the installed package (it changed in the meantime?). The package was not changed."
# The hold must still be there when the package changes (a Ctrl-C that a command survived ends the holder, not always this script).
if [ -n "$HOLDPID" ] && ! kill -0 "$HOLDPID" 2>/dev/null; then stop "the hold on the managers' records ended before the package was patched (see $HOLDOUT). The package was not changed."; fi
(cd "$PKG" && patch -p1 -E < "$PATCH" > /dev/null)
if [ "$(version "$PKG")" != "$TARGET" ] || ! diff -r "$PKG/src" "$S/src" > /dev/null || ! diff -r "$PKG/templates" "$S/templates" > /dev/null || ! diff -r "$PKG/bin" "$S/bin" > /dev/null || ! diff -r "$PKG/skills" "$S/skills" > /dev/null; then
  (cd "$PKG" && patch -p1 -R -E < "$PATCH" > /dev/null) || stop "the installed package does not match what was tested, and the patch could not be taken back out. Restore from $BACKUP. No manager was refreshed."
  stop "the installed package did not match what was tested, so the patch was taken back out: it is $(version "$PKG") again. No manager was refreshed."
fi
say "installed package is $TARGET and its src, templates, bin and skills are identical to the copy that passed the tests"
unmark_upgrading
} 3>&-

say ""; say "== 6. Refresh the managers, once their records are let go (instructions, skills, command; notes.md and the record are not touched)"
release_hold
if [ "$#" -gt 0 ]; then
  # v0.13.1 (A4): every named manager is refreshed, even when one fails; then each is checked: nothing left to write, every guide present.
  # v0.13.2 (C.4): by the installed package's own src/cli.ts, run by path (a ./director that lost its execute bit is restored by it), and
  # decided from exit codes and the JSON answer (`check`), never from text that standard error may come before.
  for M in "$@"; do node --experimental-strip-types --no-warnings "$PKG/src/cli.ts" refresh --state "$M/instance/state.sqlite" || say "refresh failed in $M (above)"; done
  NOTWHOLE=""
  for M in "$@"; do
    say "$M:"; check "$PKG/src/cli.ts" "$M"
    if [ "$CHECKED" = "whole" ]; then say "$M: whole"; else say "$M: not whole (above)"; NOTWHOLE="$NOTWHOLE $M"; fi
  done
else
  say "no manager folder was named: nothing to refresh"
fi
rm -rf "$STAGE"
if [ -n "${NOTWHOLE:-}" ]; then
  say ""; say "NOT DONE: Project Director $TARGET is installed and its tests passed on this machine, but these managers are not whole:$NOTWHOLE"
  say "Each one's lines above name what is in the way. Move it to another name, then run ./director refresh in that folder."
  said_stopped
  exit 1
fi

NOLAUNCH=""
if [ "$#" -gt 0 ] && [ "$(uname)" = "Darwin" ]; then
  say ""; say "== 7. Can macOS run each manager's relay, outside the T3 session? (the installed version is already in place)"
  for M in "$@"; do
    [ -f "$M/instance/state.sqlite" ] || { say "$M: no record yet, nothing to check"; continue; }
    say "$M:"; node --experimental-strip-types --no-warnings "$PKG/src/cli.ts" watch --check --state "$M/instance/state.sqlite" || NOLAUNCH="$NOLAUNCH $M"
  done
fi

say ""; say "DONE: Project Director $TARGET is installed, its tests passed on this machine before it was installed, and the $# named manager folder(s) are refreshed."
say "Next: tell each manager session to re-read CONSTRAINTS.md and AGENTS.md (the text is in the chat). A CONSTRAINTS.md the owner already edited is kept; refresh put this version's text beside it as CONSTRAINTS.md.new."
[ -z "$NOLAUNCH" ] || say "macOS cannot run the relay yet for:$NOLAUNCH (what is missing is said above). Those managers work as before and wait inside their turn."
said_stopped
