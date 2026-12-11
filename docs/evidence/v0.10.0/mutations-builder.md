| mutant | what | result | killed by (first test) |
|---|---|---|---|
| M00 | control: no change (must pass) | SURVIVED | - |
| M01 | remove the clean-tree requirement before a send of another task | killed | D6 (red): another task's unsettled work in the tree makes a send wait; it proceeds after that task settles (accepted, committed with the owner's words) |
| M02 | commit work of abandoned tasks (Git writes after abandon, abandoned counted as settled) | killed | D6 (red): a task abandoned with its work in the tree: delivery is blocked with the paths; nothing is committed or discarded |
| M03 | skip trailer adoption after a stop between commit and record | killed | D5 (red): the engine stopping between its commit and its record: the commit is adopted, never made twice |
| M04 | adopt a trailer commit without the engine's intent on record | killed | D5: only the director's own interrupted commit is adopted: not one naming a task it was not committing, nor one of another plan |
| M05 | allow branch == base in the plan field | killed | D1: delivery is validated, filled in, part of the hash, inherited by an amendment and never set by one; a plan without it is stored as before |
| M06 | allow branch == base in preflight | killed | D3 (red): each preflight problem is named; at approval they refuse, at submission they are warnings |
| M07 | drop the secret refusal | killed | D7 (red): a secret-looking file is never committed: unstaged, blocked with its path; committed once it is gone |
| M08 | push before the commits are settled | killed | D8 (red): mode pr: at completion the branch is pushed to the bare origin and one pull request is opened, with the director's report as its body |
| M09 | create a pull request even when one is open for the branch | killed | D8 (red): mode pr: at completion the branch is pushed to the bare origin and one pull request is opened, with the director's report as its body |
| M10 | create a pull request again although one is recorded | killed | delivery (randomized, real repositories): one commit per settled task with only its files, base unmoved, nothing discarded, clean when settled |
| M11 | un-complete the plan when the push fails | killed | D9 (red): a push that fails blocks delivery, never the plan; after the fix deliver pushes once and opens one pull request |
| M12 | treat the engine's own commit as git_changed | killed | D4, D5 (red): mode branch: the branch starts at the local base at the first send; one commit per task with its trailers; an empty task has none; the base never moves |
| M13 | ignore a HEAD moved outside the director | killed | delivery (randomized, real repositories): one commit per settled task with only its files, base unmoved, nothing discarded, clean when settled |
| M14 | ignore a branch switched outside the director | killed | D10 (red): a commit or a branch switch made outside the director between tasks stops the next send; deliver releases it once HEAD is back |
| M15 | deliver --status reconciles (not read-only) | killed | D7, D9 (red): a pre-commit hook that fails blocks delivery with its output, the plan stays complete; deliver commits once the hook passes |
| M16 | V2 threshold 3 -> 2 | killed | V2 (red): a check repeated in three tasks is a warning naming it; two tasks, or the guard task alone, are not |
| M17 | V2 threshold 3 -> 4 | killed | V2 (red): a check repeated in three tasks is a warning naming it; two tasks, or the guard task alone, are not |
| M18 | commit an empty task (allow-empty) | killed | D4, D5 (red): mode branch: the branch starts at the local base at the first send; one commit per task with its trailers; an empty task has none; the base never moves |
| M19 | a blocked delivery is retried by every tick | killed | D7, D9 (red): a pre-commit hook that fails blocks delivery with its output, the plan stays complete; deliver commits once the hook passes |
| M20 | another task's unsettled work stops for the owner instead of waiting | killed | D6 (red): another task's unsettled work in the tree makes a send wait; it proceeds after that task settles (accepted, committed with the owner's words) |
| M21 | preflight ignores a dirty tree | killed | D3 (red): each preflight problem is named; at approval they refuse, at submission they are warnings |
| M22 | preflight ignores a missing identity | killed | D3 (red): each preflight problem is named; at approval they refuse, at submission they are warnings |
| M23 | draft flag ignored | killed | D8: draft:true opens a draft; an open pull request for the branch is adopted, not opened again |
| M24 | owner acceptance words missing from the commit | killed | D6 (red): another task's unsettled work in the tree makes a send wait; it proceeds after that task settles (accepted, committed with the owner's words) |
| M25 | abandoned work not reported | killed | D6 (red): a task abandoned with its work in the tree: delivery is blocked with the paths; nothing is committed or discarded |
| M26 | adopt a trailer commit of another plan | killed | D5: only the director's own interrupted commit is adopted: not one naming a task it was not committing, nor one of another plan |
| M27 | a notice for every block, not once per cause | killed | D7, D9 (red): a pre-commit hook that fails blocks delivery with its output, the plan stays complete; deliver commits once the hook passes |
| M28 | hook that rewrites files not detected | killed | D7: a hook that rewrites files after the commit blocks delivery: what is committed is not all that was verified |
| M29 | commit inside a SQLite transaction (intent, commit and result in one tx) | killed | D5: the commit runs outside any transaction of the record: a hook that needs the record (as the relay or a command would) is not locked out |
| M30 | preflight skipped at approval | killed | D3 (red): each preflight problem is named; at approval they refuse, at submission they are warnings |
| M31 | the coordinator is not told to leave Git alone | killed | D4, D5 (red): mode branch: the branch starts at the local base at the first send; one commit per task with its trailers; an empty task has none; the base never moves |
| M32 | V1: no ms recorded | killed | D8 (red): mode pr: at completion the branch is pushed to the bare origin and one pull request is opened, with the director's report as its body |
| M33 | push failure not blocking (silently recorded as pushed) | killed | D9 (red): a push that fails blocks delivery, never the plan; after the fix deliver pushes once and opens one pull request |
| M34 | the base is checked out and committed on (no branch) | killed | delivery (randomized, real repositories): one commit per settled task with only its files, base unmoved, nothing discarded, clean when settled |
