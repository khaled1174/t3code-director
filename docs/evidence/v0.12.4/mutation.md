# Mutants of v0.12.4

Each mutant is one textual change on its own copy of the tree (under the builder's scratch folder), checked to load (`import` of
`src/director.ts` and `src/delivery.ts`) and to type-check (`tsc --noEmit`) before any test runs. Then the suites run in this order until one
fails: `tests/v0.12.4.test.ts`, `tests/v0.12.3.test.ts`, `tests/v0.12.2.test.ts`, `tests/v0.10.0.test.ts`, `tests/properties.test.ts` (the gate
property with 60 sequences). The runner is `mutate.py` in the builder's scratch folder (`/home/claude/scratch/v0124-work/mutate.py`); its
logs are in `/home/claude/scratch/logs/v0124/04-mutants-*.log`.

| Id | Mutant | Result (final tree) | First test that failed |
|---|---|---|---|
| A01 | open (list entry not OPEN) | caught | tests/v0.12.4.test.ts: A: G.judge: each condition of the proof, taken away alone, turns a write into a stop… |
| A02 | only one open request | caught | tests/v0.12.4.test.ts: A: G.judge: each condition of the proof, taken away alone, turns a write into a stop… |
| A03 | same repository | caught | tests/v0.12.4.test.ts: A: G.judge: each condition of the proof, taken away alone, turns a write into a stop… |
| A04 | base of an open request | caught | tests/v0.12.4.test.ts: A (a): a failed reading is never \… |
| A05 | head contained by the engine's branch | caught | tests/v0.12.4.test.ts: A (e): a foreign commit on the branch: pr_branch, nothing written; merged with it on top: … |
| A06 | list read successfully (a failure taken for none) | caught | tests/v0.12.4.test.ts: A (a): a failed reading is never \… |
| A07 | fields present | caught | tests/v0.12.4.test.ts: A: G.judge: each condition of the proof, taken away alone, turns a write into a stop… |
| A08a | remote branch read before the first push (addendum) | caught | tests/v0.12.4.test.ts: A (addendum): before the first push the remote branch is read: someone else's commit there… |
| A08b | remote branch read before the push of later work after a merge | caught | tests/v0.12.4.test.ts: A: G.judge: each condition of the proof, taken away alone, turns a write into a stop… |
| A09 | merged into the plan's base (base check removed) | caught | tests/v0.12.4.test.ts: A (c): a request retargeted and merged into staging is not \… |
| A10 | merged holds every verified commit (any merged = delivered) | caught | tests/v0.12.4.test.ts: A (e): a foreign commit on the branch: pr_branch, nothing written; merged with it on top: … |
| A11 | recorded request in the list by its address (any listed one written) | caught | tests/v0.12.4.test.ts: A (g): deliver with a task open reads the request: a closed one is shown closed and stops,… |
| A12 | stop pr_closed removed (closed with none: create) | caught | tests/v0.12.4.test.ts: A (g): deliver with a task open reads the request: a closed one is shown closed and stops,… |
| A13 | stop pr_merged removed (pushed, no block) | caught | tests/v0.12.4.test.ts: A (h): later work after a merge with a failed first reading: the relay stays, tries again,… |
| A14 | stop pr_base removed for an open request (taken as proven) | caught | tests/v0.12.4.test.ts: A (a): a failed reading is never \… |
| A15 | stop pr_branch for several open requests turned into the first one | caught | tests/v0.12.4.test.ts: A: G.judge: each condition of the proof, taken away alone, turns a write into a stop… |
| A16 | stop pr_unverified for an open recorded request not listed | caught | tests/v0.12.4.test.ts: A: G.judge: each condition of the proof, taken away alone, turns a write into a stop… |
| A17 | stop gh_unavailable removed (a missing gh is a failed reading) | caught | tests/v0.12.4.test.ts: A (i): without a working gh nothing is pushed: gh_unavailable, said once, with the push co… |
| A18 | a failed reading may clear a block (unread -> done) | caught | tests/v0.12.4.test.ts: A (f): a failed reading never clears a block: pr_base stays, with the time of the failed r… |
| A19 | a failed reading not counted | caught | tests/v0.12.4.test.ts: A (a): a failed reading is never \… |
| A20 | the relay leaves while owed after a merge (owed hidden by the state) | caught | tests/v0.12.4.test.ts: A (h): later work after a merge with a failed first reading: the relay stays, tries again,… |
| A21 | deliver with a task open does not read | caught | tests/v0.12.4.test.ts: A (g): deliver with a task open reads the request: a closed one is shown closed and stops,… |
| A22 | the cost: a relay step reads with nothing owed | caught | tests/v0.12.4.test.ts: A (d): merged into main holding the engine's head: delivered, no stop, and a relay step as… |
| A23 | a block cleared at a failed reading (deliveryStep ignores unread) | caught | tests/v0.12.4.test.ts: A (f): a failed reading never clears a block: pr_base stays, with the time of the failed r… |
| A24 | the door lets any judgement through | caught | tests/v0.12.4.test.ts: A: Director.door refuses a write its judgement does not allow, and runs nothing… |
| B01 | the check moved before the lock | caught | tests/v0.12.4.test.ts: B: a write that waited for SQLite's lock while the mark appeared is refused once it has th… |
| B02 | the check before each notice removed | caught | tests/v0.12.4.test.ts: B: once one notice is sent and the mark appears, the second is not sent; the first one's r… |
| B03 | the receipt of a notice refused (checked) | caught | tests/v0.12.4.test.ts: B: once one notice is sent and the mark appears, the second is not sent; the first one's r… |
| B04 | once per process again | caught | tests/v0.12.4.test.ts: B: a command whose first write (an older record's migration) came before its wait for T3 w… |
| B05 | a refused new record left behind | caught | tests/v0.12.4.test.ts: B: a new record refused by an upgrade at its binding leaves no file and no folder behind… |
| B06 | a single write outside a transaction not checked | caught | tests/v0.12.4.test.ts: B: a single write outside a transaction is checked like a transaction; inside lease() it i… |
| C01 | part C taken out | caught | tests/v0.12.4.test.ts: C: a checks-only task offering a reviewed note where the content differs does not move its… |
| D01 | the report counts from the shortened list | caught | tests/v0.12.4.test.ts: D: 30 protected files: the report names five and says 25 more, brief names twenty and says… |
| D02 | brief shows the shortened list as names | caught | tests/v0.12.4.test.ts: D: 30 protected files: the report names five and says 25 more, brief names twenty and says… |

**34 mutants, 34 caught, none survived** on the final tree (`/home/claude/scratch/logs/v0124/14-mutants-final.log`). Every condition of the proof (open, only one, same repository, from the branch, base, head contained, list read, fields present, the remote branch read), every stop, the failed-reading rules (counted; never clears a block), the relay staying while owed, `deliver` reading with a task open, gh missing, the cost, the door; part B (the check moved before the lock, the check before each notice removed, a receipt refused, once per process, a refused record left behind, a single write unchecked); C and D taken out.

## The history of the survivors

- First run: two mutants did not type-check as first written (A08, which removed the remote reading in one place for two uses, and A10,
  whose `true` broke TypeScript's narrowing). Rewritten as A08a and A08b (one per use) and A10 (`|| v.state === 'MERGED'`), all three caught.
- A24 (the door lets any judgement through) survived: `publish` calls the door only with the judgement that allows the call, so nothing in the
  flows reached the door's own refusal. Not equivalent as a rule (it guards the next change to `publish`), so a test was added that calls
  `Director.door` with every judgement that does not allow a write and asserts a refusal and no command run: caught.
- B06 (a single write outside a transaction not checked) survived: every B test wrote through a transaction. A test was added (an event and a
  put outside a transaction, refused while marked; inside `lease()` not checked): caught.

## Second verification (the lead): 17 more mutants

Different from the 34 above, each on its own copy, each checked to load, run against `tests/v0.12.4.test.ts`, the three version files before it, `tests/v0.10.0.test.ts` and `tests/properties.test.ts` (the gate property, 30 sequences). Eleven were caught as the tree stood (three of them test the lead's own change to the `gh_unavailable` stop). Three survived and are caught now, each by a test that was added. One survived and is left.

| # | The fault put in | First run | Caught by |
|---|---|---|---|
| N1 | a merged request with a head older than the engine's counts as delivered (later work lost) | caught | the gate property and four tests |
| N2 | the remote is not read before a push after a merge (only before the very first push) | **survived** | A (addendum) (lead): later work after a merge is not pushed over someone else's commit on the branch |
| N3 | merged into another base: a proven open request to the plan's base is not taken | **survived, left** | see below |
| N4 | a standing block does not say that the request could not be read again | caught | A (f) |
| N6 | `deliver` with a task still open goes on to write | caught | A (g) |
| N7 | nothing is owed once the request was read merged, whatever came after | caught | A (d), A (h) |
| N9 | an answer of gh that is JSON but not a list is taken for an empty list ("none") | **survived** | A (a), with two more ways of answering wrongly (`{}`, `[1]`) |
| N14 | a gh that keeps failing never stops the delivery | caught | A (i) (lead) |
| N15 | a gh that fails stops the delivery at the first relay step (as first built) | caught | A (i) (lead), A (i), D8 |
| N16 | `deliver` does not stop at once for a gh that fails | caught | A (i), D8 |
| N20 | a merged request with a commit the director did not verify is not flagged | caught | A (e) |
| N22 | a failed `git ls-remote` is taken for "the branch is absent" | caught | A (addendum), D9 |
| N23 | a request taking a closed one's place is adopted without proof of its head | **survived** | A (lead): a replacement for a closed request is not adopted when the branch holds a commit the engine did not make |
| N24 | what was read of the recorded request is not put on record | caught | ten tests |
| N25 | the upgrade is checked in a transaction under the lease too (a holder stopped in the middle) | caught | B (guard), and the relay test |

**N3, left.** With the mutant the engine stops `pr_base` where the rule would let it adopt a proven request. It writes less, never more; the way out it names (open a request to the plan's base, then `deliver`) still works once the merged one is dealt with. No test was added for the more permissive branch.

