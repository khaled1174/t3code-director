# Design 0.12.4 — one rule for the pull request: prove it, or stop

The plan is `docs/PLAN-0.12.4.md` (R1 to R8, parts A to E, the lead's addendum of the same evening, "Not in this version", Method). This
file records how the build meets it, what the plan left open, the departures and questions, the door table and the table of part B, and the
functions read beside each one changed. Line numbers are not given: the names are the anchors.

## A. The gate: no outside write without a proof read in the same step

**One reading, one judgement, one door.** Everything the engine writes to GitHub goes through `Director.publish` (`src/director.ts`), in
three stages, in one delivery step:

1. *Read.* `G.listOpenPrs` runs `gh pr list --head BRANCH --state open --json url,state,baseRefName,headRefName,headRefOid,isCrossRepository`
   (`src/delivery.ts`). "None" is exit 0 with an empty JSON array; a non-zero exit, or stdout that is not a JSON array of objects, is "could
   not be read". The decision is made by the exit status and the parse, never by gh's error text (the lead's addendum: gh 2.46.0 gives exit 1
   with empty stdout and `HTTP 503: …` on stderr). When a request is on record and is not in the list, `G.viewPr` reads it by its address
   (`gh pr view URL --json …`). When the list is empty and something may be pushed (the first push; later work after a merge), `G.remoteTip`
   reads the branch on the remote (`git ls-remote --heads REMOTE refs/heads/BRANCH`; the addendum's condition). `gh pr view BRANCH` is no longer
   used anywhere (`findPr` and `readPr` are gone).
2. *Judge.* `G.judge` is pure: it sees only what this step read, and two questions about local Git objects (`contains`: the engine's branch
   contains a commit; `holds`: a commit contains the engine's head), both `git merge-base --is-ancestor`, false when the object is not at hand.
   No fetch is made to answer them: a commit that is not here is "not proven". (The preflight's `git fetch REMOTE BASE`, at approval and the
   first send, is unchanged; the gate adds no fetch.) It returns one of six answers:

   | Answer | When | Allows |
   |---|---|---|
   | `create` | nothing on record; the list read and empty; the remote branch absent or at a commit the engine's branch contains | push, then `gh pr create` |
   | `write` | the recorded request is in the list; it is the only one; of this repository, from the branch; its base is the plan's; its head is contained by the engine's branch | push to the branch, `gh pr edit` of that request |
   | `adopt` | a listed request meets every condition of `write`, and nothing is on record, or the recorded one was read closed or merged | record it as the plan's, then push and edit as `write` |
   | `delivered` | the recorded request was read merged into the plan's base, and its head is the engine's head or contains it | nothing to write |
   | `merged` | merged into the plan's base, its head is before the engine's head (verified work after it), the list empty, the remote branch absent or contained | push, then stop `pr_merged` |
   | `stop` | anything else | nothing |

3. *Write.* `Director.door` is the only caller of `G.push`, `G.createPr` and `G.editPr` in `src/`, and it refuses any call whose judgement of
   this step does not allow that write (`push`: create, write, adopt, merged; `create`: create; `edit`: write, adopt). A test reads the
   sources and fails if any other code path calls them (`tests/v0.12.4.test.ts`, "G.push, G.createPr and G.editPr are called from one
   function").

### The door table (Method 5)

| Outside write | The one function that reaches it | The proof it demands, read in the same step |
|---|---|---|
| `git push` | `Director.door(…, 'push')` | `create` (list empty, remote branch absent or contained), `write`/`adopt` (one open request of this repository from the branch, to the plan's base, its head contained), or `merged` (merged into the base, head before the engine's, list empty, remote branch absent or contained) |
| `gh pr create` | `Director.door(…, 'create')` | `create`: nothing on record, the list read and empty, the remote branch absent or contained |
| `gh pr edit` | `Director.door(…, 'edit')` | `write` or `adopt` (as for the push) |

`publish` is reached only from `deliveryStep`, whose callers are the relay's `step`, `runChecks`, `deliveryGate` (inside a send) and
`deliver`, all inside `lease()`.

### The stops

Each sentence names the request(s) and what gh said now (state, base, head), the base on record, and the way out; then `./director deliver`.

| Cause | When | Way out |
|---|---|---|
| `pr_base` | an open request from the branch targets another base; or the recorded one was merged into another base (the report says into which, and "not delivered") | change its base back, close it, or approve a plan for that base; after a merge elsewhere, open a request to the plan's base (adopted) |
| `pr_closed` | the recorded request was closed and no open request from the branch to the base exists | reopen it, or open one (adopted) |
| `pr_merged` | merged into the base with verified work after it; that work was pushed (the list proved no open request receives it) | open a request from the branch to the base (adopted); the engine opens no second request by itself |
| `pr_branch` | a request's head (or the merged head, or the remote branch) is a commit the engine's branch does not contain or does not have here; more than one open request from the branch; a listed request from another repository or another head name; `git ls-remote` failed | the owner's own act (put the branch back, close the extra requests, fetch the merged commit), or abandon |
| `pr_unverified` | gh did not give a field (any of the six), or the recorded request is open but not listed, or a state the engine does not know | a current gh, or check the record |
| `gh_unavailable` | gh not found (at once); or the reading failed and `gh auth status` fails, at `deliver` or when the relay's tries are used up | the two commands in the detail (the push, the compare link), then the owner's own act; or install and sign in gh |

### A reading that fails

Nothing is written in that step (the command log of the tests has no `git push`, `gh pr create` or `gh pr edit`). When something is owed it
counts as a try of the text owed, with 0.12.3's counters (`bodyFailedHash`, `bodyTries`, `bodyTriedAt`, `bodyUnread`), the same interval
(ten minutes), the same six tries, at once by `deliver`; `delivery_pr_not_read` once per text. It never clears a block: `publish` returns
`'unread'`, and `deliveryStep` clears a block only after `'done'`; a standing block gets `unreadAt`, shown in the report ("could not be read
again at TIME") and removed by the next good reading of the same stop. The owner is not told again.

### What is owed, and the relay

`Director.owed(rec, hash)` computes what the record owes GitHub from its commits and text: a push (the head is not the one pushed), a request
(none on record), a description (the text on record is not the text now). Nothing is owed only when the recorded request was read merged into
the base holding this very head (`pr.holds === rec.head`), never from the request's last state alone (R5). `bodyRetryPending` (the relay stays)
holds while something is owed, nothing is blocked, and fewer than six tries of this text failed. `deliveryStatus` gains `owed` (with `tries`
and `nextTry`), `prMergedInto`, `prDelivered` and `prForeign`; `prUnread` shows whether or not a request is on record; `prBodyBehind` is no
longer hidden for a merged or closed request while something is owed. The report says what is owed and when it is tried next, or that nothing
will try by itself; beside a standing block it promises nothing.

### `deliver` always reads

With every task settled, `deliver` runs the gate (`retry`). With a task still open (R3), `deliveryStep` calls `publish(cwd, true, true)`
(*observe*) before it looks at runs in flight: the list (and the recorded request by its address when not listed) is read and recorded;
a replacement is adopted (a record write only); a stop is raised now; nothing is written to GitHub, the remote branch is not read, and a
missing gh is a failed reading, not a stop (a missing gh must not hold the plan's sends before it is complete; it is a stop when the plan is
complete and something is owed). A merged request with later work is recorded, not stopped, until the plan is complete (the stop's way out,
a new request from the branch, needs the work pushed first, which only a complete plan does).

### Without gh

Nothing is pushed: the work is committed on the branch here and delivery stops once, `gh_unavailable`, with the push command
(`git -C PROJECT push -u REMOTE refs/heads/BRANCH:refs/heads/BRANCH`) and the compare link (or "the remote's page"), which are then the owner's
own act. The preflight's warning (at submission and approval) and the summary shown before approval say so. When gh works again, `deliver`
proves the list empty and the remote branch absent or contained (also after the owner pushed it), pushes and opens.

### The cost

A relay step with nothing owed asks gh nothing (and runs no `ls-remote`). A step that writes makes one `pr list`, plus one `pr view` only when
the recorded request is not in the list, plus one `git ls-remote` only when the list is empty and something may be pushed. A failed reading
adds one `gh auth status`. `deliver` always reads (one `pr list`, the `pr view` as above).

### Crash safety

Every write is preceded, in the same step, by its reading; a stop between the reading and the write leaves nothing written and the next
step reads again. A stop between a write and its record: after a push, the next step reads, the remote branch is at the engine's head
(contained) and the push is a no-op; after `gh pr create`, the next step lists the new request (one, of this repository, to the base, its
head the engine's) and adopts it, so no second request is created (GitHub would also refuse one). The adoption is one record write. Crash
scenario j (new) stops at every point of a run whose first reading fails, and every (first, second) pair after an outside action; the other
scenarios already pass through every point between a reading and a write and between a write and its record (each point is a stop).

### Limits that stay

- Between the reading and the write (a fraction of a second) the owner can still retarget, close or push; the next reading sees it.
- Changed at the second verification (the lead): a gh that is there and fails is not a stop at a relay step. It is a failed reading, counted
  and tried again; the stop `gh_unavailable` comes when the tries of that text are used up and `gh auth status` still fails, or at once at
  `deliver`. A gh that is not found stops at once. As built first, one failure of `gh auth status` (which asks the network) stopped the
  delivery, so a network down for a minute at the end of a plan called the owner for nothing.
- A commit not at hand here (a merged head after a foreign push) is not fetched by the engine; the stop asks the owner to fetch.
- The merged request's head as a real gh gives it is not confirmed (the addendum: by GitHub's REST interface a merged request kept its own
  head); the rule uses the request's own head, as the plan says.

## Departures and questions (A)

1. **A listed request from another repository (a fork) or with another head name** stops `pr_branch`; 0.12.3 ignored it (treated as
   "none") and opened a request. The plan's proof says "of this repository"; for the first request it says "the list was read and is empty".
   A fork's request of the same branch name in the list is not "empty", so the build stops (the direction that writes less). Question: should
   a cross-repository entry be ignored for the *first* push only?
   *(The lead's answer: keep the stop. A push to the plan's branch does not write into a fork's request, so this is stricter than needed; it is kept because it writes less, and the guide lists it as a limit.)*
2. **gh missing or not signed in, while a task is still open** (deliver in observe): a failed reading, shown, not a stop. A stop then would
   hold every send of the plan for a GitHub matter that cannot affect the work until the plan completes. When complete: `gh_unavailable`.
3. **Not signed in** is told from a failure by `gh auth status` after the list failed (one extra call, only on failure). A network failure
   that also fails `gh auth status` therefore stops `gh_unavailable` rather than counting a try; both write nothing. *(The lead's answer, built
   at the second verification: at a relay step this is a counted try, and the stop comes only when the tries are used up or at `deliver`.)*
4. **The addendum's remote reading** is applied before every push no open request proves: the first push and the push of later work after a
   merge (`merged`), not only the first (the direction that writes less). A failed `ls-remote` is `pr_branch`, as the addendum says.
5. **A merged request with later work while a task is open** is recorded, not stopped (above). The stop comes at completion.
6. **The merged head not given by gh** (a field missing) is `pr_unverified`; 0.12.3 assumed it held the head when everything had been pushed.
   A test of 0.12.3 changed for it (`docs/evidence/v0.12.4/test-changes.md`).

## B. An upgrade: checked where a write or an outside effect begins

- **Every transaction outside the record's taking** is checked after `BEGIN IMMEDIATE` succeeds, before anything is written (`tx`), so a wait
  for SQLite's lock, for T3, for gh or for a fetch is always before the check. A single write outside a transaction is made a transaction of
  its own (`put`). "Once per process" (`writesChecked`) is gone.
- **Before each outside effect outside the taking:** `tellOwner` checks before each notice (0.12.3: before the first only).
- **Receipts are not refused:** `Director.receipt` (a transaction with the gate off) records an effect already made; its one use is
  `markOwnerNotified` (the notice was sent, or tried, before it). Nothing may be left sent and unrecorded.
- **Inside `lease()` nothing changes:** a holder finishes; the lease checks the mark and the version at every try, as in 0.12.3.
- **A new record** (adopt, init) is made by `createRecord`: the binding and the home in one transaction; refused, the file just begun is
  removed, with the folder the command made.

### Commands that write outside the record's taking (Method 5, part B)

| Command | Its writes | Shape |
|---|---|---|
| `adopt`, `init` | the new record: binding and home | one transaction (`bind(…, {home})`); refused, the file and the folder it made are removed; checked before the file exists too |
| any command on a record with no home on file (made before 0.6.1) | the engine's migration: home and `home_recorded` | one transaction, checked like any other; safe alone (the command's own writes are checked again at their own transactions) |
| `plan`, `amend`, `approve`, `accept`, `abandon`, `pause`, `resume`, `revoke`, `retry`, `team`, `notify`, `map --forget`, `rehome`, `session-add`, `session-retire`, `session-sync`, `manager` | each command's change and its event | one transaction each (checked after the lock) |
| `approve` | the preflight's `git fetch` (an effect in the project, not a record), then the approval | the fetch needs no record; the approval is one transaction, checked after the lock; refused, nothing is approved |
| `watch` (the relay) | `tick` under `lease()`; per owner notice: the check, the send, its receipt; `relay_error`, `owner_notify_failed` | the lease as before; each notice is checked before it is sent and its receipt is a receipt (never refused); the events are transactions of their own, each safe alone |
| `dispatch`, `verify`, `checks`, `collect`, `tick`, `resolve`, `deliver` | everything inside `lease()` | the lease, at every try |

## C. A note is `reviewed` for the content a reviewer saw

`learnMap`: when the entry is `reviewed` and the offer comes from a task verified by its checks alone, and the content differs (another kind,
another hash, or a file that cannot be hashed), the entry is left as it is (its look, its count) and the offer is listed in `map_learned`'s
`notConfirmed` and in a `map_offer_not_confirmed` event. The same content anywhere is confirmed as before (0.12.0's "A1 (lead)" stays green;
0.12.2's "C1 (lead)" confirms through a reviewed task and stays green). Nothing more is hashed at a send than in 0.12.3: the hash compared is the
one `learnMap` already takes. The map is one for the project: a rejection removes a note for every worktree (said in the guide).

## D. A count is the count

`splitMore(list)` reads back a list shortened by `listUpTo`: its names, and the number left out, taken from the whole list when it was cut.
The closing "and N more" is never shown as a name nor counted as one. Readers fixed: the report's task line (five names and the rest, pointing
to `./director status --json` where the whole list is kept, `protectedChanged`, else to `./director brief --task ID`), `brief` (`detail` names
only, `detailMore`, `detailAll`; `changedFiles` names only, `changedFilesMore`), `collect`'s owner alert (`detail`, `detailMore`), `resolve`'s
line of unread sub-agents. Readers that show only the first detail (the owner's notice) or pass the list whole as JSON (`status --json`,
`deliver --status`'s `tree.changed`, a task's `detail` in the record) are not counting and are left.

**Question.** For a source drift the whole list of changed paths is not kept anywhere (only twenty and the count), so the line points to
`brief`, which names twenty and says how many more; the plan's pointer `./director status --json` would not show them all there.

## The functions read beside each one changed (Method 4)

| Changed | Read beside it | Found |
|---|---|---|
| `publish` | `deliveryGate`, `commitTask`, the commit adoption in `deliveryStep` | Not affected: local Git only (switch, add, commit); nothing reaches GitHub but through `door`. |
| `judge` (new), `listOpenPrs`, `viewPr`, `remoteTip` | `findPr`, `readPr`, `judgePr` (removed) | Replaced; no caller is left. |
| `deliveryStep` | `deliveryRelease`, `deliveryBlock` | A block clears only after `'done'`; `deliveryBlock` drops `unreadAt` when the same stop is read again. |
| `owed`, `bodyRetryPending`, `deliveryStatus` | `deliveredText`, `deliveryLines` (`src/cli.ts`) | Both show the merged base and "delivered or not"; the report shows what is owed whatever the request's state. |
| `tx`, `put`, `checkWrites` | `lease`, `receipt`, the constructor, `preinstall-check.mjs`'s holder | The lease's own transaction keeps its gate off and checks inside; the holder is not affected. |
| `tellOwner` | `deliverNotifications` (inside the lease) | Not affected. |
| `learnMap` | `judgeMap`, `forgetMap`, `mapLook` | Not affected: they remove entries or read them; the look is only ever written by `learnMap`. |
| the report's task line | `brief`, `collect`, `resolve`, the owner's notice, `status --json` | Fixed or left, as in D. |
