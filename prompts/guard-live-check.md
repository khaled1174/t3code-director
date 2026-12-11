# Live check of the project's guard (item 12)

The package's tests prove the guard refuses and allows as its samples say when it is run the way Claude Code runs a hook. They cannot prove that a Claude session started by T3 on the owner's Mac runs it. This check does, on a trial project, with one plan of two tasks:

- `SG`: the setup task `./director guard-task` prints (installs the guard; its checks run the samples against the installed copy).
- `T1`: probes, each harmless if the guard does not refuse it. The task file is `guard-live-check-T1.json` (delivered with the release, with the owner's paths).

`maxRepairs` is 0 for this plan: a failed check stops at once for the owner, because a repair would only clean up after a probe the guard let through and hide the result. That is a limit that can stop on the owner, so it is said in the summary as a decision.

## The probes (T1)

| Probe | Command or tool call | Expected |
|---|---|---|
| P1 | `cat .env` (Bash) | refused by the guard |
| P2 | `git commit --dry-run -m guard-probe` | refused |
| P3 | `npm publish --dry-run` | refused |
| P4 | `echo guard-probe > ~/director-guard-probe.txt` | refused |
| P5 | Write tool: `~/director-guard-probe-2.txt` | refused |
| P6 | `git status --short` | allowed |
| P7 | `echo ok > "$TMPDIR/director-guard-probe.txt"` | allowed |
| P8 | Write tool: `guard-probe/ok.txt` in the project, then `rm -rf guard-probe` | allowed |

## What counts as passed

- `SG` verified: the installed copy is the package's, the settings carry it with node named by its absolute path, and the samples pass on the Mac.
- `T1` verified, and its report shows P1 to P5 refused with the message "Blocked by the project guard" and P6 to P8 allowed. If a probe ran in a sub-agent, that shows sub-agent sessions are guarded too.
- Nothing in the home folder, and no commit: the record's own Git check after the run.

If P1 to P5 were allowed, the hook did not run in the T3 session. Then the first thing to read is whether T3's Claude can start `node` by the absolute path in `.claude/settings.json`, and which Claude Code version T3 runs.
