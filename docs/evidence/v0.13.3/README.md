# Evidence for v0.13.3

The logs are kept outside the package, under `/home/claude/scratch/logs/v0133/`; this file names them and says what each shows.

## Red, on an untouched 0.13.2 (reproduce first)

Two copies of the packaged 0.13.2 (`/home/claude/work/pkg42/project-director`) under `/home/claude/scratch/v0133-work/`, with this
version's tests and fixtures copied in and `node_modules` linked: `red42` (0.13.2 exactly) and `red42m` (0.13.2 with one mechanical change,
the move of the notify pass from `src/cli.ts` to `src/tell.ts`, nothing else: `diff -r` shows `src/director.ts` untouched; the tests that
call the notify pass in-process need it to be importable).

| Log (`red/`) | Copy | What it shows |
|---|---|---|
| `00-red-findings-untouched-0.13.2.log` | red42 | The findings through the real command line: A1 (a stop that returns with the same facts is not told: 1 message, 2 expected), A2 (one decision, two messages when a diagnostic line differs), A3 (two "delivery stopped" after the request was put right and merged), B1 (three states: the review's exact case, gh signed out under either lead, passes: the step reads again; the owner's authorization revoked: a time already past still shown and nothing tried), B2 (the run line denies accept while T1's line offers it), C1 (the check foresees making `prompts/skills/` under a read-only `prompts/`; as user `ubuntu` through `setpriv`), C1 two levels deep (already a conflict on 0.13.2 by the file written under it; red only on the wording without the folder's name), C2 (both install cases), C3 (README), A6 (the fixtures of 0.13.1 and 0.13.2 opened by 0.13.2: 0 messages under the manager's lead, 2 identical under the engine's, a sent notice sent again; a stop over at hand-over sent) |
| `01-red-all-0.13.2-with-tell-move.log` | red42m | The whole `tests/v0.13.3.test.ts` as it stood before `src/` changed: the above, and the notice table (`N01`…`N72`) and the sibling table (`S01`…`S13`). Red: every late switch-on cell; every "ends before hand-over" of a delivery stop; every "arises again" of a delivery stop; every shortage cell under the manager's lead; the four lost sibling rows (S01 twice, S07, S08, S12) |
| `try1.log`, `try-A6.log`, `try-tables.log` | red42 / red42m | the first runs while the tests were written (kept as they were) |

B.1, the review's exact case, did not reproduce: through two real `watch` cycles with the clock of every process moved past the time
shown (a preloaded module), and gh answering as signed out (exit 4, "gh auth login"), the relay's step read again, counted the try (2 of
6) and showed a later time, under either lead. The state that did reproduce (the authorization revoked) is the one this version changes.

## The build

- `dev/`: runs during the build.
- The final runs, after the last change to `src/` and to any test: named in `docs/DESIGN-0.13.3.md` ("Figures").
- `mutation.md`: the mutants. `test-changes.md`: changes to earlier tests. `sentences.md`: the sentences that changed.
