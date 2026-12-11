# Measurement (T5): before and after the new prompts

The question: does the 0.11.0 text (forms the engine holds, check results attached to reviews, the prompt in parts) change how a small
plan runs? Counted from the record (`./director report`, `./director status --json`) and from the manager's `directions/` folder.

## Before: the 0.10.2 text, two live runs on csvstat-trial

| Run | Plan | Runs used / limit | Repairs | Inconclusive reviews | Cause |
|---|---|---|---|---|---|
| 6 December 2026 | branch delivery, 2 tasks (`csvstat-director-0102-delivery-live-check.json`) | 5 of 8 | 0 | 1 | the review direction said "use the attached Director evidence" and nothing was attached (`delivery-0102-T2-review.md`, then `delivery-0102-T2-review-2.md` with the output pasted by hand) |
| 7 December 2026 | pull-request delivery, 2 tasks (`csvstat-director-delivery-live-check-pr.json`) | 4 of 8 | 0 | 0 | the manager pasted the check output into both review directions by hand (`delivery-pr-T1-review-1.md`, `delivery-pr-T2-review-1.md`) |

Owner stops and refused directions were not counted on those days (a refused direction did not exist before 0.11.0).

## After: what will be counted

One live run on 0.11.0, the same kind of plan on the same project:

| Run | Plan | Runs used / limit | Repairs | Inconclusive reviews | Owner stops | Refused directions |
|---|---|---|---|---|---|---|
| | | | | | | |

- **Runs:** attempts counted against `maxRuns` (`./director report`, the line `التشغيلات`).
- **Repairs:** tasks' `repairs` at the end (`./director status --json`).
- **Inconclusive reviews:** `review_rejected` events and reviews returned `inconclusive` (`./director status --json`, events).
- **Owner stops:** `needs_owner` notices of the plan, by reason.
- **Refused directions:** each refusal the manager met (the command's error, `direction refused: this send takes the … form`), from the manager's session; the engine records nothing for a refusal by design.
- Also read: whether any review direction pastes check output, and whether any execute direction tells the coordinator not to run an approved check.

## What this can show

Two small plans before and one after is an indication, not a proof. The runs differ in the work they did, in the models that day, and in
what the manager had learned; a difference of one run or one review is within what those alone can explain. What the "after" run can show
plainly is narrower: whether a review still comes back inconclusive for missing evidence, and whether the manager still pastes it.
