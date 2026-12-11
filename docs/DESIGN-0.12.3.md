# Design 0.12.3 — the fixes from the independent review of 0.12.2

The plan is `docs/PLAN-0.12.3.md` (parts A to E, "Not in this version", Method). This file records what the plan left open, where the build departs from it and why, the two tables the Method asks for (the doors of every outside effect a new check guards, and the functions read beside each one changed), and the audit of `slice(0, N)` that part D asks for. Line numbers are those of 0.12.3.

## A. The pull request is read before it is written to

**The reading.** `readPr` (`src/delivery.ts`) runs `gh pr view URL --json url,state,headRefName,headRefOid,isCrossRepository,baseRefName` and `judgePr` gives one of: `approved` (open, its head this branch of this repository, its base the plan's), `base` (open, base given and another), `closed`, `merged` (with `head`, the commit it was merged at, when gh gives `headRefOid`), `nobase` (open, gh gave no base), `other` (open, but its head is not this branch of this repository: only a record edited by hand can name such a request), `unread` (gh failed, or answered without a state or with something that is not JSON). `findPr` keeps looking by the branch for an open request and judges what it finds the same way (`approved`, `base`, `nobase`); it now takes the plan's base. A failure of the lookup by branch is still "none", as in 0.12.2: gh exits 1 when a branch has no request, and a create over an existing open request is refused by GitHub (`pr_failed`).

**Where it is read.** In `publish` (`src/director.ts`), the only function that runs `gh pr edit`, `gh pr create` or `git push`:

- *A request on record.* Something is owed when a push is owed (`rec.push.head !== rec.head`) or the description is behind (`bodyHash`), except for a merged request that holds the branch's head (`pr.mergedHead === rec.head`). A relay step reads only when something is owed and due (never refused, or fewer than six tries of this text and the interval passed); with nothing owed it returns before any gh call. An explicit `deliver` (`retry`) reads whatever is owed. The 0.12.2 lookup `if(retry&&rec.pr?.url&&rec.pr.base===undefined)` is gone: a record from 0.12.1 or earlier has no `bodyHash`, so its first step owes the description and reads first.
- *No request on record, gh ready.* The open request of the branch is looked for (`findPr`) *before the push*, because a push to the branch writes into any request from it (R1's mechanism). `approved`: adopted, then pushed to and described. `base`: `pr_base`. `nobase`: `pr_unverified`. None: push, then `gh pr create`.
- *gh not ready* (not found, or not signed in): the branch is pushed and the owner gets the compare link, as before. Nothing can be read; see "limits".

**What the engine does with what it read** (the plan's item 4):

| Read | Write | Record | Owner |
|---|---|---|---|
| approved | push if owed, then the description if behind | `state: OPEN`, `base`, `readAt` (one write after every successful reading) | delivery line shows "open as last read" |
| base | none | the base read is kept as `pr.base` | `pr_base`, naming the request, the plan's base and the request's (`prBaseProblem`), with the exits |
| nobase | none | — | `pr_unverified` (`prUnverifiedProblem`): this gh does not report the base; exit: a current gh |
| other | none | — | `pr_unverified` (`prOtherProblem`) |
| closed | never | `state: CLOSED` | an open request from the branch to the base is adopted in its place (event `delivery_pr_replaced` names both; `pr.replaced` keeps the old one), pushed to and described; none: `pr_closed` (`prClosedProblem`): reopen it, or open one from the branch to the base, then `deliver` |
| merged, holds the head | none | `state: MERGED`, `mergedHead` | not blocked; the report says merged |
| merged, later work | never to it | `state: MERGED`, `mergedHead` | an open replacement adopted as for closed; none: the later work is **pushed to the branch** and delivery is blocked `pr_merged` (`prMergedProblem`) |
| unread | none | `pr.unread {at, why}`; when something was owed, a try of this text is counted with the description's counters (`bodyFailedHash`, `bodyTries`, `bodyTriedAt`) and `bodyUnread: true` | not a block; the report line says the request could not be read; the event `delivery_pr_not_read` once per text |

**"Could not be read" shares the description's bound.** An unread reading with something owed counts as a refused try of the text owed: the same interval (`BODY_RETRY_MS`), the same six tries (`BODY_TRIES_MAX`), at once by `deliver`. `bodyRetryPending()` reads `deliveryStatus().prBodyBehind`, so the relay stays for exactly those tries and no more, and the report promises a next try only while a relay runs and fewer than six were made (the 0.12.2 rule, unchanged). The only text the counters can be keyed to is the description owed; a push owed always comes with a description owed (a new head is a new commit on record, and every commit is named in the description), so a push is never owed with no text to count it against. An unread reading with nothing owed (an explicit `deliver` only) is kept in `pr.unread` and said in the report, and counts nothing.

**What the owner sees.** `deliveryStatus` gains `prState` (`open`, `closed`, `merged`; null until the request was first read), `prReadAt`, `prUnread` and `prReplaced`; `prBodyBehind` gains `unread`, and is absent for a closed or merged request (nothing is written to it again). The report's delivery line and the owner's plan-complete notice name the request with its state as last read. `pr.url` is always the request now the plan's: a replacement takes its place, and the closed one is listed only as replaced. A merged request ends `bodyRetryPending`: a merged request is never written to.

**Merged: one departure.** The plan says, for a merged request with later work and no replacement, "blocked `pr_merged`, saying that the later work is committed on the branch". The build also pushes that work to the branch before it blocks. Without the push the owner's first exit (open a request from the branch to the base) does not work: every commit on the remote branch is in the base already, and GitHub refuses a request with nothing to compare. The push writes nothing to the merged request (GitHub does not change a merged request), it is never forced, and it goes to the plan's own branch, which the approval already covers. Nothing is pushed for a closed request: there the exits work without it (a reopened request syncs, and a new one has the commits already pushed), and "nothing written" is kept literally.

**Crash safety.** Every write to a request is preceded, in the same step, by a reading; a stop between the reading and the write leaves nothing written, and the next step reads again. The adoption of a replacement is one write (`pr.url` replaced, the old one in `replaced`); a stop before it leaves the closed request on record, the next step reads it closed again and finds the same replacement; a stop after it leaves the replacement on record with no `bodyHash`, so the next step reads it and describes it. `gh pr create` is reached only with no request on record and none found open, so a stop can never lead to a second request: an open one is found by the branch first, and GitHub refuses a second open request for the same head. A stop after the push of later work and before the `pr_merged` block leaves `state: MERGED` with `mergedHead` not the head, so the next step reads again and blocks. The crash sweep gains two scenarios that pass through these points (h: closed with a replacement; i: merged, `pr_merged`, the owner opens one, `deliver` adopts it), and a check of every scenario that no request was written to after it stopped being open.

**Cost.** A relay step with nothing to write calls no gh (a test counts the calls); a write is preceded by one reading; every `deliver` makes one reading. A replacement adds one lookup by branch. 0.12.2 already called `git config` (`remoteUrl`) at every step of a complete plan; that is local and unchanged.

### The doors (Method 3, plan A6): every path to an outside write, and the check before it

| Outside effect | Function | Callers (path to it) | Check that precedes it |
|---|---|---|---|
| `gh pr edit` | `G.editPr`, only from `describe()` in `publish` | (1) request on record read `approved` → `push()` → `describe()` | `readPr` of the recorded URL in the same step |
| | | (2) no request on record, gh ready, `findPr` finds an open request → adopted → `push()` → `describe()` | `findPr` (judged against the plan's base) in the same step |
| | | (3) request on record read `closed` or `merged` with later work → `findPr` finds a replacement → adopted → `push()` → `describe()` | `readPr` (the recorded one) and `findPr` (the replacement), in the same step |
| `gh pr create` | `G.createPr`, only in `publish` | no request on record, gh ready, `findPr` found none open | `findPr` in the same step; never after a closed or merged request is on record (those paths end in a block) |
| `git push` | `G.push`, only from `push()` in `publish` | (a) gh not ready: pushed, compare link | none possible: gh cannot read. Listed under limits |
| | | (b) no request on record, gh ready | `findPr` before the push (moved before it in 0.12.3) |
| | | (c) request on record read `approved` | `readPr` |
| | | (d) replacement adopted (from closed or merged) | `readPr` and `findPr` |
| | | (e) merged with later work, no replacement: pushed, then `pr_merged` | `readPr` (merged: nothing is written to it) and `findPr` (none open) |

`publish` itself is reached only from `deliveryStep`, whose callers are `step` (the relay's `tick`), `runChecks`, `deliveryGate` (inside a send) and `deliver`, all inside `lease()`. Because the check is inside `publish`, every caller passes through it; no other function in `src/` calls `G.editPr`, `G.createPr` or `G.push` (searched).

## B. A command that waited does not write during an upgrade

**Where the mark is read.** `upgradingMark()` (with `UPGRADING_MAX_MS`) moved from `src/cli.ts` to `src/director.ts`, with `upgradeSentence` and `checkUpgrade(mark, disk)`: the mark first, then the version, throwing `Upgraded` and changing nothing. The CLI still checks the mark at the start of every command but `help`, before any record is opened (0.12.2).

**Before the first write.** `Director.checkWrites()` runs `checkUpgrade` with the instance's `upgradeMark` and `diskVersion` (both replaceable by tests) once per process: at the first `tx()` or the first `put()` outside a transaction, and before a new record file is created (in the constructor, before its folder or file exists). Every write to the record goes through `put` or `tx` (the lease row's own writes and `unmap`, the other two, are inside `lease()` and inside a transaction), so the check precedes the first write of every command by construction, not by a list that a new command could miss.

**Not in the middle of work.** Inside `lease()` (`holding`) no check is made: a process that took the record for work finishes what it began (a dispatch that holds the record when the mark appears sends and records its send, which a test shows). A check at every transaction would refuse the write that records a send already made, which is an unrecorded send; and checking once per command, not per write, means a command with several transactions (for example `setHome` and then the command's own write) is not left half done by a mark that appears between them. The install's holder (`preinstall-check.mjs --hold`) refuses to hold while a live process holds a record, as before.

**`lease()`** runs `upgradeCheck()` (mark, then version) inside the transaction that would take the record, at every try (the wait for a busy record included).

**Exit 3, one sentence, on every path:** the start of a command (`upgradeSentence`), the first write and the taking of the record (`Upgraded`, caught by `main().catch`, which now exits 3 for it and 1 for anything else; 0.12.2 exited 1 at the lease), and the relay (`watch` breaks with exit 3, at a tick and in `tellOwner`).

**Every command that writes outside the record's taking (plan B5), and where its check sits:**

| Command | Its writes | Check |
|---|---|---|
| `adopt` | creates the record after waiting for T3 | `checkUpgrade()` right before `mkdirSync(instance)` and again in the `Director` constructor before the file exists (the `:memory:` probe writes nothing durable and is not checked) |
| `init` | creates the record after reading T3 | the `Director` constructor |
| `new`, `refresh` | write the manager folder (not a record) | `checkUpgrade()` right before `scaffold` / `furnish`; neither waits on anything |
| any command on a record with no home on file | `setHome` + `home_recorded` at the start | `put` → `checkWrites()` (it is then that command's first write) |
| `plan`, `amend`, `approve` (after the preflight's fetch and gh), `accept`, `abandon`, `pause`, `resume`, `revoke`, `retry`, `team`, `notify`, `map --forget`, `rehome`, `session-add` (after reading T3), `session-retire`, `session-sync` (after reading T3), `manager` (after reading T3) | one or more transactions | the first `tx()` → `checkWrites()` |
| `watch` (the relay) | `tick` under `lease()`; `tellOwner` marks notices; `relay_error`, `owner_notify_failed` events | the lease at every tick; `tellOwner` calls `checkWrites()` before the first notice is sent, so a notice is never sent and left unrecorded; the events pass `put` → `checkWrites()` |
| `dispatch`, `verify`, `checks`, `collect`, `tick`, `resolve`, `deliver` | everything inside `lease()` (sends, checks, delivery's Git and gh) | the lease, at every try to take the record |
| `status`, `report`, `brief`, `plan-show`, `guard-task`, `deliver --status`, `map`, `skill list`, `skill check`, `help` | none (read-only record, or no record) | the start check only (`help`: none) |

**What it costs.** One check per process that writes: two small reads (`.upgrading`, usually absent, and `package.json`), measured in the suite's time (see the execution log). The relay checks at every lease, as 0.12.2 did for the version, plus the mark's one read.

**What B does not cover.** The version check of 0.12.2 and this check are code of the version that runs: an upgrade *to* 0.12.3 from 0.12.2 is protected by 0.12.2's checks (the start of a command and the version at the lease), not by this one. A write by a process that held the record when the mark appeared happens during the install by design (above).

## C. The map compares content where it has no earlier look

`mapLook(dir, e, root)`: "same size and same modification time" stands for "the same content" only when `dir` is the folder the entry's look was taken in (`e.learnedIn`, the root otherwise). In any other folder the content is hashed (within `MAP_HASH_MAX`; beyond it the answer is `unknown`, as in 0.12.2). `mapForSend` and `mapLookAny` pass the root. An entry sent to its own folder is not hashed at every send (the fast path stays where it is true); an entry sent to another folder is hashed at that send, which happens only with authorized worktrees.

## D. Every rejection of a note that was shown is applied

`judgeMap` walks the whole `mapWrong` list and applies each valid item (an id and a reason) whose id was in what that review was shown (`a.map`); each shown id once. The bound is what was shown. Items not applied are counted in one event, `map_wrong_not_applied` (`notShown`: an id not shown or named twice; `malformed`: no id or no reason). The report line of a task that shows five details now ends with the count of the others and `./director brief --task ID`, which prints them all.

### The `slice(0, N)` audit (part D)

Searched: every `slice(0` in `src/` (88 occurrences on 79 lines). The ones that cut a *list*, as opposed to one text, a hash or an id:

| Where | List | Now |
|---|---|---|
| `judgeMap` (`src/director.ts`) | a reviewer's `mapWrong` | **fixed**: applied whole up to what was shown; the rest counted in an event |
| report task line (`src/cli.ts:227`) | a task's details | **fixed**: "، وN أخرى ← ./director brief --task ID" |
| `upTo`, `listUpTo` (`:139`, `:141`) | helpers | say how many more |
| `executorResponses` (`:422`) | answers to findings past 20 | said (0.12.2) |
| `reviewFindings` (`:460`) | findings past 50 | blocking ones first, said (0.12.2) |
| subagents (`:499`), kids (`:1101`), `t3.ts:200`, `:206`, `:280` | sub-agent sessions | past 200 malformed, past 40 held and said (`KID_CAP`) |
| writers' reasons (`:1142`) | a settlement's reasons, kept as history | the decision is not cut |
| questions (`:1182`), `askingIn` (`:1195`) | sessions with an open question, where the owner is told to answer | **left**: the plan lists the eleventh session's question under "Not in this version" |
| `learned` (`:1324`) | a report's offers past 50 | said in `map_offer_dropped` |
| `learnMap` offers (`:1342`) | at most 5, cut at collect already | bounded before |
| map bound (`:1352`) | entries past 300 | each removal has an event |
| worker's `files` (`:1407`) | the files a report names, past 500 | **left, said here**: a 501st named file is then counted as "unreported"; it is a note in `report_mismatch`, never a stop |
| `unreported`, `notChanged` (`:1409`), protected paths in an event (`:1427`) | paths | the counts are beside them; `protectedChanged` keeps all |
| delivery block detail (`:1736`, `:1738`, `:1742`) | detail lines | callers pass at most 22; the event keeps the first five and `blocked.detail` 25 |
| dirty paths in the preflight (`src/delivery.ts:123`) | paths | the count and ", …" are said |
| `cli.ts:453` | unread sub-agents in `resolve` | counted |

Every other `slice(0` shortens one text (a message, a reason, a note, a title), makes the short form of a hash or an id whose whole form is on record, or is the helpers themselves.

## The functions read beside each one changed (Method 2)

| Changed | Read beside it | Found |
|---|---|---|
| `publish` | `deliveryGate`, `commitTask`, the commit adoption in `deliveryStep` | Not affected: they write to the plan's own branch in the local repository (switch, add, commit), which no request reads until a push, and the push is in `publish`. |
| `findPr` | `readPr` (new) | Fixed together: both judge with `judgePr`; `findPr` now takes the plan's base and no longer adopts a request whose base gh does not give. |
| `prBaseProblem` | the three new sentences | The same shape: what was read, what the director does not do, the exits, then `./director deliver`. |
| `deliveryStatus` | `deliveredText` (the owner's notice), `deliveryLines` (the report), `bodyRetryPending` | The first two show the state as last read; `bodyRetryPending` reads `prBodyBehind`, which now has nothing for a closed or merged request. |
| `lease` | `checkWrites` (new), `tx`, `put`; `preinstall-check.mjs`'s holder | The holder writes the same row and refuses a live holder; not affected. `tx` and `put` carry the first-write check. |
| `upgradingMark` (moved) | `relayPid` | `relayPid` reads the relay's pid file for the same user and has no reason to treat a permission error as alive; not affected. |
| `tellOwner` | `deliverNotifications` (the manager's wake-ups) | Not affected: it runs inside `tick`, under the lease. |
| `mapLook` | `mapLookAny`, `mapForSend`, `mapStat`, `skillDrift`, `remember`/`drift` | `mapLookAny` and `mapForSend` pass the root; `mapStat` only says where a path is; `skillDrift` hashes the whole file each time and has no fast path; the manifests compare full fingerprints. |
| `judgeMap` | `mapOffers`, `learnMap`, `forgetMap` | `mapOffers` reads at most 50 items of `learned` and says how many it did not read; `learnMap` is bounded at collect; `forgetMap` removes one entry by id. Not affected. |
| the report's task line | the owner's notice (`ownerText`), `collect`'s `needsOwner` | The notice shows the first detail and names the exit (a phone line); `collect` prints the details whole. |

## Limits that stay

- With gh not found or not signed in, the branch is pushed and the owner gets a compare link: nothing can be read, so a request someone opened from the branch to another base receives the push. The owner opened it, or can see it from the compare link.
- Between the reading and the write (a fraction of a second) the owner can still retarget or close the request; the next reading sees it.
- A gh that does not give `headRefOid`: a merged request is taken to hold the head when everything committed was pushed when it was first read merged; that answer is kept at later readings, so later work the engine pushes is never taken as merged.
- The engine does not open a new request by itself after a merge or over a closed one (plan, "Not in this version").
- Not run here: a real GitHub and a real gh (the lab's stand-in serves the fields as the current gh documents them; a gh without `baseRefName` was simulated).
