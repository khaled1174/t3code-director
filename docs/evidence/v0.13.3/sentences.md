# The sentences this version adds or changes in what people read (v0.13.3)

`tests/v0.13.3.test.ts` (D: sentences) reads this table: each fragment of "Now" (between « », separated by ` ‖ `) must occur in the file
named, and each fragment of "Was" must not occur there any more where the row says it was replaced. A fragment is taken from the source as
written (a sentence built in code is named by the parts of it that are literal). No sentence of the 0.12.5 `AGENTS.md` is removed
(`docs/evidence/v0.13.1/sentences.md` is unchanged).

| # | Was | Now | File | Why |
|---|---|---|---|---|
| 1 | «`accept` does not apply to this state» (replaced) | «finding on record does not apply to this state» | `src/director.ts` | B.2: the decision (`runsSaid`) names the accept it denies; a task stopped for drift is accepted another way, which its own line offers |
| 2 | (none: a new sentence) | «does not end the shortage: after accepting» ‖ «the other tasks still need at least» | `src/director.ts` | B.2: the decision says what stays short after the accept it offers |
| 3 | «لا يوجد accept لهذه الحالة» (replaced) | «لا يوجد accept بملاحظة المراجع لهذه الحالة» | `src/cli.ts` | B.2: the report's run line, as row 1 |
| 4 | (none: a new sentence) | «مسموح ولا ينهي النقص: بعد قبول» ‖ «يبقى للمهام الأخرى» | `src/cli.ts` | B.2: the report's run line, as row 2 |
| 5 | «make it writable (chmod u+w) or move it» (replaced) | «make it writable (chmod u+w ${f}) or move it» | `src/furnish.ts` | C.1: a folder refresh must write in, or make a folder in, named with what to do |
| 6 | «(cd "$M" && ./director watch --stop)» (replaced) | «with the installed package's own command» ‖ «is still running. The installed package is still» | `docs/install/install-0.13.3.sh` | C.2: the install says what it tried and what it found |
| 7 | (none: a new sentence) | «When a task the owner can accept with the reviewer's finding on record is offered while the other tasks stay short, the run line says that accepting it is allowed and what the others still need after it» | `templates/manager/guides/stops.md` | B.2, in the manager's guide |
| 8 | (none: a new section) | «## Notices, the run line and refresh (v0.13.3)» ‖ «a delivery stop that comes back after it was cleared is told again, even with the same facts» ‖ «A shortage of runs is told under your lead as under the engine's» | `templates/manager/tool-docs.md` | A, B.2, C.1, C.3, for the manager |
