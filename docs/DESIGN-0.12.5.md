# Design 0.12.5 — the engine decides and speaks from what it read, not from what it remembers

The plan is `docs/PLAN-0.12.5.md` (R1 to R9, parts A to C, "Not in this version", Method). This file records how the build meets it, what
the plan left open, the departures and questions, the sibling table of Method 5, and the door. Line numbers are not given: the names are
the anchors. The gate of 0.12.4 (`docs/DESIGN-0.12.4.md`: read, judge, door) stays as it was; it gains conditions.

## A. What is on GitHub is what was read in this step

### A1. The head that was read decides; a head that moved back is a stop

`G.judge` (`src/delivery.ts`) receives two more inputs from `Director.publish`: `pushed`, the commit the engine last pushed (`push.head` on
record, or null when it never pushed), and `after(sha)`, "`pushed` is `sha` or a commit before it" (`git merge-base --is-ancestor`, local
objects only). A head read is proven only when the engine's branch contains it **and** it is not before `pushed` (`back(sha)` false):

- for an open request (`unproven`, used for `write` and `adopt`, the adoption of a replacement included): a head contained but before the
  last push is `pr_branch` with `prMovedBackProblem`, which names the head read and the commit pushed, says the engine does not push again
  over it, and gives, on a line of its own, the owner's command that puts the branch back
  (`git -C 'PROJECT' push '--force-with-lease=refs/heads/BRANCH:READ' 'REMOTE' 'PUSHED:refs/heads/BRANCH'`, each word quoted when it needs
  it), then `./director deliver`, which reads again;
- for the remote's branch read with `git ls-remote` when no request is listed (`tipUnproven`, used for `create` and for `merged`): a tip
  that is there and before the last push is the same stop. An absent branch stays allowed (GitHub can delete a merged request's branch by
  itself, and later work after a merge must then be pushed);
- when the engine never pushed (a request it adopted), containment alone proves, as in 0.12.4.

