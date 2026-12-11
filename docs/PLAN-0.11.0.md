# Plan v0.11.0 — Prompt templates

**Status:** deferred on 7 December 2026 until the live trial of `pr` mode ends («ضيف موضوع القوالب للتطوير بعد نهاية الاختبار» [add the templates topic for development after the trial ends]). The trial ended successfully the same day (pull request #1 on the trial's private repository), and the owner said: «فوض أوبس للعمل» [delegate the work to Opus].

**The owner's request:** «نحتاج قوالب للمطالبات بحيث لما يوجّه المدير للمنسق مطالبه» [we need templates for the prompts, so that when the manager directs the coordinator with its prompts], and with it Anthropic's guide to writing prompts.

## What reaches the coordinator today

- A fixed envelope built by the engine (`src/director.ts`, building `prompt`): one paragraph containing all the rules, then JSON with the goal, the criteria and the checks, then the protocol and the reply format.
- Two texts that the manager writes freely: the task's goal (at plan time) and the direction (`--direction-file`, with each run). Neither has a template, and the run skill has one sentence about them.

## What was seen in the 6 December trial (the evidence, from the `directions/` files and the Git log)

1. The review direction for T2 said "use the attached Director result", but nothing was attached: an inconclusive review and an extra run.
2. The T2 direction told the coordinator "do not run the suite", while the envelope says "run the specified checks": two conflicting instructions in one message.
3. Rules for agent behaviour were written inside the task's goal, and the goal goes into the commit message and the pull request description.
4. The rule question (0.10.1) left no trace in the plan: a text with no enforcement was not followed.

## Proposed items

| # | Item | What is built | Note |
|---|---|---|---|
| T1 | Five templates for the manager | The task's goal, the direction for the first send, the direction for a repair, the direction for a review, and the answer to a question from the coordinator. A few fixed slots: what has changed since the last task, what matters most now, what to watch for, when the work counts as finished, and a fixed verification slot. | The goal: only what, where and when it counts as done; the rules of behaviour belong in the envelope |
| T2 | The engine enforces the template | A direction without its slots is rejected at send time with a message saying what is missing. The rejection goes back to the manager, not to the owner. | Because a text with no enforcement is not followed |
| T3 | The engine attaches the check result for the reviewer | The exit code of each check, its duration and its last output, with the review request, bound to the same source hash. | Resolves observation 1 |
| T4 | Reordering the envelope | Separating the instructions from the data with tags; a reason with each rule; "do" phrasing instead of "do not"; the paragraph "complete what was asked, then stop and suggest the rest at the end"; the paragraph "run a real check that passes over the change before you report". | The two paragraphs come from the Sonnet 5.5 page (the registered coordinator) |
| T5 | Measurement | The same plan on csvstat before the new envelope and after it: the number of runs, the repairs, the inconclusive reviews, and the stops. | A small sample: an indication, not a proof. T4 is not delivered without measuring it |

## Design decisions (the lead, before delegation)

- **The templates are files in the manager folder** (`prompts/`) that reach it with `refresh`, and the direction remains a file the manager writes. What is new is that it has named slots, and the engine checks them according to the type of send (first send, repair, review, answer to a question).
- **Three optional task fields**, instead of stuffing the goal: `guidance` (how the agent works; it reaches the agents, and does not enter the commit message or the pull request description), and `rule` and `eventually` (the answers to the rule question and the ending question; "none" is an accepted answer). A task without `rule` appears in the summary as a warning that the owner sees at approval; it is not a rejection.
- **Every rule in the old envelope has a counterpart in the new one:** a sentence-by-sentence matching table, and a test that enforces it. The meaning does not change; only the order and the wording do.
- **There is no switch to return to the old envelope.** The "before" measurement comes from my trials of 6 and 7 December on the old envelope (5 of 8 with an inconclusive review, then 4 of 8), and the "after" from a live trial after the install.

## What is not taken from the evidence

- Ready-made examples inside the prompt: there are not yet enough real and varied examples.
- Thinking and effort settings: they are controlled by T3 and the team the owner registered.

## Two reservations

- The evidence is written for Claude models. The registered reviewer is Codex: the review template is based on general clarity alone.
- The current envelope has worked live in dozens of runs. Changing it is a risk, and the evidence itself says: test on your own evaluation.

## Small items that built up from the live trials and go into the same version

- A warning in the pre-check for `pr` mode: the commit email in the repository is not the alternate GitHub email (the `GH007` rejection was seen live on 6 December, and the pre-check does not catch it).
- `deliver --status` writes `"remote": "origin"` in branch mode when there is no remote.
- The live trial's text contained a wrong project path: project paths are taken from the manager's link, not from memory.
