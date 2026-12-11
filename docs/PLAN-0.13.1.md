# Plan for v0.13.1 — what an independent review of 0.13.0 found

Written by the lead on 9 December 2026, on the packaged 0.13.0. The owner's word: «نعم» [yes], in answer to the lead's question whether to write this plan and assign it, after the lead's reading of a sixth independent review (of the 0.13.0 archive, compared with 0.12.5). The review's own figures agree with the lead's (573 tests, 1132 single stops and 2905 pairs, the archive's hash). Its findings are numbered R1 to R6 below as the review numbers them, and T1 to T8 for the eight rows of its table of what remains from 0.12.5 (T1 and T8 are rows that went well).

What the lead checked in the code before writing this: R1 (in `nextStep` the move "request the review" is decided before the run limit is looked at), R2 (`furnish` places `AGENTS.md` and `CLAUDE.md` before it makes `guides/`), R6 (row 45 of `rules.md` quotes one sentence of a line that holds two), T6 (`brief`'s `resolutions` filter attempts by task id alone). The rest is as the review reports it: the builder reproduces each one first, red, on an untouched 0.13.0, and where a finding does not reproduce, says so and changes nothing for it.

The owner's rules that decide this version: «أي حد ثاني ممكن يوقف علي، اعرضه علي كقرار قبل الموافقة، مو كرقم داخل الملخص» [any other limit that can stop me: show it to me as a decision, not as a number in the summary]; «المفروض ما أتدخل إلا على مشاكل كبرى» [I should step in only for major problems].

## A. A refresh is whole or it does not begin (R2)

Found: with a regular file named `guides` in a manager folder of 0.12.5, `refresh` replaced `AGENTS.md` and `CLAUDE.md`, then failed to make the folder: the new index named four files that were not there, the run skill and the furnished record stayed old, and the install script, having updated the package, stopped at the first manager and left the second with old instructions under a `help` that said 0.13.0.

1. `furnish` decides everything before it writes anything: every text it will place, and for every target whether its place can take it (each parent is a folder or absent; the target is a file or absent, never a folder). Any conflict: nothing is written, and the refusal names every conflicting path and what to do (move the owner's file to another name, run `refresh` again).
2. It then writes in an order in which the index comes last: the guides, the prompt forms, the skills, `tool-docs.md`, `README.md`; then `AGENTS.md` and `CLAUDE.md`; then the furnished record and the command. A stop in the middle leaves the old `AGENTS.md`, which names nothing that is absent.
3. `./director refresh --check` writes nothing and says what a refresh would do: the conflicts (exit 1), else the files it would write (exit 0; none after a refresh that succeeded).
4. The install script: after the copy is patched and its tests have passed, and before the installed package is touched, it runs the new version's `refresh --check` from the copy for every manager named; a conflict in any of them stops the install there, the installed package unchanged. After the package is updated it refreshes every named manager even when one fails, then checks each with `refresh --check` (nothing left to write, every guide present), and says `DONE` only when all are whole; otherwise it names the managers that are not and exits 1. The success of an install is not read from `help`.

## B. When the runs left cannot cover the plan, every command says the same thing, and nothing is spent until the owner chose (R1)

Found: with fewer runs left than the plan needs at least, `report` asked for the owner's decision (and named `guides/stops.md`), while `collect` and `brief` said to request the next review; following them spent a run. `watch --lead engine` started the review by itself. The count was never passed; what was not waited for is the owner's decision to spend what is left. The same on 0.12.5.

1. In `nextStep` the run limit is looked at before any move that spends a run (a send, a repair, a review), for a task in any state from which such a move would follow. `brief`, `collect`, the wake-up message and `report` then give the same sentence, the same exits and the same guide.
2. The owner's choice to spend what is left is recorded with their words: `./director spend --owner-said "<their words>"` (the builder may fit it into an existing command if one fits better, and says why). It is refused when the runs are not short, and recorded once per plan; `report` shows it with the words.
3. Until it is recorded, nothing spends a run by itself: `tick` with `advance` (the engine's lead in `watch`, and the relay wherever it sends) sends no execute, repair or review; it notes the stop once and tells the owner once. `dispatch` and `verify` by the manager are refused with the same sentence. After it is recorded, everything goes on as before, to the limit itself, whose stop and exits are unchanged.
4. `abandon` and `accept` stay the other exits, as the report prints them now.

## C. Delivery stops that could not be left (T2, T3, T4), and the host of `gh` (T5)

Found (pull-request delivery; none of this concerns a plan delivered as a branch):
- T3: a task was added, then the push destination that caused `push_destination` was put right. `deliver` with a task open does not read the destinations, so the stop stood; the stop holds the task's send; the task cannot finish; nothing reads again. The lead accepted this as departure 7 of 0.12.5 and was wrong to.
- T2: a request at the wrong base was retargeted and merged before the engine's next reading. The reading saw the merge, and `pr_base` stood and held the next task's review.
- T4: after a failed reading under a stop of the branch, the report kept showing a time of a next try, though nothing tries by itself for that stop.
- T5: `gh --repo OWNER/NAME` lets gh choose the host; with an enterprise host configured in gh's environment it read another host than github.com (gh 2.46.0, a local reading; no write between hosts happened).

1. `./director deliver` with a task still open reads everything a step at completion reads and writes nothing: the open requests, the recorded request when it is not among them, the remote's branch (`git ls-remote`) and where the remote pushes (`git remote get-url --push --all`). The relay's steps with a task open stay as they are (they ask gh nothing they did not ask in 0.13.0).
2. From that full reading: a judgement that is a stop of another cause replaces the standing one; the same cause stays, word for word; a judgement that is not a stop clears the standing stop and gives the held sends back, with one exception that stays as it is: `pr_merged` is not cleared by a reading that shows the request merged with work still to come (that is what the stop says). 0.12.5 cleared on `write`, `adopt` and `delivered` only because the remote's branch and the destinations were not read then; say so in the design note and keep the tests of that version that still hold, changing those that assert the old limit, each named.
3. No circle is left: for every delivery stop, a test in which a task is open, the owner removes the cause, runs `./director deliver`, and the held send goes out. The design note has the table: each stop, what removes its cause, what reads it again, with a task open and with none.
4. The report promises a next try only where something will make it (T4).
5. Every call of gh names its host: `--repo github.com/OWNER/NAME`, and `gh auth status --hostname github.com`; a request is viewed by its URL as now. The lab's gh accepts the host-qualified form and refuses a call that names a repository without its host. Not verified against a real gh here: the reviewer's own gh can show it.

## D. A next move the engine would refuse is not printed (R3), and a task of another plan is not shown under this one (T6)

1. `nextStep` (and so `brief`, `collect`, the wake-up) knows the plan's state before it names a send: a plan not yet approved (the move is the summary and the approval), a plan that is paused, another task's run in flight (the move is to wait for that run, named), tasks added and waiting for the owner's approval (the move is that approval, not the final account). The sibling rule: a table in the design note of every state in which a move is printed, the move, and the test that runs the command the move names and shows the engine taking it.
2. `brief`'s `resolutions`, and every other reading that picks attempts or events by a task's id, take those of the current plan only. The sibling table lists every such reading in `src/` with its verdict.

## E. Texts (R4, R5), and a test that reads every sentence (R6)

1. A task verified by its checks alone (`verification.kind` `checks-only`, no review opened): the run skill and the plan-complete account say to read the kind of verification from the record before describing a result to the owner, and the map's guide no longer says every note was seen by a reviewer: a note enters the map when its task is verified, and `./director map` shows which notes a reviewer read. No behaviour changes.
2. The index: the map guide's row and first line gain the moment "the report says a file a map note relies on changed"; and the sentence above the table says what is true (the four guides and the run skill begin with their `Read when:` line; the other rows are files of their own form).
3. The sentence test. Removing "if the owner picks the same family, say what that costs and do as they say" from a guide left all five tests of the move passing: `rules.md` has one quoted phrase per row, and a row can cover a line of several sentences. A new test cuts `tests/fixtures/agents-0.12.5.md` into sentences and requires each to occur word for word in the new instructions (`AGENTS.md`, the guides, the run skill), or to be listed in `docs/evidence/v0.13.1/sentences.md` with its present wording and the file that holds it (the lead's count on 0.13.0: 330 sentences, 305 word for word, 25 to list; the lead's script, to start from: `/home/claude/scratch/v0130-verify/lost.py`). The list is read by the test too: the present wording must occur in the named file. The texts of E.1 and E.2 enter that list where they change a sentence.

## F. The install says what it stopped (T7)

The install stops relays that are idle and any `watch`; after a successful install it names, per manager, what it stopped and what brings it back (the next `./director` command starts the relay; a `watch` is started again by whoever ran it). It starts nothing itself.

## Not in this version

The two long skills (`director-plan`, `director-setup`) are not shortened: the review measured that the saving of 0.13.0 is 63% at the start of a session and 7% by the end of a first task, because those two are read on the way; what to cut from them waits for the owner's live trial. No change to the gate's rule for writes (`judge` and the door write exactly when they did). No new stop. Nothing for a remote that is not on github.com beyond C.5.

## Release

Version 0.13.1 everywhere the version lives; `docs/install/install-0.13.1.sh` replaces `install-0.13.0.sh`; `docs/expertise/engine.json`; `README.md` (what changed for the owner, in plain sentences: a refresh is whole; a short run limit waits for you; the delivery stops can be left; and the limits that stay); `templates/manager/tool-docs.md` and the guides where a command or a stop's exit changed (`spend`, `refresh --check`); `docs/DESIGN-0.13.1.md` with the sibling tables of C.3, D.1 and D.2, the departures and the questions; `docs/evidence/v0.13.1/` (red logs, `mutation.md`, `test-changes.md`, `sentences.md`).

## Method

As for 0.13.0. Each finding reproduced red first on an untouched 0.13.0, its log kept; a finding that does not reproduce is reported, not fixed. Where the build must depart from this plan, the direction that writes less to the outside is taken (a stop rather than a write; a refusal rather than a send) and the departure is written with its reason; C.2 is the one place where this plan asks for a stop to be cleared where it stood before, and the proof for it is the full reading of C.1. Mutants on separate copies, each checked to load: at least one per numbered item of A to E. The gate property and the crash sweep gain what C changes (a full reading with a task open writes nothing: the command log shows no push, create or edit). Final runs after the last change to `src/` and to any test, full output saved under `/home/claude/scratch/logs/v0131/`: type check, `npm test`, `npm run test:property`, `npm run test:crash`. No test reaches a real host; the lab's isolation stays as it is. Nothing is installed anywhere, no repository of the owner is touched, no Git remote is written to.
