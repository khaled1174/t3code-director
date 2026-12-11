# The sentences this version adds or changes in the skills and guides (v0.13.2, D.2)

`tests/v0.13.1.test.ts` (E3) still requires every sentence of the 0.12.5 `AGENTS.md` to be in the instructions word for word, or listed in
`docs/evidence/v0.13.1/sentences.md`; this version removes no such sentence (it adds sentences and changes one sentence of the verify
skill, which is not among the instructions E3 reads), so that list is unchanged. The rows below are what D.2 and the B items of the plan
change in the texts a manager reads. `tests/v0.13.2.test.ts` (D2) reads this table: each fragment of "Now" (between « », separated by
` ‖ `) must occur in the file named, and each fragment of "Was" must not occur there any more where the row says it was replaced.

| # | Was | Now | File | Why |
|---|---|---|---|---|
| 1 | (none: a new sentence) | «A task verified by its checks alone (`"review": "checks"`) has no reviewer: `collect` verifies it when its machine checks pass, and no review is asked for it» | `skills/director-verify/SKILL.md` | D.2: what 0.13.1's other texts (the map guide, the run skill's final account, `nextStep`) say of a task verified by its checks alone |
| 2 | «Report how each task was verified as stamped (machine checks + review, or review-only); never present a review-only task as machine-verified» (replaced) | «Report how each task was verified as stamped (machine checks + review, review-only, checks only, or accepted by the owner); never present a review-only task as machine-verified, nor a task verified by its checks alone as reviewed» | `skills/director-verify/SKILL.md` | D.2: the four kinds the report stamps, as the run skill's final account names them since 0.13.1 |
| 3 | (none: a new sentence) | «A task verified by its checks alone (`"review": "checks"`) is verified by `collect` when its checks pass: no review is asked for it, so `verify` is not its move, and the report says "checks only"» ‖ «Its checks failing is a repair like any other» | `skills/director-run/SKILL.md` | D.2: step 3 of the loop named the review as the next move for every task whose checks passed |
| 4 | (none: a new sentence) | «With no run left, a step that spends none comes first when the report names one (the machine checks of a task run again, which may settle it)» ‖ «A shortage that ends and comes back is a new decision, told again» | `templates/manager/guides/stops.md` | B.2 and B.3: the report names that step; a shortage is an episode, told once each |
