# Evidence for v0.13.4

Formatting only (`docs/PLAN-0.13.4.md`, `docs/DESIGN-0.13.4.md`). Full logs are outside the package, under
`/home/claude/scratch/logs/v0134/`; the files here are what the proof and the mutants printed.

| File | What it shows |
|---|---|
| `same-program.ts` | The proof: the code (compiler printer, no comments) and the comments (compiler scanner) of every `.ts` file under `src/`, `tests/`, `examples/` of 0.13.3 and of this tree, compared file by file. Run: `node --experimental-strip-types docs/evidence/v0.13.4/same-program.ts --declared <the 14 files marked DECL in same-program.txt>` |
| `same-program.txt` | Its output on the final tree: one line per file, the respelled literals, every changed line of the 14 declared files, the counts |
| `same-program-fails-token.txt` | On a copy with `<` changed to `<=` once in `src/director.ts`: the file named, the line shown, exit 1 |
| `same-program-fails-comment.txt` | On a copy with one word of a comment changed in `src/director.ts`: the file named, the comment shown, exit 1 |
| `same-program-fails-{literal,template,parens,string}.txt` | Beyond the plan: a word of a template, two spaces in a template, parentheses that change the structure, a string's value: each named |
| `test-mutants.txt` | The six tests changed because they read source text: each mutant caught on 0.13.3 with its old test and on this tree with the changed test; for the two negative assertions and the count, the old pattern shown blind on the formatted mutant |
