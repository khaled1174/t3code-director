# Direction: answer to a worker's question

You write this when a task stopped `blocked_external` because the coordinator (or one of its sub-agents) asked a question, and you send it again with the answer: `./director retry --task <id>`, then `./director dispatch --task <id> --direction-file <file>`. The coordinator reads it with the task; it gives the answer and says where the answer comes from, so the coordinator can trust it. The director refuses a direction that lacks one of the labels below or leaves one empty, and then sends nothing.

## The form

Each label starts a line; its text follows on that line or the lines below.

```text
Question: <the question the coordinator asked, in its words or yours>
Answer: <the answer>
From: <where the answer comes from: the plan (which task, criterion or field), notes.md, or a recorded owner decision>
```

## Example

No live run has been retried after a question yet; this example is built from a case the plans describe.

```text
Question: should the receipt file be overwritten when it already exists?
Answer: no. Stop and report blocked_external if it exists; never overwrite it.
From: the plan, task T2's criterion "the only file written is a new receipt.json".
```

## What does not belong here

- A question the plan does not answer: that one goes to the owner, and you send their answer with `From:` naming the decision they recorded.
- New scope dressed as an answer: a direction cannot widen or remove the goal, the criteria or the checks.
- A question asked inside a T3 session (`input_required`): the owner answers it there, not with this form.
