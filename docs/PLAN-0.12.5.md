# Plan for v0.12.5 — the engine decides and speaks from what it read, not from what it remembers

**The owner's request (9 December 2026):** «نعم» [yes], in answer to the lead's question whether to write the plan for 0.12.5 and assign Opus, after the owner handed him a fifth independent review (of the 0.12.4 archive, SHA-256 `3e7b3df3…7b41c38c`) and asked «ما رأيك» [what is your opinion].

**Written by the lead. Built by Opus. Verified a second time by the lead, who also packages and rehearses the install.**

## What the review found, and what the lead confirmed

For the first time the review observed no write without a proof: in every test of a failed or unclear reading the command log held zero write commands, and a real gh 2.46.0 was driven through the engine's own path (list, a 503, then the push and the request). It repeated the suite, the properties (720 sequences), the crash sweep (1121 and 2871) and the install on Bash 3.2 with the same results as the lead. Its verdict: keep pull-request delivery under supervision. Accepted, for this one more round.

What it found is of one kind: the engine reads the truth and then decides or speaks from its record.

| # | What the review showed | Where | Whose fault |
|---|---|---|---|
| R1 | After T1 and T2 were pushed, the remote branch was moved back to T1's commit. `deliver` read the open request (its head: T1's commit), stopped nothing, said `pushed`, owed nothing, and the description still names T2 | `owed()`: `push = rec.push?.head !== rec.head`, from the record; `judge` accepts any head the engine's branch contains | the lead: PLAN-0.12.4 first said "its head is the commit the engine last pushed", and he loosened it to "a commit the engine's branch contains" in the same hour |
| R2 | A remote with one URL to read from and another to push to: the engine proves the request in the first repository and `git push REMOTE` goes to the second. Read from configuration only; no write to another repository was observed | `remoteUrl` reads `remote.NAME.url`; `push` pushes by the remote's name | not seen by either (the lead's own test in 0.12.4 used such a remote to make the reading fail) |
| R3 | A delivery stopped `pr_base`; then, at `deliver`, the reading fails and `gh auth status` fails: `gh_unavailable` replaces `pr_base`, a second notice goes out, and its two commands tell the owner to push, with the wrong base forgotten | `publish`: `block('gh_unavailable', …)` over a standing block | the builder's code, kept by the lead's change in the second verification |
| R4 | The owner corrected the request's base while a task was running; `deliver` recorded the new reading (`main`) and still showed `pr_base` naming `staging` | `deliveryStep`: after an observing reading that is `done`, the step returns before the earlier block is settled | not seen by either |
| R5 | The description of a request ends "each task passed its machine checks and an independent review" for a task verified by checks alone | `prBody`, the closing sentence | older than this round |
| R6 | `resolve` points the owner to `brief` for sessions that could not be read; `brief` shows none of them (they are in `status --json`) | `src/cli.ts`, the `resolve` line | 0.12.4, part D |
| R7 | One protected file literally named `and 9 more`: the report says nine more files and `brief` hides it | `listUpTo` puts the count into the list as a sentence, and `splitMore` reads it back | the lead's plan for 0.12.4 said the sentence must never be shown or counted as a name; the builder kept the sentence in the list and parsed it; the lead did not test a name of that shape |
| R8 | The two commands given when gh is not available: a path with a space is split into two arguments; a branch named `feature/issue#17` loses everything after `#` in the compare link | `ghUnavailableProblem`, `compareUrl` | 0.12.4 |
| R9 | From reading the source: `adopt` checks that no record exists, then waits; refused for an upgrade, it removes the record file by name, though another process may have created it meanwhile. No loss observed | `createRecord` | 0.12.4, part B |

## A — what is on GitHub is what was read in this step

The gate of 0.12.4 stays. Three things change in what it proves and one in what it says.

1. **The head that was read decides, and a head that moved is a stop.** For a request on record, the proof to push or edit is: the request's head (read in this step) is on the engine's own branch **and not before the commit the engine last pushed** (`push.head` on record): it is that commit, or a later commit of the engine's branch (a push that was made and whose record was lost to a stop is such a case). When the engine never pushed (the request was adopted), any commit the engine's branch contains, as in 0.12.4. A head before the last push (the branch was moved back) or off the engine's branch is `pr_branch`: nothing is written, and the stop names the head read and the commit the engine pushed. The engine does not push again over a branch someone moved back; the way out is in the sentence (put the branch back to the commit named, then `./director deliver`, which reads again).
2. **`pushed` in the status and the report is what was read.** After a reading in the step, `pushed`, what is owed, and the delivery lines come from the head read; when no reading was made (a relay step with nothing owed), the report says "as last read at TIME". The description is not said to be written to a request whose head does not hold the commits it names.
3. **The destination of the push is proven.** Before any push the gate reads the remote's push destinations as Git resolves them (`git remote get-url --push --all REMOTE`, which applies `pushurl` and `pushInsteadOf`): there must be exactly one, and it must be the same GitHub repository (owner and name) as the one the request was read in. More than one, another repository, or a destination that cannot be read as a GitHub repository: `pr_branch`-class stop named `push_destination`, zero write commands. The reading also goes to that same repository explicitly (it already passes `--repo`).
4. **A proven stop is not replaced by an unproven one.** While a stop stands that was proven by a reading (`pr_base`, `pr_closed`, `pr_merged`, `pr_branch`, `pr_unverified`, `push_destination`), a later failure to read (and a gh that cannot act) only adds "could not be read again at TIME" to it: no `gh_unavailable` over it, no second notice, no commands that ignore it. It is cleared, or replaced, only by a successful reading; and a successful reading clears or replaces it **also when a task is still open** (`deliver` in observe mode), with its sentence rewritten from that reading.

