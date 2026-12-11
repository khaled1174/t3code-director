# Plan v0.10.2 — The ending question in planning, and the evidence grade in verification

**The owner's request (6 December 2026):** He sent an analysis of the 100x-engineer-skill repository and asked «وش رئيك» [what do you think], then said: «طيب. وكيل Opus يضيفها» [OK. An Opus agent will add them].

## What was decided

- **The 100x workflow is not run inside Project Director:** its planning, review and reporting roles already exist here, and running it takes hours.
- **Two of its ideas are taken, as text only:**

| # | Item | What is added | Acceptance |
|---|---|---|---|
| L1 | Ending question in the planning skill | After the rule question, when the task has an interruption or a retry: "After the run comes back, what must happen at the end, and under what assumption?" Two different rules, each with its own check: what stays true always, and what must be reported at the end. Something that stops forever passes the first one alone. | Text + test that `refresh` copies it |
| G1 | Evidence grade in the verification skill | When the manager reports a check's result to the owner, it names its grade: exhaustive (every case of a finite, named set), bounded (it hit a bound: not a proof, and it does not settle what happens at the end), or sampled (the number of generated cases). It does not say "proven" for a check sampled. | Text + test that `refresh` copies it |
| R | Release | 0.10.2: the numbers, `install-0.10.2.sh`, the README, the execution log. The result of 0.10.1 is rewritten in the README with its grades. | An install rehearsal on a copy (the lead) |

## What is not built

- No change to the engine, and no change to any existing test except the version number.
- No record that links each rule to the hash of its code (the repository's idea): the crash test runs with every `npm test`, and the mutants are rerun with every version that touches that code.
