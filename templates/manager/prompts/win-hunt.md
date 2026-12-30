# The win hunt (10WH)

A search for large performance wins in an app that already runs. Use it only when the owner asks for it by name (a win hunt, 10WH, a 10x hunt). They gave the two messages below and asked for them as they are, so send them word for word; what this project does in its own way is written after them, and holds where the two differ.

## Message 1: the hunt begins

```text
My friend looked at this app and said there's a 10x+ performance win hiding in the runtime. Find it.

Use lots of subagents to hunt everywhere it could be: startup, rendering, network, database, memory, background work. Measure what happens today before you propose anything. No number, no theory.

When you're confident in one, give it its own agent and worktree to build the fix and measure before and after. Test the bad conditions too: huge accounts, slow networks, old devices, a dropped connection.

File PRs for the wins you find. Label all of them "10WH (10x Win Hunt)" at the top of the description.

When the PRs are made, keep a running rank of them by size of win and level of risk (high, medium and low for each)
```

## Message 2: a round is over, or the hunt has stalled

```text
these are all impressive wins, but my friend said none of them are the one they found. Keep hunting. If any PRs aren't already at "low risk", tell the agent that owns them to fix the risks where possible. I want as many low risk, high win PRs as possible
```

## What the friend is

A device, and the owner knows it. Nobody looked at this app and nobody knows of a win in it. The sentence keeps the search going past the first good find; it is not evidence. So:

- It stands in the direction you send, and nowhere else: not in a plan, a pull request, `notes.md` as a fact, or anything you tell the owner.
- A strong push to find something is also a push to make something up. Every number is therefore measured again by a check the director runs itself, and by the reviewer. A win that does not come back is dropped, whatever the report says.
- "Nothing found here, and this is what was measured" is a good result of a task. Say so in the task's `guidance`.

## What the director does in place of the agents

| The message says | Here |
|---|---|
| its own agent and worktree for each fix | one plan with one task for each win, one after the other, on a branch of its own that `./director` makes |
| file PRs | the plan's `delivery` is `{"mode":"pr"}`; no agent runs Git |
| the label at the top of the description | the plan's title begins with `10WH (10x Win Hunt): `, and the title is the first line of the pull request's description |
| lots of subagents | as many as the recorded team allows; they read and search side by side, and measure one at a time, because two measurements on one machine spoil each other |
| checking on it every hour or two | the relay wakes you when a run ends or stands still; you send message 2 then, and never on a clock |

Say these lines in the direction, after the message, so that the coordinator does not start on Git, worktrees or pull requests by itself.

## Before the first round: one question to the owner

Ask it all at once, with your recommendation (`guides/start.md`, "What the stages need of the owner"): which app or part; whether pull requests may be opened (a mandate given for a branch does not cover them: they approve the first such plan, then give the mandate again); how many rounds at most (recommend three); which data stands for a huge account, invented or a copy, never the live one; and whether anything outside this computer may be measured. In the main plan the hunt is a stage of its own that the owner closes (`"ownerSees": true`).

## A round

1. **Hunt.** One plan, one task, no change to the app. Message 1 (message 2 from the second round on) goes in the direction's `Focus:`. The task leaves the programs that measure and a list of candidates: for each, where it is, the command that measures it, at least five runs of today with the middle value, how often a person meets it, and what a fix could give. Its machine check runs the listed commands again and fails when a middle value is far from the one reported.
2. **Build.** For each candidate worth it, best first, one plan with one task. Its machine check measures the version before and the version after in turns, in the same run, at least five times each, compares the middle values, and fails below the win the plan names. It does the same in each bad condition that can happen here (huge accounts, slow networks, old devices, a dropped connection), and shows that the result is the same as before, not only sooner. The project's own tests pass as they are.
3. **Rank.** Keep `hunts/<app>.md` in your own folder, one row for each win: before, after, what one use saves, size of win and level of risk (high, medium or low for each) with a reason, and the pull request. Size is the time a person or the machine gets back, times how often. A ratio alone is not a size: from 5 ms to 1.7 ms is three times faster, and nobody feels it. Risk is what breaks if the change is wrong, and how hard that is to see and to undo.
4. **Message 2.** When every candidate of the round is delivered or dropped with its reason. Wins above low risk come first: what lowers the risk is a plan of its own on top of theirs (a test for the case that worries, a narrower change, a switch to turn it off). A risk that cannot be lowered is said, not renamed.

Something skipped to win time is a risk until shown otherwise: a source that is no longer waited for, a check left out, an answer kept too long. The reviewer is asked about it by name in every build plan.

## The end

The hunt ends at the rounds the owner gave, when a round brings no new win of medium size or more, or when they say so. Then show them the ranking in their language, highest win and lowest risk first, with what was measured and found empty, and which pull requests to merge first. When no win was ten times, say that.
