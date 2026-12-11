# v0.12.5: changed assertions of earlier tests, and changed fixtures

No earlier test was deleted or weakened. Each change below gives the test, what it said before, what it says now, and why. New tests are
in `tests/v0.12.5.test.ts`; new judgements of the gate property and of the crash sweep are added, not changed (listed at the end).

## The lab's remote has a GitHub identity (part A3, Method 3)

Since 0.12.5 a push is allowed only to the one GitHub repository the requests were read in (`git remote get-url --push --all` must give
exactly one URL naming it). The lab's remote was the path of a local bare repository, which names no GitHub repository, so every pull-request
delivery of the lab would now stop `push_destination`. The lab was given an identity with real Git instead of weakening the rule:

- `tests/delivery-lab.ts`, `freshRepo`: the project's remote was the run's bare path; it is now `git@github.com:acme/demo.git`, and the lab's
  ssh (`$GIT_SSH_COMMAND`, `sshScript`) maps that repository to the run's bare repository. The machine's environment configuration
  (`GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_n`, `GIT_CONFIG_VALUE_n`) is removed from the lab's environment, as its global and system files already
  were: in this container it rewrites `git@github.com:` to https, which would send the lab's pushes to the network. The lab's gh refuses a
  `--repo` other than `acme/demo`. New helpers: `forceBranch`, `sideCommit`, `otherRepo`, `setPushUrls`, `remoteDown`, `sshCalls`, `LAB_REMOTE`.
- `tests/v0.10.0.test.ts`, `repo()` (the fixture of that file): after the clone, the remote is set to `LAB_REMOTE` and `$LAB_GH_DIR` to the
  fixture's folder, so the lab's ssh reaches the fixture's own bare repository. The file imports `LAB_REMOTE` from the lab.

## Changed assertions and set-ups

1. `tests/v0.12.4.test.ts`, "A (addendum) (lead): later work after a merge is not pushed over someone else's commit on the branch, nor when
   the remote cannot be read", case `unreadable`. **Before:** the remote was made unreadable with `remote.origin.pushurl` = the bare path and
   `remote.origin.url` = a path that does not exist. **Now:** `L.remoteDown(x.root, true)`: the lab's ssh refuses the connection. **Why:** a
   push URL that differs from the URL is now a stop of its own (`push_destination`), so the old set-up would test the new stop instead of the
   unreadable remote (Method 8 names this test). The assertions are unchanged: no push tried, the world unchanged, `pr_branch`.
2. `tests/v0.12.4.test.ts`, "A (addendum): before the first push the remote branch is read …", case `unreadable`: the same change, the same
   reason; the assertions (no push, `pr_branch`, "git ls-remote origin could not read") unchanged.
3. `tests/v0.12.4.test.ts`, "A (i): without a working gh nothing is pushed …". **Before:** the test made the remote a github.com one with
   `url.BARE.insteadOf https://github.com/acme/demo.git` and `remote set-url origin https://github.com/acme/demo.git`. **Now:** those two
   lines are gone: the lab's remote is a github.com repository already. **Why:** Git applies that `insteadOf` to the push URL too, so the push
   destination was the bare path: `push_destination` at the last step, where gh works again. Every assertion is unchanged.
