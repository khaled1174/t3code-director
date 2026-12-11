# Design 0.11.0 — the prompts

The plan is `docs/PLAN-0.11.0.md` (Arabic, for the owner). This file says what was settled while building it, and why. Evidence: the 34
direction files and the plans two live managers wrote (`reference/live/`, read in full before the forms were fixed).

## 1. The forms (T1)

Five files in `templates/manager/prompts/`, copied by `new` and `refresh` like the other templates. Labels start a line; text follows on
that line or the lines below. Four slots at most per form. The labels are the ones the work order proposed; the real directions gave no
reason to change any of them (each slot below is a sentence managers already wrote without a form).

| Form | Labels | Seen live |
|---|---|---|
| `direction-first.md` | `Since the last task:` `Focus:` `Watch:` `Done when:` | "T1 is verified and recorded on this branch. Retain its --help handling" (csvstat pr T2); "S1's skill is verified" (news-radar T1); "Keep the leading-BOM check outside the CSV field state machine" (csvstat 0102 T1); "Director will run the full suite …; do not run that suite separately" (csvstat 0102 T2: the contradiction of observation 2, which `Done when:` replaces by naming the approved check) |
| `direction-repair.md` | `Still wrong:` `Why the last attempt missed:` `Change:` `Keep:` | "It currently sounds as if a member qualifies just by being within 48 hours" (news-radar S1-2); "The validator currently builds the empty lists … but returns the original object" (T1-2); "The first repair closed the write finding. This second repair addresses a different issue in the same CLI criterion" (T3-3, a second repair: `Change:` must name a different approach); "Preserve the approved formatting, the already correct surrounding rules" (S1-2), "Leave the approved config values … untouched" (T1-2) |
| `direction-review.md` | `Judge:` `Challenge:` `Evidence:` | "check the distinction between sameStory and actual store candidate selection" (news-radar S1 review); "Check whether the wrong input source or dropped option would pass these assertions" (csvstat pr T2 review); "Use the attached Director result" with nothing attached (csvstat 0102 T1 review, observation 1) and the suite output pasted by hand the next day (0102 T2 review 2, pr T1/T2 reviews) |
| `direction-answer.md` | `Question:` `Answer:` `From:` | no live example: no reference run was retried after a `blocked_external` question. The example in the file is built, and says so |
| `goal.md` | (prose: what exists when done, where) | csvstat pr plan: "Owner's answer to the rule question: …" and "Never run Git or GitHub CLI, even for inspection or indirectly" inside `goal` (observation 3) |

`Evidence:` in the review form is the fixed sentence that the director attaches the check results (or, for a task with no checks, that
there are none). The engine checks that the slot is there and not empty; it does not compare its words (T2: no judging of meaning).

## 2. How the engine picks the form (T2)

From the task's state at the send, before anything is recorded or sent (`directionKind` in `src/director.ts`):

1. `verify` → **review**.
2. `dispatch` while the task has a pending question → **answer**. A worker's own report `blocked_external` (any reason but `quota`) on an
   execute run now leaves `pendingQuestion: {attemptId, reason}` on the task. Before 0.11.0 nothing marked it: `retry` cleared `reason`, so
   a retried task looked like a first send (checked, see the report). The mark is cleared when the next execute send is recorded.
3. `dispatch` while the task has `findings` → **repair**. Failed checks and review findings both write `findings` (`failedChecksReport` /
   `afterReview`), and the engine already sends the repair protocol on exactly this condition, so the form and the protocol cannot
   disagree. A repair from failed checks is therefore distinguishable from a first send at validation time: `state: needs_fix`,
   `findings` set, `lastFail.by: "checks"`.
4. Otherwise → **first**.

Answer is put before repair: when a repair run stopped on a question, what the manager writes next is the answer, and the repair protocol
with its findings is still sent with it. The work order listed the cases without saying which wins when both hold.

The check is part of `eligible()`, after the reasons a send is refused for its state (task running, dependency not verified, another task
pending, independent checks or reviewer required), so those keep their own message, and before the one write a refused send can make
(`repair_limit`). Nothing before it writes: choosing a session and checking it in T3 only read. The refusal names the form, the missing and
the empty labels, and the template file. It is an error to the manager; no event, no attempt, no owner stop.

A label is recognised with light markdown around it (`**Focus:**`, `- Focus:`, `## Focus:`), case-insensitive. Text before the first
label is allowed. Order is not enforced (the files give it); only missing and empty slots are refused.

## 3. The three task fields (T2)

`guidance`, `rule`, `eventually`: optional strings (at most 4000, 2000, 2000 characters), stored only when present, so a plan without them
hashes exactly as in 0.10.2 (`tests/v0.11.0.test.ts` holds the hash of a real live plan computed on the 0.10.2 baseline). The summary
prints each under its task, and one WARNING names every task without `rule`. `guardTask` carries `rule: "none"`.

- `guidance` goes to the coordinator and the reviewer in its own part of the prompt; never in a commit message or a pull request body.
- `rule` and `eventually` go in the task JSON, and in the pull request body next to the task.

## 4. The prompt (T4)

First line: the marker, unchanged. Then eight parts, each opened and closed by a tag on its own line, the same names in every kind of send,
present only when they have content:

`<role>` (worker, coordinator or reviewer; a repair says so) · `<rules>` (one bullet per rule, each with its reason) · `<task>` (the JSON
contract, one line) · `<manager_guidance>` · `<manager_direction>` · `<check_results>` (review only) · `<protocol>` · `<report_format>`.

The direction left the JSON: it is in its own part, after a line saying it steers and cannot widen or remove scope, permissions, criteria
or checks, and that the task and the rules win where it seems to. The engine's own verification rule says the approved checks are run
before reporting and that a direction cannot remove them (observation 2). The three protocol texts are unchanged; the review protocol gains
one paragraph only when results are attached. Rules are bullets, not numbers, so the protocol's numbered rules stay unique in the text.

Every sentence of the 0.10.2 prompt and where it is now: `docs/evidence/v0.11.0/prompt-mapping.md`. Rendered before/after examples:
`docs/evidence/v0.11.0/prompts/` (generated by `tests/render-prompts.ts`).

## 5. Check results in a review (T3)

From the evidence the task points at (`checkEvidence`), only when its `sourceHash` is the review's source hash (a review send whose
evidence is about another hash is refused as `source_drift`, like a passing flag that is not there). Per check: id, argv (clipped to 300
characters), exit code, timed out, elapsed ms, then the end of its output through `checkOutput` (the repair prompt's clipping: both streams
when both have text, stdout with the larger share). Bounded like `failedChecksReport`: one line naming every check first, then the rest
shared among them, at most 1500 characters each and 6000 in all. A task with no checks: no part and no paragraph about one.

Length: the T3 adapter sends the prompt on stdin and has no limit of its own; the engine's only limit on prompt text is the direction's
6000 characters. The largest review prompt grows by at most 6000 characters plus the paragraph.

## 6. Existing tests

Many tests read the contract as `prompt.split('\n')[2]` (the old third line). That line moved into `<task>`; those readers now use
`contractOf` (tests/helpers.ts), and the scripted T3 in `tests/cli-lab.ts`, `tests/delivery-lab.ts` and two inline fakes find it the same
way. Tests that sent free-text directions now send complete forms (T2 refuses free text). Tests that read `contract.direction` now read the
`<manager_direction>` part. Wording assertions moved to the new wording are listed in `docs/EXECUTION_LOG.md` with old and new.
