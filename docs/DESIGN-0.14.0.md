# Design 0.14.0: safety

The first version of `docs/PLAN-0.14-0.17.md`. Later versions will let work go on without the owner. Before that the record must hold what
such a decision needs: how isolated the agents are, what really changed, how dangerous a finding is, and what each round said. This version
records and shows. It refuses nothing new.

## Access

`t3 thread show --json` has carried `runtimeMode` since 0.1.13. `inspect()` and `describe()` pass it as `access`: one of T3's four values,
else `null`. A send keeps it on the attempt, and writes it with the time (`access`, `accessAt`) on the session in the same transaction.
`adopt`, `init`, `session-add` and `session-sync` write it too. The report reads only the record. A refused send records nothing, as before,
so the report can be older than the last look at the session; that is why it always says the time.

## What changed, for the reviewer

`changedSince(task, source)` compares the source with the file list kept at the task's first execution send. That list has been kept since
0.5.1, so a record of 0.13.15 has it. Attempts are found by the task and the plan's hash; an amendment gives them the new hash, so it
does not cut the comparison. A send proven never to have left does not count as the first; one the owner only said did not arrive does.

- `outsidePlan` is matched with the plan's own patterns (`matcher`), with a leading `./` and a trailing `/` taken off. A task whose plan named
  no `files` marks nothing, and the request says so: marking every file would teach the reviewer to skip the list.
- `unreported` is what none of the task's reports named, whatever their status. The names are kept on the task (`reported`).
- Both are cut from the whole comparison, each with its own count, so one planted file is named wherever it sorts.
- It is stored on the task when a report is settled, when the owner accepts a changed source, and again at the review send from the source
  under review. A task that was waiting for its review when the engine was updated therefore gets it too.
- **Room.** The names give way before T3's limit: first those of `files`, then the marked lists down to 50, then the earlier findings as before,
  then the rest. The counts stay.

The review format had no `summary`, although the protocol already asked for one (item 5a), and the engine dropped it. Asking the reviewer
to explain each file there would have led nowhere, so the format asks for it and `lastReview` and the run's result keep it. A verdict
without it is as valid as before.

## Risk

`reviewFindings` keeps `security`, `data_loss` or `other`; else a blocking finding is `unsaid` and any other is `other`. `lastFail.risks` is
the set over every blocking finding of the failed review, read from the whole reply: one without evidence, or past the fifty kept, counts
too. A fail written as text is `unsaid`. The findings themselves are in the result of the attempt `lastFail.reviewAttemptId` names.

## History of rounds

`attempt.result`, written in the transaction that settles the attempt (`completeAttempt`). An execution: `status`, `summary` (3,000
characters), `files` (200) and `filesMore`, and `reason` when it stopped. A review: `status`, `summary`, `criteria` (the task's own),
`findings`. A verdict written as text has an empty `findings` and its text in `findingsText`, so the list is always a list. `null`: the run
ended with no usable report. Absent: a run from before 0.14.0, one that is not settled, or a send that never left.

## Left out

- Refusing anything for its access (0.15), or deciding anything on `risk` (0.16).
- Saying who changed a file. Without delivery another task can run while one waits for the owner, and its files are then on both lists.
- A project of more than 5,000 files: its file lists are not kept, as before, and the request says so.
- `git-init` between two runs of a task: what `.gitignore` leaves out disappears from the source, and is listed as changed.
- The upgrade patch, and the numbers on the front page: they belong to the release.
