# Plan for v0.12.4 — one rule for the pull request: prove it, or stop

**The owner's request (8 December 2026):** «yes», in answer to the lead's question whether to write the plan for 0.12.4 on the principle "it stops when it is not sure" and assign Opus, after the owner handed him a fourth independent review (of the 0.12.3 archive, SHA-256 `94771714…1a028920`) and asked «ما رأيك؟» [what is your opinion?].

**Written by the lead. Built by Opus. Verified a second time by the lead, who also packages and rehearses the install.**

## What the review found, and what the lead confirmed

The review confirmed, with its own runs, that every case 0.12.3 set out to fix is fixed. It then showed new ones. The lead read the code for six and found each as described:

| # | What the review showed | Where | Whose fault |
|---|---|---|---|
| R1 | The lookup of a request by branch failed (HTTP 503; a real gh 2.46.0 exits 1 both for "none" and for a failure) while a request to `staging` was open: the engine took the failure for "none", pushed the task's commit into that request's branch, then tried to open a request | `findPr` in `src/delivery.ts`: `if (!r.ok) return null` | PLAN-0.12.3 said a failed lookup is "could not be read"; the builder departed, and the lead accepted the departure in his second verification |
| R2 | A recorded request retargeted to `staging` and merged there before the next reading: the report says "merged", nothing is blocked, and the commit is not in `main` | `judgePr` answers "merged" before it compares the base; `publish` returns on a merged request that holds the head | a gap in PLAN-0.12.3 |
| R3 | `deliver` with a task still open: no reading at all; a closed request is shown as open | `deliveryStep` calls `publish` only when every task is settled | the plan promised a reading at every `deliver`; neither the builder nor the lead tested it with a task open |
| R4 | A delivery blocked `pr_base`, then one failed reading at `deliver`: the block is cleared and `delivery_unblocked` recorded, with the cause still there | a failed reading returns "done" and the step then clears the block | not seen by either |
| R5 | Work verified after a merge, the first reading fails once: the relay exits 0 with the push still owed | `deliveryStatus` hides what is behind when the recorded state is closed or merged, and `bodyRetryPending` follows it | not seen by either |
| R6 | 30 protected files changed: the report names five and says "16 more" (25 remain) | the count is taken from the list already shortened to twenty and a sentence | PLAN-0.12.3 part D asked for the count; the lead did not test it past twenty |
| R7 | During an upgrade: a command whose first write comes before its wait (an older record's migration, then T3) writes after the mark; a command waiting for SQLite's lock passes its check before the wait; a second notice from the same relay is sent after the mark | `checkWrites`: once per process, before `BEGIN IMMEDIATE` | PLAN-0.12.3 part B chose "once, before the first write" |
| R8 | A note reviewed against one file's content, offered again by a task verified by checks alone where the file has other content: the entry takes the new content's hash and stays `reviewed` | `learnMap` | two tests the lead added (0.12.0, 0.12.2) defend exactly this |

**Why this version is shaped differently.** Four reviews found nothing wrong in the core (send, review, verify, commit on the local branch) since 0.12.1. Every serious finding is in two places: what the engine believes about a pull request, and the moments of an upgrade. Each round the lead listed cases and the reviewer found the case beside them. So this version does not add cases. It replaces them with one rule that fails closed, and it removes the paths that act on a belief.

## A — the gate: no outside write without a proof made in the same step

**The rule.** `git push`, `gh pr create` and `gh pr edit` are reached through one function and nowhere else. It allows a write only on a proof read in that same delivery step. Anything it cannot prove is not a guess to act on: nothing is written, and the owner is told what was read.

1. **The reading.** One call lists the open requests whose head is the plan's branch in the plan's repository: `gh pr list --head BRANCH --state open --json url,state,baseRefName,headRefName,headRefOid,isCrossRepository` (exit 0 with an empty list when there is none; any failure is a failure, never "none"). When a request is on record and is not in that list, one more call reads it by its address (`gh pr view URL --json …`) to learn whether it was closed or merged, into which base, and with which head. `gh pr view BRANCH` is no longer used. (Checked by the lead against the published gh manual: `gh pr list` has `--head`, `--state` with `open` as default, and `--json`; `gh pr view` takes a number, a URL or a branch; both give those fields.)
2. **What counts as proof.**
   - *To push and to edit the recorded request:* it is in the list; it is the only open request from the branch; it is of this repository; its base is the plan's base; and its head is a commit the engine's own branch contains (the engine's head or one before it: nothing is on GitHub's side of the branch that the engine does not have). A request from the branch to any other base, a second open request, a head the engine's branch does not contain (someone else pushed to the branch), or a field gh does not give: no proof.
   - *To push and open the first request:* the list was read and is empty, and nothing is on record.
   - *To adopt:* a request in the list that meets every condition above, when nothing is on record, or when the recorded one was read as closed or merged. It is then written to as its own.
3. **Everything else stops, once, with what was read.** The causes stay few and each sentence names the request(s), the base on record, what gh said now, and the way out: `pr_base` (another base, open or merged there), `pr_closed`, `pr_merged` (merged where approved, with verified work after it: that work is pushed only if the list proves no open request receives it, and the engine opens no second request by itself), `pr_branch` (the branch on GitHub holds a commit the engine's branch does not contain, or more than one open request comes from it), `pr_unverified` (a field missing). A merged request is "delivered" in the report only when it was merged into the plan's base and holds every verified commit (its head is the engine's, or contains it by ancestry where the objects are at hand); otherwise the report says into which branch it was merged and that the director cannot call it delivered.
4. **A reading that fails** (gh failed, or its answer cannot be parsed): nothing is written; it is counted and tried again by the existing rule (ten minutes, six tries, at once by `deliver`); **it never clears a block** that stands: the block stays, with "could not be read again at TIME".
5. **`deliver` always reads,** whatever the state of the tasks. With a task still open it writes nothing to GitHub (as today) but the request on record is read, its state updated, and a stop raised now if it is no longer as approved.
6. **The relay stays while anything is owed.** What is owed (a push, a description, a replacement to look for) is computed from the record's commits and text, not from the request's last recorded state; the relay stays for it within the bound, and the report says what is owed and when it is tried next, or that nothing will try by itself.
7. **Without a working gh nothing can be proven, so nothing is pushed.** Today the engine pushes the branch and prints a compare link. From this version it commits locally, stops once (`gh_unavailable`), and gives the owner the two commands (the push and the link), which are then the owner's own act. The summary shown before approval and the warning at submission say this. (The lead looked for a statement by GitHub that a branch which does not exist on the remote can have no open request, which would have allowed the first push without gh, and did not find one. Not built on.)
8. **The design note** has one table: each of the three outside writes, the single function that reaches it, and the proof that function demands. A test fails if any other code path calls `G.push`, `G.createPr` or `G.editPr`.

**Acceptance (red first on an untouched 0.12.3; each test compares the remote branch's SHA and the request's text before and after).** The review's runs: (a) a request to `staging` open, the lookup fails (an empty-handed exit 1 with an error, a 503, an unparsable answer): no push, no create, counted, tried again; (b) the lookup succeeds and is empty: pushed and opened as today; (c) recorded to `main`, retargeted and merged into `staging`: `pr_base`, the report names `staging`, not "delivered"; (d) merged into `main` with the engine's head: delivered, no stop; (e) another commit pushed to the branch by someone else: `pr_branch`, nothing edited; merged into `main` with that commit on top: reported as merged with a commit the director did not verify, and no request for a replacement that would carry nothing; (f) blocked `pr_base`, then a failed reading at `deliver`: still blocked, no `delivery_unblocked`; (g) `deliver` with a task open and the request closed: read, shown closed, stopped or replaced; (h) verified work after a merge, the first reading fails: the relay stays and tries again; then pushes or adopts as the rule allows; (i) gh not installed: nothing pushed, `gh_unavailable`, the two commands shown. And what must stay, from 0.12.3's tests: retargeted while open, a 0.12.1 record, closed with and without a replacement, no base given, the cost (a relay step with nothing owed asks gh nothing).

## B — an upgrade: checked where a write or an outside effect begins

"Once per process" goes. The rule becomes:

1. Outside the record's taking, **every transaction is checked after it has the write lock** (after `BEGIN IMMEDIATE` succeeds, before anything is written), so a wait for SQLite is inside the check.
2. **Before each outside effect outside the record's taking** (each notice to the owner, each batch): checked.
3. **What records an effect that already happened is not refused** (the receipt of a notice already sent): those writes are marked as such in the code and listed in the design note. Nothing may be left sent and unrecorded by the check.
4. A command that needs several transactions outside the record's taking either makes them one transaction, or each is safe alone; the design note says which, for every such command. A write the engine makes on opening an older record (its own migration) is not the command's check.
5. Inside the record's taking nothing changes (a holder finishes).

**Acceptance (red first).** The review's three: a record in the oldest supported shape, the command waits for T3, the mark appears: the later write is refused (exit 3), the record unchanged; a command waiting for SQLite's write lock when the mark appears: refused; a relay that has sent one notice, the mark appears, a second is due: not sent. And: a notice sent before the mark has its receipt recorded after it.

## C — a note is `reviewed` for the content a reviewer saw

An entry keeps `reviewed` only together with the look (content hash, folder) of the task whose review passed. A task verified by its checks alone that offers the same note where the content differs does not move the entry's look and does not count as a confirmation; an event says so. The same content, anywhere: confirmed as today. The guide says in one sentence that the map is one for the project (a rejection removes a note for every worktree); a map per branch is not in this version.

**Acceptance (red first on 0.12.3).** The review's run: SQLite in the feature worktree (reviewed), JSON in the project folder, a checks-only task offers the note there: the entry keeps the SQLite look, and the next executor in the project folder receives it marked as changed.

## D — a count is the count

The number of details not shown is taken from the whole list, and the line points to the command that shows all of them (`./director status --json`). The sentence "and N more" is never shown as if it were a name, and never counted as one. The builder looks at every reader of a list shortened by `listUpTo` for the same mistake.

**Acceptance (red first).** 30 protected files: the report names five and says 25 more; `brief` names twenty and says 10 more; `status --json` has all thirty.

## E — the release

`install-0.12.4.sh` replaces `install-0.12.3.sh`; the seven version-holding test files; the help line; `docs/expertise/engine.json`; the guide (`README.md`): the gate in one paragraph an owner can read, the stops and their exits, what changes without gh, what B covers now, the limits that stay; `docs/DESIGN-0.12.4.md`; the entry in `docs/EXECUTION_LOG.md`.

## Addendum (8 December 2026, the same evening): what the reviewer measured on a real gh, and one condition more

The owner relayed the reviewer's answer to two requests of the lead. The lead has the reviewer's message; the raw captures it names have not reached him yet, so the figures below are the reviewer's report, not the lead's reading.

**Measured with gh 2.46.0 against a local HTTPS server** (the reviewer says the outputs were byte-identical on a second run):

| Command and case | Exit | stdout | stderr |
|---|---|---|---|
| `gh pr list --head BRANCH --state open --json …`, no open request | 0 | `[]` and a newline | empty |
| the same, one open request | 0 | an array of one, `state` is `OPEN` | empty |
| the same, the server answers 503 | 1 | empty (zero bytes) | `HTTP 503: … (https://…/api/graphql)` |
| `gh pr view URL --json …`, a closed request | 0 | `state` is `CLOSED`, `headRefOid` given | empty |
| `gh pr view URL --json …`, a merged request | 0 | `state` is `MERGED`, `headRefOid` given | empty |

So the reading of part A can tell "none" (exit 0, an empty list) from "could not be read" (a non-zero exit), which `gh pr view BRANCH` could not. The lab's gh behaves exactly as this table.

**The head of a merged request.** Not confirmed through gh. By GitHub's REST interface the reviewer read a really merged request whose `head.sha` stayed the request's own head after the merge, with a different `merge_commit_sha`. This agrees with the plan (the request's own head is the test, not ancestry in the base). It stays under "Not verified" until a real gh shows it.

**One condition more for the first push (A2), from the reviewer and accepted by the lead.** An empty list proves that no open request receives the push. It does not prove that the branch on the remote is the engine's to use. Before the first push the engine also reads the remote (`git ls-remote` of the delivery remote for the branch): the branch is absent, or it is at a commit the engine's own branch contains. A reading that fails, or a head the engine's branch does not contain: no push, `pr_branch`.

**The decisive evidence in every test of a failed or unclear reading** is the command log: zero write commands (`git push`, `gh pr create`, `gh pr edit`) in that step. A block recorded afterwards does not make a write that already happened acceptable.

## Not in this version

- A map per branch or worktree.
- An owner's override to push what gh could not verify.
- Opening a second request by itself after a merge.
- The eleventh waiting session and the summary's last fifty non-blocking findings (measured again by the review).
- The recorded news-radar sample in `tests/fixtures` (the owner's decision before the repository is public).
- A live run with T3, a real GitHub and a real gh: the owner's machine.

## Method

1. Each fix red first on an untouched 0.12.3, the logs kept in `docs/evidence/v0.12.4/`. Every delivery test asserts the outside world (the remote branch's SHA, each request's text and base in the lab), not only the record.
2. The lab's gh answers `pr list --head` and can be made to fail in the three ways of A(a); where the lab stood in for a behaviour of gh that the review measured on a real gh (exit 1 for both "none" and a failure of `pr view BRANCH`), the lab is made to behave as measured.
3. The property test gains the gate: over random sequences of owner actions on GitHub (retarget, close, reopen, merge anywhere, a foreign push, a failing gh) interleaved with delivery steps, no push and no edit ever lands on a branch or request that the rule does not allow at that moment. This property, not a list of cases, is the acceptance of part A.
4. Sibling rule and door rule as in 0.12.3, in the design note.
5. Mutants on separate copies, each checked to load: one per condition of the proof (each condition removed in turn), one per stop, one per check of part B moved or removed, and the fixes of C and D taken out.
6. `npm test`, `npm run typecheck`, `npm run test:property`, `npm run test:crash`, full output saved; the crash sweep's counts explained against 0.12.3 (987 single stops, 2461 pairs).
7. The lead verifies a second time, runs his own mutants, re-runs the suites, builds the patches and rehearses the install: from 0.10.2, from 0.12.3, and from 0.12.4 to a copy of itself with the version raised.
