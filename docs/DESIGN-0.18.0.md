# Design, 0.18.0: one permission, once

The aim is the owner's: the work goes on to its end while they are away. This version looks at one kind of stop, the one that came back most in the first two days of the mandate: the same permission asked again at every turn.

## What was decided, and why

| Decided | Instead of | Why |
| --- | --- | --- |
| The allowance is the owner's own words, kept whole, never cut (2,000 characters at most) | A list of kinds to choose from (`live-run`, `sign-in`) | What is permitted is where, on what and how far; a kind says none of it. The decider already reads for the law, and reads these the same way |
| A number is held by code when there is one | Leaving the bound to the decider | A bound over several plans is arithmetic, and a reader who sees one plan cannot do it |
| The plan names what it draws on (`uses`) | The decider applying whatever is allowed | A plan that does not say it needs the sign-in should fail for using it. And the sum needs to know which plans drew |
| It ends with its stage unless the owner said `all` | Standing until withdrawn | The next stage is other work, and nobody remembers what was allowed for the last one |
| It never covers publishing, paying, passwords and keys as such, deleting outside the project, merging | Trusting the words | These cannot be undone, and one stretched reading would be enough. The owner can still approve such a plan |
| Withdrawing one that a running plan uses is refused, and names `--revoke` and `pause` | Stopping half of the work | A stop that stops only what is sent next, and does not say so, looks like one that stops everything |
| `--replace` only for a plan with a task that the agent itself reported blocked, and no failure anywhere in it | Letting the manager close any plan | Closing a plan begins the repairs and the runs of its work again. Anything looser is a way round the limits the owner chose |
| What the stopped task left is kept beside the branch before the plan closes, with the means of 0.16.0 | Closing the plan and leaving the files | The next plan is refused on a project with files nobody committed, and that is the owner's to clear: the stop would only have moved |
| Twice in a stage | No bound | A third plan that cannot be carried out says something about the stage, not about the plan |

## What the decider is shown

`allowed`: what it never covers, and for each allowance the plan names the owner's words, the stage, the number, this plan's `most`, `spent` and `read`, and the last five approved plans that drew on it with what their tasks reported. `replaces`: the title of the closed plan, who approved it, why it could not be carried out, and the goals and criteria of its tasks. Both are absent when there is nothing to say, so a plan that uses neither is judged by the request of 0.17.3, but for two sentences of the protocol.

## What was left out

- **Metering.** The engine cannot count what a program of the project spends. `spent` is a claim with a place to read it, not lower than an earlier plan's.
- **The page.** `./director view` does not show the allowances yet.
- **A field of the main plan for what a stage needs.** The guides ask for it in words first; a field that is always filled with "none" would teach nothing.
