# My mutation checks, v0.10.0 (second verification, 6 Dec 2026)

Separate copy: /home/claude/work/mut0100b. Tests run per mutant: tests/v0.10.0.test.ts and tests/delivery-random.test.ts.

| mutant | result | first test that failed |
|---|---|---|
| m00-control | survived |  |
| m01-commit-others-dirt | killed | 36 - D6 (defence): should a settled task ever be seen while another task's unverified work is in the tree, it takes none |
| m02-secret-committed | killed | 20 - D7 (red): a secret-looking file is never committed: unstaged, blocked with its path; committed once it is gone |
| m03-force-push | killed | 37 - D8: a push is never forced: a commit someone else put on the remote branch stays, and delivery is blocked |
| m04-no-head-check-at-send | survived |  |
| m05-git-writes-after-abandon | killed | 38 - D5: after the owner abandons the plan the director writes nothing to Git, even for a task verified before |
| m06-hook-rewrite-ignored | killed | 23 - D7: a hook that rewrites files after the commit blocks delivery: what is committed is not all that was verified |
| m07-adopt-without-intent | killed | 13 - D5: only the director's own interrupted commit is adopted: not one naming a task it was not committing, nor one of  |
| m08-approve-ignores-preflight | killed | 6 - D3 (red): each preflight problem is named; at approval they refuse, at submission they are warnings |
| m09-auto-retry-while-blocked | killed | 22 - D7, D9 (red): a pre-commit hook that fails blocks delivery with its output, the plan stays complete; deliver commit |
| m10-owner-words-in-commit | killed | 16 - D6 (red): another task's unsettled work in the tree makes a send wait; it proceeds after that task settles (accepte |
| m11-owner-words-in-pr-body | killed | 16 - D6 (red): another task's unsettled work in the tree makes a send wait; it proceeds after that task settles (accepte |
| m12-repeat-warning-at-2 | killed | 5 - V2 (red): a check repeated in three tasks is a warning naming it; two tasks, or the guard task alone, are not |
| m13-untracked-not-committed | killed | 8 - D4, D5 (red): mode branch: the branch starts at the local base at the first send; one commit per task with its trail |
| m14-adopt-closed-pr | killed | 39 - D8: only an open pull request of this repository is adopted: a merged one, or one from a fork with the same branch  |
| m15-branch-may-be-base | killed | 2 - D1: delivery is validated, filled in, part of the hash, inherited by an amendment and never set by one; a plan witho |
| m16-no-wait-for-unsettled | killed | 16 - D6 (red): another task's unsettled work in the tree makes a send wait; it proceeds after that task settles (accepte |
| m17-push-skipped | killed | 25 - D8 (red): mode pr: at completion the branch is pushed to the bare origin and one pull request is opened, with the d |
| m18-pr-decision-line-dropped | killed | 4 - D2 (red): the summary carries the owner's delivery decision, one line for the branch and one for leaving the machine |

m00-control is the unmutated tree (must survive).
m04 (no HEAD check at the send gate) survives and is equivalent: the reconcile step called two lines earlier in the same gate makes the same check, and it cannot return early at a send (no run or check is in flight when a send is allowed, and an unapproved plan sends nothing). Kept as a second check.
m01, m03, m05 and m14 survived the first test set; four tests were added (three at the end of tests/v0.10.0.test.ts plus the open-PR test) and they are killed now.