**Acceptance (red first on an untouched 0.12.4; the command log, the remote's SHA and the requests' text are asserted in each).** (a) T1 and T2 pushed, the branch forced back to T1: `deliver` stops `pr_branch` naming both commits, `pushed` is false, zero writes; the branch put back: delivered. (b) A request adopted with nothing pushed by the engine, head contained: still adopted and written, as in 0.12.4. (c) `pushurl` to another repository; two push URLs; `pushInsteadOf` to another host: `push_destination`, zero writes; `pushurl` to the same repository under another spelling (ssh and https): allowed. (d) Stopped `pr_base`, then gh fails at `deliver`: still `pr_base` with the time of the failed reading, one notice in all, no push commands shown. (e) Stopped `pr_base`, the base corrected while a task runs, `deliver`: the stop is gone. And the property (Method 3) gains: the branch moved back or sideways by the owner, and the push URL changed, among its random actions.

## B — small things that say something untrue or point the wrong way

1. The description's closing sentence is derived from how each task was in fact verified (reviewed, by checks alone, accepted by the owner), and says only that.
2. A shortened list keeps its names and its count apart: the count is a field of its own, never an item of the list. `splitMore` goes. A file named `and 9 more` is a file. Every reader of a shortened list is moved to the field.
3. `resolve` points to the command that shows what it names (`status --json`), or `brief` shows them; the acceptance is that the command named prints the four sessions.
4. The commands shown when gh is not available are quoted so that a path with spaces is one argument, and the compare link encodes the branch name (`#`, spaces, `%`). The acceptance runs the printed push command through a shell's own word splitting and parses the printed link.
5. `createRecord` removes only what this process created: the record file is created exclusively (it fails if the file is there), and a refusal for an upgrade removes the file only when this call created it. Two `adopt` at once: one creates, the other reports that a record exists, and neither removes the other's.

**Acceptance (red first).** One test each, as said in the item.

## C — the release

`install-0.12.5.sh` replaces `install-0.12.4.sh`; the version everywhere `engine.json` lists it; `engine.json` true; the guide (`README.md`): the three changes of A in plain sentences, the new stop `push_destination`, what `pushed` now means, and under limits what stays: who created a branch is not something Git can prove (the engine accepts a remote branch that is absent or contained by its own; an owner who needs more has no setting for it in this version), and the moment between a reading and a write; `templates/manager/tool-docs.md`; `docs/DESIGN-0.12.5.md`; the entry in `docs/EXECUTION_LOG.md`.

## Not in this version

- A record of who created the branch, or an owner's setting for branch ownership.
- A map per branch; the eleventh waiting session; the last fifty non-blocking findings.
- An owner's override to push what could not be verified; a second request after a merge.
- The recorded news-radar sample in `tests/fixtures` (the owner's decision before the repository is public).
- A live run with T3, a real GitHub and a real gh on the owner's machine; macOS with BSD tools.

## Method

1. Red first on an untouched 0.12.4, logs in `docs/evidence/v0.12.5/`. Every delivery test asserts the command log (zero write commands where nothing may be written), the remote's SHA, and each request's text and base.
2. The door stays the only caller of the three outside writes; the test that reads `src/` for other callers stays.
3. The gate property gains two owner actions (the branch moved back or to another commit by force; the push destination changed in each of the three ways) and one more invariant: after any step that read successfully, `pushed` in the status equals "the head read is the engine's head". 300 sequences, seeded.
4. Sibling rule, in the design note: for each place changed in A, every other place that decides or speaks from `push.head`, `pr.state`, `pr.base` or a standing block, and whether it now uses the reading.
5. Mutants on separate copies, each checked to load: each new condition removed (head equals last push; one destination; same repository; a proven stop kept; cleared in observe mode), each item of B taken out.
6. `npm test`, `npm run typecheck`, `npm run test:property`, `npm run test:crash`, full output saved; the crash sweep's counts explained against 0.12.4 (1121 single stops, 2871 pairs).
7. The lead verifies a second time, runs his own mutants, re-runs the suites, builds the patches and rehearses the install: from 0.10.2, from 0.12.4, and from 0.12.5 to a copy of itself with the version raised.
