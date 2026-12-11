# Design 0.13.4 — the same program, formatted

The plan is `docs/PLAN-0.13.4.md`. Nothing the program does changes: not a behaviour, a message, a state, a command, an option, a
string's value or a file name, but the version the release changes (the `help` line says v0.13.4). Every `.ts` file under `src/`, `tests/` and `examples/` (but `tests/fixtures/`, below) is formatted by
Prettier, and `docs/evidence/v0.13.4/same-program.ts` proves, file by file, that the program and its comments are the ones of 0.13.3.

**Line numbers.** A line number cited in an earlier design note, plan, evidence file or the CHANGELOG (`src/director.ts:1234`) refers to
0.13.3's text; the code it points to is the same, at another line now.

## The formatter and its settings

Prettier **3.10.2**, the latest release on the day of the build, pinned exactly (`"prettier": "3.10.2"` in `devDependencies`, and in
`package-lock.json`). `npm run format` writes, `npm run format:check` lists a file that is not formatted. Both name the three globs
(`src/**/*.ts`, `tests/**/*.ts`, `examples/**/*.ts`); nothing else is formatted. **No test needs Prettier**: nothing under `tests/`
imports or runs it, and the install script's `npm test` on a patched copy with an older install's `node_modules` runs as before.

The config is `.prettierrc.json` at the root. Each setting was chosen by formatting a copy of 0.13.3 with it and with its alternative and
counting what changed (lines added and removed by `git diff --numstat`, words changed by `git diff --word-diff=porcelain`, and the tokens
the proof below counts), over the 74 formatted files.

| Setting | Value | Why: what it keeps |
|---|---|---|
| `printWidth` | 120 | the plan |
| `tabWidth` / `useTabs` | 2 / false | the tests and `src/delivery.ts` indent by two spaces; with 1, 41,075 lines added and 33,430 words changed instead of 37,151 and 31,002 |
| `semi` | true | the code base ends its statements with semicolons |
| `singleQuote` | true | 24,054 of 24,088 string literals are in single quotes; the 33 in double quotes hold a `'` and stay so. Prettier has no setting that keeps a literal's quotes as written: the 244 single-quoted literals that hold an escaped `\'` are now written in double quotes without the escape, and one double-quoted literal without a `'` in single quotes (same value, each listed in `same-program.txt`) |
| `quoteProps` | `preserve` | a quoted property name stays quoted (`as-needed` takes quotes off, which changes tokens) |
| `trailingComma` | `none` | the code base had a trailing comma in 36 lists, and none in 1,015 lists written over several lines (and none in the 35,739 on one line). `none` removes the 36; `es5` would leave 1,391 and `all` 2,744, each added by the formatter |
| `bracketSpacing` | true | with false, 41,288 words changed instead of 31,002 (the tests write `{ a }`) |
| `objectWrap` | `preserve` | the default; `collapse` changed nothing here, and `preserve` keeps an object the author wrote over several lines |
| `arrowParens` | `avoid` | 875 single-parameter arrows are written `x => …`, 4 `(x) => …`; `avoid` changes the 4, `always` would change the 875 |
| `endOfLine` | `lf` | every file has LF line ends |
| `embeddedLanguageFormatting` | `off` | Prettier may reformat the text of a template literal tagged `html`, `css`, `md`, `graphql`; none is tagged today (no change either way), and `off` keeps it so for every template |

`experimentalTernaries` and `experimentalOperatorPosition` keep their defaults (`start` changed 378 more lines of `src/`). The ignore file
`.prettierignore` holds `tests/fixtures/`.

## What is formatted, and the one departure

The 74 `.ts` files of `src/` (8), `tests/` (63) and `examples/` (3). **Departure:** the five `.ts` files under `tests/fixtures/` are not
formatted (the plan says every `.ts` file under `tests/`). `director-0.5.1/` and `director-0.7.0/` hold the engines of 0.5.1 and 0.7.0
"unedited", with their SHA-256 in `SHA256SUMS` beside them (`review-0.7.0` asserts the 0.7.0 sum), and `v0.13.3/make-records.ts` is the
script that made the records of 0.13.3, kept as it was run (its output is beside it). Formatting them would make the sums and the notes
beside them untrue. The proof still compares them: each is the same file, byte for byte.

## The proof

`node --experimental-strip-types docs/evidence/v0.13.4/same-program.ts --declared FILES` (by default before = the untouched 0.13.3 at
`/home/claude/work/pkg-repo069/project-director`, after = this package). For each `.ts` file under `src/`, `tests/`, `examples/` of either
tree (the two sets of names must be equal: no file added, removed or renamed):

1. **The code.** Both texts are parsed with the TypeScript compiler API and printed with `ts.createPrinter({ removeComments: true })`;
   the two printed texts must be identical.
2. **The comments.** Every comment, in order, is collected with the TypeScript scanner run over the trivia between the parser's tokens
   (the script checks that the tokens tile the file, so a `//` inside a string, a template or a regular expression is never taken for a
   comment); the whitespace inside each comment is collapsed; the two sequences must be identical.