4. `tests/v0.10.0.test.ts`, "D8 (red): mode pr: at completion the branch is pushed to the bare origin …". **Before:**
   `url.BARE.insteadOf https://github.com/acme/demo.git`. **Now:** `url.LAB_REMOTE.insteadOf https://github.com/acme/demo.git` (LAB_REMOTE is the lab's ssh spelling of the repository)
   (the same repository in the lab's ssh spelling). **Why:** as in 3. The assertions (`--repo acme/demo`, the body, three delivers that read
   only) are unchanged.
5. `tests/v0.10.0.test.ts`, "D8: draft:true opens a draft; an open pull request for the branch is adopted …". **Before:**
   `assert.ok(!c.argv.includes('--repo'), 'not a github.com remote')`. **Now:** the request is created with `--repo acme/demo`. **Why:** the
   fixture's remote is a github.com repository now; a pull-request delivery to a remote that names no GitHub repository stops
   `push_destination` before any write (tested in `tests/v0.12.5.test.ts`, "A (c): a remote that names no GitHub repository").
6. `tests/v0.10.0.test.ts`, "D8: without gh, or with gh not signed in, nothing is pushed …". **Before:** each GitHub URL was mapped to the
   bare path with `url.BARE.insteadOf URL`; the case with no URL kept the fixture's remote (the bare path). **Now:** each URL is mapped to
   `LAB_REMOTE`, and the case with no URL sets the remote to the bare path explicitly (the fixture's remote is now a GitHub one). **Why:** the
   case with no URL is the remote that is not on github.com ("on the remote's page"); the others as in 3. Assertions unchanged.
7. `tests/v0.10.0.test.ts`, "D8 (red): the command line, mode pr: collect pushes and opens …". **Before:** the bare repository was in the
   lab's folder and the remote its path; the report matched `دُفع: نعم؛ طلب الدمج: …`. **Now:** the bare repository is beside `$LAB_GH_DIR`
   (set before `lab()`, whose environment is taken once), the remote is `LAB_REMOTE`; the report matches
   `دُفع: نعم \(عند آخر قراءة YYYY-MM-DD HH:MM UTC\)؛ طلب الدمج: …`; and one assertion is added: the plan-complete notice says when GitHub
   was last read. **Why:** A3 (the identity), and A2 (the report says "pushed" as last read, with the time; the notice too).

## The version (part C)

`tests/news-radar.test.ts`, `tests/phase3.test.ts`, `tests/v0.10.0.test.ts` (the help line `v0\.12\.4` → `v0\.12\.5`);
`tests/publish-clean.test.ts`, `tests/review-0.7.0.test.ts` (the install script's name and `TARGET`); `tests/v0.11.0.test.ts` (the
package version, the help line, the script's name, `TARGET`, its usage line); `tests/v0.11.3.test.ts` (the script's name and `TARGET`, and
`install-0.12.4.sh` added to the scripts that must be gone).

## Added, not changed

- `tests/delivery-crash.test.ts`, the invariants: after the recovery of a complete pull-request plan, `pushed` in the status equals "the far
  side has the head", and the last push on record is the head (a push whose record a stop lost is recorded from the reading).
- `tests/properties.test.ts`, the gate property: two owner actions (the branch forced back one commit or sideways; the push destination
  changed to another repository, two places, another host, the same repository spelled otherwise, or back) and five judgements (no push
  while the remote pushes elsewhere, and nothing ever lands in the other repositories; no push or edit over a head before the last push; a
  proven stop stands word for word through a step that starts with gh not working; after a reading, `pushed` is "the head read is the
  engine's head" and the head read is the far side's). Its closing assertion requires the new actions to have been exercised.

## Second verification by the lead (9 December 2026)

No assertion of an earlier test was changed. Added:

- `tests/delivery-lab.ts`: `GIT_ALLOW_PROTOCOL=file:ssh` for every Git the lab runs (an https remote that no rule rewrites is refused by Git
  before any connection; ssh is the lab's script); the lab's gh gains a fork's request (`forkPr`: `isCrossRepository` true, with the fork's
  own head) and a refused `pr create` (`refuseCreates`: 502, the push before it stands).
- `tests/v0.12.5.test.ts`, eight tests named "(lead)": a stop's sentence and command stored and shown whole with a long path and a long
  branch name; the lab refuses https and its ssh is the script; a binding refused for another reason than an upgrade leaves no empty
  record file; the destination checked on the push after a merge and on a request taken instead of a closed one; a branch read absent
  after a push is pushed again; a fork's request is not a reading of the branch; `gh_unavailable` cleared by a good reading with a task
  open; a delivery record of 0.12.4 read by its last push.
