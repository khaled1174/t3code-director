# Direction: review

You write this when you request the independent review (`./director verify --task <id> --direction-file <file>`). The reviewer reads it with the task, the review protocol and the results of the machine checks the director ran on this very source hash, which the director attaches itself. The direction says which criteria need the reviewer's own eyes and which assumption to attack. The director refuses a direction that lacks one of the labels below or leaves one empty, and then sends nothing.

## The form

Each label starts a line; its text follows on that line or the lines below.

```text
Judge: <which criteria need the reviewer's own reading, and what exactly to look at>
Challenge: <which assumption to attack; what the tests could be missing>
Evidence: The director attaches the results of the approved checks on this source hash below; use them for the criteria they cover.
```

For a task with no machine checks write instead: `Evidence: none; this task has no machine checks, so every criterion is judged by reading the files.`

## Example

```text
Judge: the README's description of piped input against the code path, and whether the help behaviour and the end-of-options meaning still hold.
Challenge: would the eight file/stdin pairs still pass if the wrong source were read or an option were dropped? Look at the literal "-" fixture and the missing-column case.
Evidence: The director attaches the results of the approved checks on this source hash below; use them for the criteria they cover.
```

## What does not belong here

- Check output pasted by hand, or a promise of an attachment: the director attaches the results itself, with exit codes, times and the end of the output.
- An order to fix anything: the reviewer only reviews.
- A change of criteria or of what counts as a pass: a direction cannot widen or remove anything.