The printer copies four things from the source text rather than from the program, and a formatter changes each of them. Before
printing, the script sets them aside in both trees, the same way, and counts them so that nothing is set aside unseen:

- **Line breaks.** The printer keeps an object, an array or a block on one line or several as the source had it. Every node is given the
  position of a node the compiler made (-1) and `multiLine` is set everywhere, so the printed layout is decided by the tree alone.
- **Trailing commas** (`[a, b,]`, `f(a,)`): no meaning in JavaScript; 42 before (36 in formatted files, 6 in the fixtures), 6 after. A
  hole (`[a, , b]`) is a node of its own and is still compared.
- **The spelling of a literal**: a string literal is printed from its value (in single quotes), a number from its value. Each literal
  whose spelling changed is listed with both spellings in the output, and its value compared: 245, all strings, all quotes (above).
  Template literals keep their raw text and regular expressions their text: both are compared as written.
- **Parentheses that do not change the tree.** Prettier adds some (`x => (a ? b : c)`, `...(await f())`, `return (a = b)`) and takes
  others away. Every pair is taken out and the tree rebuilt with the compiler's own factory (`ts.transform`, `visitEachChild`), which
  puts back exactly the parentheses the structure needs, by the rules the compiler relies on when it prints a tree it made. Two trees that
  differ in structure still print differently (`a * (b + c)` against `a * b + c`, run below); 1,166 pairs before, 1,255 after.

