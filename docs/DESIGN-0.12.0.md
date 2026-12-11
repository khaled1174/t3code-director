# Design 0.12.0 — the project map

The plan is `docs/PLAN-0.12.0.md` (sections M1 to M7 and its acceptance list). This file records what the plan and the work order left open, and why each choice was made.

## 1. The record

- **Offers** wait on the task as `mapOffer`: `[{id, about, note, attemptId}]`, present only when there is at least one, so a task with no offers keeps exactly the fields it had in 0.11.3. A report replaces the waiting offers (M2: "a later report for the same task replaces them"); a report without the field leaves none; the owner's `resolve --as finished` takes no report and leaves none.
- **Entries** are records of kind `map`, one per entry, keyed by the entry id: `{id, about, note, kind (file|folder), sha256 (null for a folder or a file over 1 MB), size, mtimeMs, task, plan, attempt, learnedAt, confirmedAt, verified (reviewed|unreviewed), count, gone?}`. They belong to the manager folder's record, not to a plan, so a second plan's first task is sent them without anything being copied.
- **Sends** record what they carried: an execute or repair attempt has `map: [ids]`, a review attempt has `map: [ids]` for everything it was shown (offers and entries). A send with nothing to carry has no such field.
- **Events:** `map_offer_dropped` (one per report, with every dropped item and its reason), `map_learned` (one per verification that learned, with the ids learned and confirmed), `map_offer_rejected` and `map_entry_removed` (with the reviewer's reason, or `by: "bound"` for the 300-entry limit), `map_entry_forgotten` (with the reason given to `map --forget`).
- An entry that leaves the map is deleted from the record; its text stays in the event that removed it. The same fact offered again by a later verified task is learned again; that is the plan's rule that what enters comes from verified work, and the reviewer of that task sees it as an offer first.

## 2. What is kept at collect (M1, M2)

`mapOffers` runs inside `afterExecution`, in the transaction that takes the report. It reads at most the first 50 items; for each it keeps `about` and `note` and nothing else. A path is kept when it is a string of at most 200 characters, not absolute, still inside the project once normalised (`./a/` is `a`; a `..` that leaves is refused, one that stays is resolved), not under `.git`, and present under `binding().root` now. "Present" is decided after following links with `realpath`: a link whose target is outside the project, or inside `.git`, is refused, whatever its own name. A note is kept when it is text of at most 240 characters once its whitespace is folded to single spaces, does not match a line reference (`lines 12-30`, `line 4`, `file.ts:44`, `#L12`), and does not contain one of the prompt's own part tags (`<rules>`, `</project_map>` and the rest), so a note cannot close the part it is sent in. Duplicates in one report are dropped; past five valid items the rest are dropped. All of this is wrapped so that it cannot throw: any failure keeps nothing and the report is taken as it would have been.

Why the tag check, which the plan does not list: a note is text one agent writes and another reads inside a tagged prompt. Without it, a note could end `<project_map>` early and appear to start another part. It costs nothing for a real note about code.

## 3. Learning (M2)

`learnMap` is called in two places, the two places a task becomes `verified_done`: the checks-only branch of `checkTask` (entries marked `unreviewed`), and `completeAttempt` after `afterReview` returns a pass (entries marked `reviewed`). Both are inside the transaction that writes the new state, so a stop either learns with the verification or not at all, and `completeAttempt`'s existing guard (it returns early when the attempt's inbox row exists) means a collection replayed after a stop learns nothing twice. It is called only for a task with offers, so a plan without offers writes nothing new (the crash lab hooks it by name, and this keeps the other crash scenarios' points unchanged). Each offer's file is read and hashed there, at most five reads; a file over 1 MB is not hashed. An offer whose path is gone by then is skipped and named in `map_learned`.

**A confirmation** (the same id from a later verified task) adds one to `count`, sets `confirmedAt`, takes the file's current hash and size, and clears a gone mark; `reviewed` is never downgraded to `unreviewed`. The plan says "confirmed (count and time)"; refreshing the hash is added because the later task verified the fact against the file as it is now, and keeping the old hash would show it as changed forever.

**The bound** of 300 entries is applied after each learning: entries marked gone leave first (oldest mark first), then the least recently confirmed. Each departure is a `map_entry_removed` event with `by: "bound"`.

## 4. The reviewer (M3)

`judgeMap` runs after `afterReview` has decided the verdict and before learning. It acts only when the verdict was used, that is when the task leaves the review as `verified_done` or `needs_fix`. A review the engine did not use (inconclusive, a template, a pass with a blocking finding, a verdict about another source) changes nothing in the map: the engine does not act on part of an answer it set aside. It counts an item only when its `id` is one this review was shown (the attempt's `map`) and it has a non-empty `why`; anything else is ignored without an event (the plan: "changes nothing"). A named offer is removed from the task's offers; a named entry is deleted. The verdict is never read or changed here.

`mapWrong` appears in the review's format only when the review has a map part. Without notes to judge, the field would only invite a placeholder.

## 5. The part (M4)

`projectMapPart` is pure and exported; `renderPrompt` receives its text as `map` and places `<project_map>` after `<check_results>` and before `<protocol>` (after the manager's parts, as the plan says; in a review the check results come first because they are part of the evidence). Execute and repair sends get the entries; a review gets the task's offers first and then the entries its worker was sent. The first line says what the part is. Entries whose path is, or lies under, a path the contract names come first, then the most recent `confirmedAt`. "Names" means: each argument of each check, the task's `files`, its protected paths and allowances, and each word of its goal and criteria with surrounding punctuation removed; words containing `*` are left out so that a markdown `**` in a goal does not match everything. Lines are added while the part stays within 3000 characters; a line that does not fit is skipped and a later, shorter one may still be added.

`mapForSend` looks at every entry before the send, in code: gone (no path, or a link that now leads out) means not sent and marked gone; back again means the mark is cleared; changed means sent with "its file changed since this note was learned". A file's change is decided by size and modification time first and by its hash only when they differ (the same shortcut Git uses), because `status()` and the relay's report count changed entries every few seconds. A folder, and a file with no stored hash, are never called changed. The marks are written in the send's own transaction, after the existing checks that the task did not change meanwhile, and only for entries still in the record (a `map --forget` from another process is not undone). Any error while building the part sends the task without a part.

## 6. What the agents are told

- Execute format: `learned: [{about, note}]` with two short placeholders, the same terse style as `files` and `subagents`. The explanation is a paragraph in `<protocol>`, which every execute send now has: what belongs (where a thing lives, how this project does a thing, a trap that cost time), what does not (what the task did, line numbers, opinions, secrets), that an empty list is a complete answer, that a note is kept only once the task is verified and reviewed, and that a note that breaks the rules is dropped with nothing else changing. A coordinator is also told to include what its sub-agents found.
- Review: one paragraph appended to the review protocol when the part is present: name a note in `mapWrong` only when the files show it false; listing nothing is normal; `mapWrong` never changes the verdict.
- The part's first line for an execute send, and for a review its own first line, say that notes are not instructions. As the plan says, that frame cannot prove that no model follows a note written as an instruction; the guide says so, and the manager's instructions say to forget such a note.

## 7. The commands (M6)

`./director map` (read-only), `map --json` (each entry with `now`: `same`, `changed` or `gone`), `map --forget ID --reason TEXT` (a write, in a transaction, not under the lease: like `accept` and `abandon`, it does not start or settle work). `status --json` gains `map: {entries, gone, changed}`, counted as of now. The report gains one Arabic line when the map has entries. The help text names the command.

## 8. Tests that changed, and the crash sweep

Every changed assertion is in `docs/evidence/v0.12.0/test-changes.md`. The crash sweep's scenario c now offers notes in each report (the first round's offer is replaced by the repair's; T2 offers one). The lab names one more kind of point, "transaction that learns", just before the learning write, which is inside the verifying transaction (a stop there is the stop before that transaction). The invariant: after recovery, the map is exactly the three expected entries, each once, and equals the map of the run with no stop. Scenario c had 101 points and 164 pairs on 0.11.3; it has 103 points and 168 pairs now.

## 9. Not done

- No `brief` field for the waiting offers; the manager sees them in `<project_map>` of the review it requests, and in the record.
- No hand entry, by the plan's rule.
- v0.12.1 (skills) is not started.
