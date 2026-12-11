# Mutants for 0.11.2

Each mutant was run on its own copy of the finished tree (outside the package), with only `tests/publish-clean.test.ts` run against it. The planted values are invented: a made-up user name, a made-up volume name, a made-up 12-character topic, and a made-up address. They are described here, not written, so that this file passes the test it describes. Log: `/home/claude/scratch/logs/v0112/14-mutants.log`.

| Mutant | What was changed | Caught | By which assertion |
|---|---|---|---|
| M0 | nothing (control) | all 4 tests pass | — |
| M1 | a home folder under Users with an invented user name, added to a document (`docs/DESIGN.md`) | yes | whole package: `docs/DESIGN.md` (home folder) |
| M2 | the neutral home folder in a recorded T3 fixture (`t3-0.1.13/01-worker-running.json`) changed to an invented user name | yes | whole package: the fixture, line 1 (home folder) |
| M3 | a home folder with an invented user name in a comment of the install script | yes | whole package: `install-0.11.2.sh` line 3 (home folder); and the install test (a machine path in the script) |
| M4 | the neutral volume in the guide's Requirements changed to an invented volume | yes | whole package: `README.md` (volume) |
| M5 | the placeholder topic in `docs/notify-channels.md` changed to an invented topic | yes | whole package: `docs/notify-channels.md` line 18 (notification topic) |
| M6 | an invented address at a real-looking domain, added to `docs/REPORT.md` | yes | whole package: `docs/REPORT.md` (email address) |
| M7 | `LICENSE` removed | yes | licence test: `LICENSE is missing` |
| M8 | `"license"` in `package.json` changed to a different licence | yes | licence test: `package.json "license" matches LICENSE` |
| M9 | a Linux home folder with an invented user name, added to an evidence log | yes | whole package: `docs/evidence/tests-hardening-red.log` (home folder) |
| M10 | an encoded home folder (dashes for slashes) with an invented user name, added to a fixture | yes | whole package: `t3-0.1.13/03-completed.json` line 1 (home folder, encoded) |
| M11 | the install script given back a default manager folder (`PD_M1`) | yes | install test: no `PD_PKG`, `PD_M1`, `PD_M2` |
| M12 | the install script's check for a missing package folder removed | yes | install test: exit 2 and the usage line with no arguments |
| M13 | a GitHub no-reply address whose name is not the neutral user, added to `docs/REPORT.md` | yes | whole package: `docs/REPORT.md` (email address) |
| M14 | the volume rule removed from the scanner (the test weakened, not the package) | yes | scanner test: `not found: rule for sample 3` |

14 of 14 caught; the control passes. M14 shows why the scanner has its own test: with a rule removed, the whole-package test still passes, and only test 1 fails.