**Result** (`docs/evidence/v0.13.4/same-program.txt`, the final tree): 79 files, 74 reformatted and 5 unchanged (the fixtures); the code
identical and the comments identical (2,855) in every file but 14 changed by hand on purpose (below: 13 tests, and the version in
`src/cli.ts`'s `help` line), which the script is told
of with `--declared` and for which it prints every printed line of code, comment and literal value that is in one tree and not the
other; a declared file that turned out the same, or that differs in more than code, comments and literals (it does not parse), fails.
Nothing else is declared: 7 of the 8 files of `src/`, the 3 of `examples/` and 50 of the 63 test files are the same program with the
same comments; in `src/cli.ts` the one line that differs is `Project Director v0.13.3 (guarded)` to `v0.13.4`.

**The script can fail.** On copies of the final tree, each with one change, it names the file and shows the difference (exit 1):

| Copy | The change | Output |
|---|---|---|
| a token | `spec.maxRuns < worst` to `<=` in `src/director.ts` | `same-program-fails-token.txt` |
| a comment word | "a second one" to "a third one" in a comment of `src/director.ts` | `same-program-fails-comment.txt` |
| beyond the plan: a template's text | "cannot" to "can not" in a template literal | `same-program-fails-literal.txt` |
| beyond the plan: two spaces in a template | `): ${` to `):  ${` | `same-program-fails-template.txt` |
| beyond the plan: parentheses that matter | `tasks * (maxRepairs + 1) * 2` to `tasks * maxRepairs + 1 * 2` | `same-program-fails-parens.txt` |
| beyond the plan: a string's value | `"Glass"` to `"Glas"` in a single-quoted literal of `src/tell.ts` | `same-program-fails-string.txt` |

## The tests changed

**A. Six tests that read source text**, changed only so that they find the same thing in the formatted text. Each was found by the full
suite on the formatted tree before any test was changed (`/home/claude/scratch/logs/v0134/test-1-after-format.log`: 963 tests, 917
passing, 6 failing, 40 skipped; the 6 are these), and every test that reads `src/` or a test file as text was read for a negative
assertion that formatting would make pass by itself (two, in A2 and A5). Each mutant below was run on a copy of 0.13.3 with its own test
(written as 0.13.3 writes code) and on a copy of this tree with the changed test (the mutant formatted by Prettier as `npm run format`
would): **caught in both** (`docs/evidence/v0.13.4/test-mutants.txt`; harness and logs under `/home/claude/scratch/v0134-work/` and
`/home/claude/scratch/logs/v0134/mutants/`).

| | Test | Before | After | Mutant (caught before and after) |
|---|---|---|---|---|
| A1 | `news-radar` "items 27 to 33" (31) | `/const excluded=new Set\(\[([^\]]+)\]\)/` on `src/evidence.ts` | `/const excluded\s*=\s*new Set\(…/`: the same list, now one name per line | T4: the fingerprint skips `vendor`, which `tool-docs.md` does not name |
| A2 | `review-0.6.0` "10: the relay waits for the completion notice by the clock" | `doesNotMatch /\+\+lingering\*interval/`; `match /Date\.now\(\)-lingerSince>=2\*d\.stallMs\+2\*interval\*1000\+5000/` | the same two with `\s*` around each operator | T1: `+ 5000` to `+ 4000`. T2 (the negative): `if (++lingering * interval > 60) break;` added; the old pattern does not see it in formatted code, the new one does |
| A3 | `review-0.6.5` "texts: the manager is told what the gate does…" | `/subagents_unknown:'لم يستطع السجل…/` | `/subagents_unknown:\s*'لم يستطع السجل…/`: the text is now on the line after its key | T3: the Arabic text of `subagents_unknown` reworded |
| A4 | `v0.12.0` M7 (the engine map's names occur in its files) | `texts.some(t => t.includes(name))` | the same with the whitespace taken out of both the files and the name (`exitCode=3` is now `exitCode = 3`; 28 of the map's names were written without spaces) | T5: `tryDue` renamed in `src/director.ts` |
| A5 | `v0.12.4` "A: G.push, G.createPr and G.editPr are called from one function" | counts of `/\['pr', 'create'/`, `/\['pr', 'edit'/`, `/\['push'/` in `src/delivery.ts`; `doesNotMatch /'pr', '(create\|edit)'\|\['push'\|G\.(…)/` on four files | `\[\s*'pr',\s*'create'` and the like: Prettier puts the 15 arguments of `gh pr create` one per line | T6: a second `gh pr create` in `src/delivery.ts` (old count on the formatted mutant: 0; new: 2). T7 (the negative): `src/cli.ts` runs `gh pr edit` itself, an argument list Prettier breaks: the old pattern misses it, the new one does not |
| A6 | `v0.13.0` E2 (a row "removed: the engine refuses it" names a test that exists) | `src.includes("test('" + title with ' escaped + "'")` | the same title in either quote: Prettier writes a title holding a `'` between double quotes | T8: the test that row 98 names renamed ("covers" to "handles") |

The door of A5 is still found as 0.12.4's test finds it (the first line after `private door(` that is only `}`), and the formatted
method has no other such line before its end: no change was needed there.

**B. The version, as every release changes it** (no assertion added or taken away): `0.13.3` to `0.13.4` and `install-0.13.3.sh` to
`install-0.13.4.sh` in `phase3`, `news-radar`, `v0.10.0` (`help` says v0.13.4), `publish-clean`, `review-0.7.0`, `v0.11.0`, `v0.11.3`,
and `install-0.13.3.sh` added to `v0.11.3` F1's list of scripts replaced, not kept beside the new one. And `v0.13.3` D (every sentence
of `docs/evidence/v0.13.3/sentences.md` is in the file its row names): row 6 names `docs/install/install-0.13.3.sh`; the test now reads
the install script under its present name (found as the tests of 0.13.1 and 0.13.2 find it), and the evidence of 0.13.3 is left as it
was. Mutant T9: the sentence row 6 lists as present taken out of the install script, caught before and after (`test-mutants.txt`).

These 13 tests and `src/cli.ts` (whose `help` line names the version) are the 14 `--declared` files; `same-program.txt` shows every line
that changed in them.

## Release