**A stop between a push and its record** (the lead's point). The remote then holds the engine's head while the record says the push
before it. The head read is the engine's own head: contained, and `pushed` is before it, so it is not "back": proven. `publish` decides a
push from the head read in the step (`branchHead === rec.head`: no push) and records the push as proven by the reading
(`push: {head, at, by: 'reading'}`). Test: "A (a): a push whose record a stop lost is proven by the reading" (zero write commands, not a
stop). The crash sweep stops at that very point in every pushing scenario (the transaction after `git push`), and its new invariant
checks that, after the recovery, the last push on record is the head and `pushed` is what the far side has.

`prHeadProblem` (someone else's commit) gives its command the same way now, on a line of its own: a stop's line is cut at 400 characters,
and in 0.12.4 its command sat at the end of the sentence.

### A2. `pushed` is what was read

`publish` records `seen: {head, at}`, the branch's head as read in this step: the head of a request listed from this repository's branch
(GitHub's branch itself), or the remote's branch read with `git ls-remote` (null: absent). A push the door made and Git reported done is a
reading of its own (`seen: {head, at, by: 'push'}`). A step that read neither (gh failed; `deliver` with a task open and no request listed)
leaves `seen` as it was.

From `seen`, through `remoteHeadOf(rec)` (a record of 0.12.4 has no `seen` and falls back to `push.head`):

- `deliveryStatus().pushed` is "the branch was last read at the engine's head"; `pushedReadAt` is when, and `remoteHead` what was read;
- `owed().push`, and so whether a relay step reads at all (the cost rule stays: a relay step owing nothing asks gh nothing), and
  `bodyRetryPending`;
- the push in `publish` (`branchHead === rec.head`: nothing to push).

The report (`deliveryLines`) reads nothing from GitHub, so it says "pushed: yes/no (as last read at TIME UTC)"; the plan-complete notice
(`deliveredText`) ends with the time GitHub was last read. The description is not said to be written to a request whose head does not hold
the commits it names: a write needs a head read at the engine's head or pushed to it in the same step, and the report's line about the
description is not shown beside a standing stop.

### A3. The destination of the push is proven

`G.pushDestinations` runs `git remote get-url --push --all REMOTE`: Git's own resolution (`remote.NAME.pushurl`, else the URL, each
rewritten by `url.*.pushInsteadOf` and `url.*.insteadOf`), one per line. `G.repoOf(url)` is a repository's identity: owner and name of a
github.com URL in lower case, whatever the spelling (`git@github.com:o/r.git`, `ssh://git@github.com[:port]/o/r`, `https://github.com/o/r`,
with or without `.git`); null for anything else. `G.destinationProblem(dest, repo)` is null only when there is exactly one destination and
it names the same repository as `repo`, the one the requests were read in (`--repo`, from `remote.NAME.url` as configured, as before).

`publish` reads the destinations when the step may push (the head read is not the engine's head) and also whenever the remote names no
GitHub repository (`repo` null); `judge` checks them last, after every condition of 0.12.4, before allowing `create`, `write`, `adopt` or
`merged`. Anything else is `push_destination` (`pushDestinationProblem`: why, what the owner does, and on a line of its own the command that
shows where a push goes now). Zero write commands. Not read with a task open (observe writes nothing).

**The lab expresses a repository identity with real Git** (Method 3, the lead's point). The lab's remote is `git@github.com:acme/demo.git`.
Git reaches it over ssh, and the lab's ssh (`$GIT_SSH_COMMAND`, a small sh script, `GIT_SSH_VARIANT=simple`) maps `github.com:acme/demo`
in any spelling Git sends to the run's bare repository; another repository `OWNER/NAME` to `repos/OWNER/NAME.git` and another host to
`hosts/HOST/OWNER/NAME.git` when a test made them, so a wrong push would land and be seen; anything else is "Repository not found". So
`get-url --push --all` is real Git reading real configuration (`pushurl`, `pushInsteadOf`), and a push really goes where it says. The lab's gh
refuses a `--repo` other than `acme/demo` (case aside, as GitHub). The machine's configuration given in the environment (`GIT_CONFIG_COUNT`,
`GIT_CONFIG_KEY_n`, `GIT_CONFIG_VALUE_n`) is stripped in the lab: this container's environment rewrites `git@github.com:` to https, which
would have sent the lab's pushes to the network (seen once while trying the lab out by hand; the proxy refused it, 403).

### A4. A proven stop is not replaced by an unproven one

`PROVEN_STOPS` = `pr_base`, `pr_closed`, `pr_merged`, `pr_branch`, `pr_unverified`, `push_destination`. While one stands:

- a reading that fails (gh) does not reach `gh_unavailable` (`!proven` in the condition): `publish` only notes `blocked.unreadAt`, sends
  nothing, and shows no command;
- a stop that comes of a reading that failed (the remote's branch could not be read: `judge` marks it `unread`) does the same instead of
  replacing the proven one;
- a successful reading clears or replaces it: with every task settled as before (the step clears a block only after `'done'`); with a task
  open (`deliver` in observe), a reading whose judgement is `write`, `adopt` or `delivered` clears a stop in `OBSERVED_STOPS` (the proven
  ones but `push_destination`, which observe does not read, and `gh_unavailable`) and gives back the sends it held (`delivery_unblocked`,
  `by: 'reading'`); a reading that judges another stop replaces it with its own sentence (`deliveryBlock`: one notice per distinct stop).
  `create` and `merged` in observe do not clear: they would need the remote's branch, which observe does not read.

One stop, one notice: a note on a standing stop is not a stop (`deliveryBlock` is not called), and the same stop read again sends nothing.

### The door (Method 2)

`Director.door` is still the only caller of `G.push`, `G.createPr` and `G.editPr` in `src/` (the test of 0.12.4 that reads the sources stays
and passes). What changed is what `judge` demands before it answers `create`, `write`, `adopt` or `merged`:

| Outside write | The one function | The proof, read in the same step |
|---|---|---|
| `git push` | `Director.door(…, 'push')` | as 0.12.4, and: the head read (request or remote branch) not before the last push; exactly one push destination, the repository read |
| `gh pr create` | `Director.door(…, 'create')` | as 0.12.4, and the destination proven (it follows a push) |
| `gh pr edit` | `Director.door(…, 'edit')` | as 0.12.4, and the request's head not before the last push; a remote that names no GitHub repository stops it |

### The sibling table (Method 5)

Every other place that decides or speaks from `push.head`, `pr.state`, `pr.base`, `pr.holds` or a standing block, and what it uses now.

| Place | What it reads | Uses |
|---|---|---|
| `judge` (`back`) | `push.head` | the engine's own last push, a fact of its own (not of GitHub), against the head read in the step |
| `publish`, the push | `branchHead` | the reading of the step (0.12.4: `push.head`) |
| `publish`, `proven` | the standing block | the record, to keep a stop proven earlier when the step cannot read; never to write |
| `owed()` | `seen` (else `push.head`), `pr.url`, `pr.bodyHash`, `pr.state`/`pr.holds` | the last reading, to decide whether a relay step reads at all (the cost rule); never to write |
| `bodyRetryPending` | `owed()`, the block | the last reading; decides whether the relay stays, not what is written |
| `deliveryStep` (clearing) | the block | cleared only after a reading in the step (`'done'`, or observe's proven judgement) |
| `deliveryGate` (a send held) | the block | the record: a standing stop holds a send until `deliver`, which reads |
| `deliveryStatus` (`deliver --status`) | `seen`, `pr.state`, `pr.base`, `pr.holds`, block | as last read, each with its time: `pushedReadAt`, `prReadAt`, `blocked.at`, `blocked.unreadAt` |
| report, `deliveryLines` | the same | "as last read at TIME" for `pushed` (new), "at last reading" for the request's state (0.12.3), the block with "could not be read again at TIME" |
| plan-complete notice, `deliveredText` | the same | sent after the step that read; now ends with the time GitHub was last read |
| `ownerText` (a stop's notice) | the block's first line | the stop's own sentence, which names what was read |
| `status --json` | the raw record | `delivery.push` (the engine's own last push), `delivery.seen` (the reading, with `at`), `delivery.pr` (`state`, `base`, `holds`, `readAt`), `blocked` (`at`, `unreadAt`): data with their times, nothing asserted as now |
| `brief` | `delivery.tasks[id]` | commits only; nothing of GitHub |

## B. Small things that said something untrue or pointed the wrong way

1. **The closing sentence** (`closingSentence`, used by `prBody`): from each task's verification, grouped: "machine checks and an independent
   review", "an independent review, with no machine checks", "machine checks alone, without a review", "accepted by the owner with a
   reviewer's blocking finding standing", "not verified, and nothing of it is committed". When every task was checked and reviewed it is the
   sentence of earlier versions. (The lab's tasks have no checks, so the sentence of 0.12.4 was untrue of every request the lab opened.)
2. **A count is a field.** `listUpTo` returns `{names, more}`. Every stored cut list keeps its count beside it: `detail` and `detailMore`
   (through `det()`, which every write of a task's detail now goes through, so a detail never keeps a count that is not its own),
   `changedFiles` and `changedFilesMore`, `unreadSubagents` and `unreadSubagentsMore`; `deliver --status`'s `tree.changed` and
   `changedMore`. `splitMore` is gone; nothing parses an item. Readers moved to the fields: the report's task line (`detailSaid`), `brief`,
   `collect`'s owner alert, `resolve`, the manager's event message (`detailMore`), `owner_accepted` (`pathsMore`).
   **Records written by 0.12.4** hold lists with the sentence inside and no count field. `readCut(list, more, n)` reads such a list once,
   by the exact rule of the code that wrote it: 0.12.4's `listUpTo(list, n)` added its sentence only to a list longer than `n`, so only a
   list of exactly `n + 1` items whose last item is "and N more" was cut; any other list is all names. `n` is the cut that field used:
   twenty for a drift or a protected change (`taskDetail`), five for the other details and for `unreadSubagents`, two hundred for
   `changedFiles`. A list written by 0.12.5 always carries its count field, so the rule never applies to it, and no later name is read as a
   count. A task of 0.12.4 re-saved for something else keeps its list and its lack of a count field, so it keeps being read right; a delivery
   hold gives back the detail it held with its count as it was.
3. **`resolve`** says two unread sub-agent sessions by name, how many more, and that all of them are in `./director brief --task ID`, under
   `resolutions`: `brief` now lists the owner's resolutions of the task's runs, each with the sessions T3 did not show (`unreadSaid`).
4. **The commands shown** (`ghUnavailableProblem`, the put-back lines, `pushDestinationProblem`): every word that needs it is single-quoted for
   a POSIX shell (`shq`), and the project is named with `-C`. The compare link encodes each part of a branch name (`#`, `%`, `?`, spaces),
   keeping its slashes (`compareUrl`).
5. **`createRecord`** checks the upgrade (through the same method a test replaces, as the constructor of a new record did), then creates the
   file exclusively (`open(…, 'wx')`): a file that is there, made by another process meanwhile, is "this manager already has a project", and
   is neither opened nor removed. A refusal for an upgrade at the binding removes the file this call created and the folder it made.
   `adopt` after a refusal that left no file, and `init`, create their record as before.

## C. The release

Version 0.12.5 in `package.json`, `package-lock.json` (twice), the help line, `docs/install/install-0.12.5.sh` (replaces `install-0.12.4.sh`;
the same steps, `TARGET`, one comment line for B5), and the seven test files that hold them (`tests/v0.11.3.test.ts` also checks that
`install-0.12.4.sh` is gone). `docs/expertise/engine.json`: its opening sentence, three entries changed (the counts of shortened lists; the install script's name, in
two), seven added. `README.md`, `templates/manager/tool-docs.md`, this file, and the entry in `docs/EXECUTION_LOG.md`.

## Departures and questions

1. **A remote not on github.com** (GitHub Enterprise on another host, another service, a local path): `repoOf` gives no identity, so a
   pull-request delivery stops `push_destination` before any write, an edit of a description included. 0.12.4 let gh guess the repository.
   This writes less; the plan says "a destination that cannot be read as a GitHub repository" is a stop. Question: should an owner on GitHub
   Enterprise get a host setting in a later version? (`GH_HOST` is not read by the engine; `--repo owner/name` goes to gh's default host.)
2. **An edit when the remote names no GitHub repository**: the plan reads destinations "before any push". The build also reads them, and
   stops, before an edit or an adoption with nothing to push when the remote names no GitHub repository: the reading was then not made in a
   named repository (no `--repo`), so nothing proves that the request written to is in the repository the plan pushes to. The direction that
   writes less.
3. **A remote branch that is absent after a push** is allowed (A1 speaks of a head read; an absent branch has none): GitHub deletes a merged
   request's branch when the repository says so, and the later work after a merge must then be pushed. Question: should an absent branch
   with a push on record and no merge on record be a stop?
4. **A merged request whose head is before the last push** is judged as in 0.12.4 (delivered only when it holds the engine's head;
   otherwise `merged`, and any push that follows goes through the remote's branch, which A1 checks). Not a new stop.
5. **A push the door made and Git reported done** counts as a reading of the branch at that commit (`seen.by: 'push'`). The plan's
   invariant "after any step that read successfully, `pushed` equals the head read is the engine's head" is checked in the property against
   the far side itself after the step (the head read must be what the bare repository has).
6. **`pr_branch` raised by a failed `git ls-remote`** is in `PROVEN_STOPS` by its cause, though it came of a failed reading; a later failed
   reading therefore does not replace it with `gh_unavailable` either. The direction that writes less, and one notice.
7. **`push_destination` with a task open** is not read, so `deliver` in observe does not clear it; the first `deliver` with every task settled
   does (it reads), or a step that finds nothing to push.
8. **The plan-complete notice** gains the time of the reading (the sibling rule); `deliveredText` read "at last reading" without when.

## Second verification by the lead (9 December 2026)

- **A stop's lines are whole** (`stopLine`, `STOP_LINE_MAX` in `src/director.ts`; `deliveryBlock`, `deliveryHold`). The note above says "a
  stop's line is cut at 400 characters; a command must be whole", and moved the commands to lines of their own; but each line was still cut
  at 400, and with a project path and a branch name of ordinary length the sentences are 450 to 620 characters and a command 350. Measured,
  then removed: a line is the engine's own text (outside text is cut where it is put in), kept whole to 4000 characters; past that it is cut
  and marked "do not paste this line". `report` (`deliveryLines` in `src/cli.ts`) prints the sentence whole and each further line on its own
  line: with every task settled no task line carried the command, so the report showed no way out.
- **`createRecord`** removes the file it created whenever the binding is refused before it is committed, not only for an upgrade (the
  build's "seen and left" item): an empty record file made the next `adopt` say the manager already has a project.
- **The lab cannot reach a real host.** `GIT_ALLOW_PROTOCOL=file:ssh` beside the lab's ssh script and its empty Git configuration. Git's
  trace of the whole suite (61,297 lines) was read for any other transport: none.
- **The departures above are accepted** as built; each writes less than 0.12.4 or is what the plan said. Departure 1 is a limit the owner
  is told (pull-request delivery needs a remote on github.com). Departure 3 is pinned by a test (a branch read absent is pushed again).
- **A limit not in the plan:** a request's head as GitHub shows it may lag a push by a moment. A reading in that moment sees a head before
  the last push: `pr_branch`, nothing written, and the next `deliver` reads again. Reasoned, not observed; the engine's own next reading is
  ten minutes later (`BODY_RETRY_MS`) or the owner's `deliver`.

## What stays (limits)

- Who created a branch is not something Git can prove. The engine accepts a remote branch that is absent or contained by its own branch (and,
  since 0.12.5, not before its last push); an owner who needs more has no setting for it in this version.
- The moment between a reading and a write (a fraction of a second): the owner can still push, retarget or reconfigure; the next reading
  sees it. The push itself goes by the remote's name, as Git resolves it at that moment.
- GitHub resolves owner and name without regard to case: assumed here, not verified against GitHub.
