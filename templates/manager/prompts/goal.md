# A task's goal

The `goal` of a task in a plan says what is to exist when the task is done, and where: the files or areas it touches and what each change is for. The owner reads it in the plan summary before approving, the coordinator and the reviewer read it with every send, and the director publishes it: it is the body of the task's commit message and its line in the pull request.

## The form

```text
<What exists when the task is done, in one sentence.>
<Where: each file or area, and what changes in it.>
```

Two or three sentences are usually enough. Put the files in the task's `files` field as well. How the work is checked goes in `criteria` and `checks`, not here.

## Example

```text
Standalone --help prints the command's usage line and exits successfully; `-- --help` still reads a file of that name.
In bin/tool.js, recognise --help only when it is the only argument and print the existing usage line to stdout. In README.md, document it in the Usage section. In tests/cli.test.js, cover both invocations.
```

## What does not belong here

- How agents must behave or what they must leave alone ("use only the named test file", "do not run Git or the GitHub CLI", "delegate to one worker"): that is the task's `guidance`. It reaches the coordinator and the reviewer and is never published. Git needs no line at all: the director's own message already tells every agent to leave it alone.
- The answers to the planning questions ("Owner's answer to the rule question: …"): they go in the task's `rule` and `eventually` fields. "none" is an answer.
- Anything you would not publish: the goal's text is in the commit message and the pull request.