Version 0.13.4 in `package.json`, `package-lock.json`, the README's badge and `help`'s first line (`src/cli.ts`); `docs/GUIDE.md`'s "look once" line (`Project Director
v0.13.4`); `docs/install/install-0.13.4.sh` is `install-0.13.3.sh` renamed with four lines changed, all the version (the header, the
usage line, `TARGET`); `preinstall-check.mjs` names no version and is unchanged; `docs/expertise/engine.json` names the new script (three
entries); the root `AGENTS.md` asks for `npm run format` before a change is handed over. A machine on 0.13.3 need not install 0.13.4.

## Sizes

`src/`, before → after, in bytes, characters (code points), lines, and lines longer than 120 and than 300 characters:

| File | Bytes | Characters | Lines | > 120 | > 300 |
|---|---|---|---|---|---|
| `cli.ts` | 68,561 → 81,502 | 64,285 → 77,226 | 489 → 1,475 | 239 → 152 | 27 → 10 |
| `delivery.ts` | 43,280 → 44,894 | 43,272 → 44,886 | 423 → 785 | 157 → 82 | 15 → 15 |
| `director.ts` | 270,309 → 313,745 | 270,274 → 313,710 | 2,331 → 6,093 | 1,136 → 598 | 70 → 29 |
| `evidence.ts` | 6,978 → 8,441 | 6,978 → 8,441 | 67 → 224 | 25 → 8 | 1 → 1 |
| `furnish.ts` | 15,380 → 17,580 | 15,378 → 17,578 | 135 → 369 | 63 → 39 | 2 → 1 |
| `guard.ts` | 5,140 → 5,285 | 5,140 → 5,285 | 66 → 95 | 19 → 14 | 0 → 0 |
| `t3.ts` | 27,529 → 32,677 | 27,525 → 32,673 | 300 → 686 | 105 → 56 | 0 → 0 |
| `tell.ts` | 5,999 → 6,624 | 5,381 → 6,006 | 50 → 102 | 20 → 14 | 3 → 2 |
| all of `src/` | 443,176 → 510,748 | 438,233 → 505,805 | 3,861 → 9,829 | 1,764 → 963 | 118 → 58 |

What stays long: of the 963 lines over 120 characters, 671 are comments (not rewrapped, the plan), 288 are lines whose excess is one
string, template or regular-expression literal (not split, the plan), and 4 are code under 120 characters followed by a comment. Of the
58 over 300, every one is a long literal (the prompts' rules, the report's Arabic sentences, the delivery stops' explanations). No line
over 120 is code alone. Measured by `tools/measure.mjs` and `tools/longlines.mjs` in `/home/claude/scratch/v0134-work/`.

## Questions for the lead

1. The fixtures (above): left as written. If they should be formatted, their `SHA256SUMS` and notes would have to change with them.
2. The 245 respelled string literals: Prettier offers no way to keep them; the proof compares their values and lists each.
3. `install-0.13.3.sh` was renamed to `install-0.13.4.sh` (`mv`), as the plan says ("replaces"); it is the one file of 0.13.3 that is
   not in this tree under its name.

## Figures (the builder's final runs, after the last change to any `.ts` file)

All on this tree, after its last change to any `.ts` file; full output under `/home/claude/scratch/logs/v0134/`:

- `npx tsc --noEmit`: clean (`final-tsc.log`). `npm run format:check`: every file formatted (`final-format-check.log`).
- `npm test`: 963 tests, 923 passing, 0 failing, 40 skipped (the crash scenarios that `npm run test:crash` runs, and the table rows
  that cannot happen), the same figures as 0.13.3 (`final-npm-test.log`).
- `npm run test:property`: the three properties pass (300, 120 and 300 sequences) (`final-property.log`).
- `npm run test:crash`: 14 of 14; 1,255 single stops and 3,188 pairs, none broke an invariant, the same figures as 0.13.3; C4's 28
  points each killed for real and simulated, none broke an invariant (`final-crash.log`).
- The proof on the final tree: `docs/evidence/v0.13.4/same-program.txt` (exit 0).

A first attempt at these runs (`final-*-attempt1.log`) failed 5 tests: `help` still said v0.13.3, and `v0.13.3` D read
`install-0.13.3.sh`. Both are in "The tests changed" and "Release" above; every run here was made again after them.
