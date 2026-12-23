# Direction: repair

You write this when a task comes back to `needs_fix`: its machine checks failed, or the reviewer found a blocking problem. The coordinator reads it with the task and with the failed check's output or the reviewer's findings, which the director attaches itself; the direction says, in your words, what is still wrong and what to do differently. The director refuses a direction that lacks one of the labels below or leaves one empty, and then sends nothing.

## The form

Each label starts a line; its text follows on that line or the lines below.

```text
Still wrong: <the failed check or the finding, in your own words>
Why the last attempt missed: <what the last attempt did that did not reach it>
Change: <what to do differently; for a second repair on the same criterion, a different approach>
Keep: <what already works and must not be touched>
```

## Example

```text
Still wrong: the report opens the database through a symlink and then looks for the write-ahead log next to the link, so a committed row that is only in the log is missing from the output.
Why the last attempt missed: the first repair fixed the no-write finding and kept the path as given; the review found this second, different problem on the same criterion.
Change: resolve the database path to its canonical target once, before reading the header, looking for side files, or copying; derive the log's path from that same target. Extend the existing temporary-file test with a link in another folder.
Keep: the snapshot's stability check and its clean-up, the output format, and the failure for a missing database without creating files.
```

## Two things `Change:` says when they apply

- A file the fix needs outside the task's `files`, with the reason. `files` is where the work is expected, not a fence; `protectedPaths` is.
- The time the tests it adds may take, when they go in a file a check runs: the check's `timeoutMs` less what it took at the last collect, with room to spare.

## What does not belong here

- The check output or the reviewer's findings copied in: the director attaches them.
- The same instruction as the last attempt. When the second repair on one criterion meets a different finding, `Change:` names a different approach (narrow the claim, state the rule instead of the cases).
- A change of goal, criteria, checks or scope: a direction cannot widen or remove anything.
