# Plan for v0.13.4 — the same program, formatted so that a person or a model can read it

Written by the lead on 11 December 2026, on the repository's commit `69d5981` (0.13.3 plus the new front page). The owner, after the lead's account of why `src/director.ts` is hard to read (270,309 characters, 70 lines over 300 characters) and the proposal to reformat it mechanically and prove nothing else changed: «نعم وكل أوبس وبعدها تحقق منه» [yes, assign it to Opus, then verify it].

**One rule decides this version: not one behaviour changes, and that is proved, not assumed.** Splitting `src/director.ts` into files by area is not in this version: it waits for the owner's trial on real projects.

## What is done

1. **A formatter, pinned.** Prettier, an exact version, as a development dependency (`package.json` and `package-lock.json`), with a config file at the root: `printWidth` 120, single quotes, semicolons, trailing commas where the code base has them or none (choose the setting that changes least, and say why), `arrowParens` as the code base mostly writes them. Scripts `format` and `format:check`. **No test may need Prettier:** an installed package on the owner's machine has the `node_modules` of its first install, and the install script runs `npm test` on a patched copy with those (`docs/install/install-0.13.3.sh`, lines 106 and 121), so a test that needs Prettier would stop his next install.
2. **What is formatted:** every `.ts` file under `src/`, `tests/` and `examples/`. Not `bin/`, not the install script, not `templates/`, `skills/`, `prompts/`, `docs/`, JSON fixtures or Markdown.
3. **Comments longer than the width stay as they are** (Prettier does not rewrap them; do not rewrap them by hand). Long string and template literals stay whole: no literal is split or joined, because the sentence test and `sentences.md` read them.

## The proof (binding, kept in `docs/evidence/v0.13.4/`)

1. **The program is the same.** A script, `docs/evidence/v0.13.4/same-program.ts`, that for every formatted file parses the file before (from `/home/claude/work/pkg-repo069/project-director`, untouched) and after with the TypeScript compiler API, prints both with `ts.createPrinter({ removeComments: true })`, and compares the two printed texts: they must be identical, file by file. Its output, with one line per file and the count, is kept beside it.
2. **The comments are the same.** The same script collects every comment of each file in order (with the scanner, not a regular expression) and compares the two sequences after collapsing whitespace inside each comment: identical, file by file.
3. **The script can fail.** Run it once on a copy where one token is changed (for example `<` to `<=` in one place of `src/director.ts`) and once where one comment word is changed: it must report each, naming the file. Keep both outputs.
4. **The suite, after the last change:** type check; `npm test`; `npm run test:property` once; `npm run test:crash`. Full output under `/home/claude/scratch/logs/v0134/`.

## Tests that read the source as text

Some tests read `src/*.ts` as text and look for a pattern or a line (for example `tests/v0.12.4.test.ts` around line 312, `tests/review-0.6.0.test.ts:271`, `tests/review-0.6.3.test.ts:158`, `tests/review-0.8.0.test.ts:51`, `tests/news-radar.test.ts:218`, and the sentence test). After formatting, a pattern written for one long line may no longer match. Such a test is changed **only so that it finds the same thing in the formatted text**, never so that it asserts less: the design note lists each one with what it asserted before and after, and for each the lead must be able to see that a mutant it caught before it still catches (run that mutant, or explain why none exists). A test that would need to assert less is reported, not changed.

## Release

Version 0.13.4 wherever the version lives (the README badge too); `docs/install/install-0.13.4.sh` replaces `install-0.13.3.sh` (and `preinstall-check.mjs` follows) with nothing but the version changed; `CHANGELOG.md` gets an entry at the top of the newest versions: formatting only, the proof, and that a machine on 0.13.3 need not install it (the program is the same). `docs/DESIGN-0.13.4.md` short: the config and why each setting, the test changes, and that line numbers cited in earlier design notes refer to 0.13.3. `AGENTS.md` at the package root: one line, run `npm run format` before a change is handed over.

## Not in this version

No change to any behaviour, message, state, command or option; no file split; no rename; no change to the skills, the guides or the templates.

## Method

As for 0.13.3, with the proof above in place of mutants for the formatting itself. No test reaches a real host; nothing is installed outside the build tree; no Git command against any remote; no sub-agents. Keep `/home/claude/scratch/v0134-work/PROGRESS.md` current so the work survives a restart.
