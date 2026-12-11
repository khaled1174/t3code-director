# Direction: first send of a task

You write this when you send a task for the first time (`./director dispatch --task <id> --direction-file <file>`). The coordinator reads it together with the task's approved goal, criteria and checks, which the director sends with it; the direction says what matters for this run and what you learned before it. The director refuses a direction that lacks one of the labels below or leaves one empty, and then sends nothing.

## The form

Each label starts a line; its text follows on that line or the lines below.

```text
Since the last task: <what changed that this run must know: a verified task, a file it left, a decision; "nothing" is allowed>
Focus: <the one or two things that matter most in this task>
Watch: <what would make it fail its checks or its review>
Done when: <which approved check or criterion shows it is done>
```

## Example

```text
Since the last task: T1 is verified and committed on this branch. Its --help handling, its usage error and its tests are now the baseline.
Focus: one read-and-process path for both input sources; the positional "-" means stdin only before the end-of-options marker.
Watch: "-" as a --column value and "-- -" (a file named "-") must keep their meaning; the paired tests must fail if the wrong source is read.
Done when: the approved check (the full Node suite) passes, and the eight file/stdin pairs in the new test file compare status, stdout and stderr.
```

## What does not belong here

- An order not to run the approved checks. The coordinator runs them before it reports, and a direction cannot remove them; say in `Done when:` which one shows the work is done.
- A change of goal, criteria, checks, scope or limits: a direction steers, it cannot widen or remove anything. If one of those must change, tell the owner.
- Rules for how agents behave on every run of this task: they belong in the task's `guidance`, in the plan.
