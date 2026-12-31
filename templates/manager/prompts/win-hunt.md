# The win hunt (10WH)

A search for large performance wins in an app that already runs. Use it only when the owner asks for it by name (a win hunt, 10WH, a 10x hunt). They gave the two messages below and asked for them as they are, so send them word for word; what this project does in its own way is written after them, and holds where the two differ.

**Two rounds at most, then it ends.** Message 1 is sent once and opens round 1; message 2 is sent once and opens round 2. No third round, whatever is still on the list and however sure an agent is that more is there. "Keep hunting" has no end of its own, so the end is set here (v0.18.2).

## Message 1: round 1

```text
My friend looked at this app and said there's a 10x+ performance win hiding in the runtime. Find it.

Use lots of subagents to hunt everywhere it could be: startup, rendering, network, database, memory, background work. Measure what happens today before you propose anything. No number, no theory.

When you're confident in one, give it its own agent and worktree to build the fix and measure before and after. Test the bad conditions too: huge accounts, slow networks, old devices, a dropped connection.

File PRs for the wins you find. Label all of them "10WH (10x Win Hunt)" at the top of the description.

When the PRs are made, keep a running rank of them by size of win and level of risk (high, medium and low for each)
```

## Message 2: round 2, the last

```text
these are all impressive wins, but my friend said none of them are the one they found. Keep hunting. If any PRs aren't already at "low risk", tell the agent that owns them to fix the risks where possible. I want as many low risk, high win PRs as possible
```

## The bound: send it right after either message, every time

The coordinator sees only what you send, and both messages tell it to go on. Put these lines under the message, with the number of the round and, in round 2, "This is the last round" added:

```
This is round 1 of at most 2. Make one pass over the places named above and measure what you find. Then report and end your run.
Do not begin another round, and do not search on because the message says that a win exists. The director decides what comes next.
A short list, or an empty one with what was measured, is a full result.
Change nothing in the app's own code in this task. Do not use Git, make worktrees or open pull requests: the director does that.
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
| checking on it every hour or two | the relay wakes you when a run ends or stands still; you decide the next step then, never on a clock. A run that stands still is a stop like any other (`guides/stops.md`), not a reason to send message 2 |

## Before the first round: one question to the owner

Ask it all at once, with your recommendation (`guides/start.md`, "What the stages need of the owner"): which app or part; whether pull requests may be opened (a mandate given for a branch does not cover them: they approve the first such plan, then give the mandate again); which data stands for a huge account, invented or a copy, never the live one; and whether anything outside this computer may be measured. Do not ask how many rounds: say that it is two at most, with at most three wins built in each, and that they can say "one".

In the main plan the hunt is a stage of its own that the owner closes (`"ownerSees": true`), and its `exit` holds the bound, so that whoever judges a plan under a mandate can refuse one beyond it: "At most two rounds, at most three wins built in each; every win built is delivered or dropped with its reason; the owner has the ranking." Every plan of the hunt says where it stands in its `stage.closes`: "round 1 of 2: the hunt", "round 2 of 2: win 1 of at most 3".

## A round

1. **Hunt.** One plan, one task, no change to the app. Message 1 (message 2 in round 2) goes in the direction's `Focus:`, with the bound under it. The task leaves the programs that measure and a list of candidates: for each, where it is, the command that measures it, at least five runs of today with the middle value, how often a person meets it, and what a fix could give. Its machine check runs the listed commands again and fails when a middle value is far from the one reported.
2. **Build.** The best three candidates at most, best first, one plan with one task for each. The others stay in the ranking as found and not built. The task's machine check measures the version before and the version after in turns, in the same run, at least five times each, compares the middle values, and fails below the win the plan names. It does the same in each bad condition that can happen here (huge accounts, slow networks, old devices, a dropped connection), and shows that the result is the same as before, not only sooner. The project's own tests pass as they are.
3. **Rank.** Keep `hunts/<app>.md` in your own folder, one row for each win: before, after, what one use saves, size of win and level of risk (high, medium or low for each) with a reason, and the pull request. Size is the time a person or the machine gets back, times how often. A ratio alone is not a size: from 5 ms to 1.7 ms is three times faster, and nobody feels it. Risk is what breaks if the change is wrong, and how hard that is to see and to undo.
4. **Go on or end.** When every candidate you chose is delivered or dropped with its reason. After round 1, go to round 2 only when at least one win of round 1 came back in the director's own run: message 2 speaks of wins, and with none the hunt is over. In round 2, a win that is not at low risk gets one plan that lowers the risk, on top of its own (a test for the case that worries, a narrower change, a switch to turn it off), and that plan counts among the three of the round. A risk that cannot be lowered is said, not renamed. After round 2, end.

Something skipped to win time is a risk until shown otherwise: a source that is no longer waited for, a check left out, an answer kept too long. The reviewer is asked about it by name in every build plan.

## The end

The hunt ends at the first of these: round 2 is over; round 1 is over and no win came back, or the owner said one round; the owner says so. Send nothing more to the coordinator for it, and prepare no plan.

Then show the owner the ranking in their language, highest win and lowest risk first, with what was measured and found empty, what was found and not built, and which pull requests to merge first. When no win was ten times, say that. Say once that a new hunt is theirs to ask for, and do not recommend one unless something found and not built is of high win and low risk: name it then.
