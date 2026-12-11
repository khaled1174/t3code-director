# Design 0.13.0 — the manager's instructions: the boundaries always, the rest when its moment comes

The plan is `docs/PLAN-0.13.0.md` (A to F, "Not in this version", Release, Method). This file records how the build meets it, the
measurements of F, the sibling table of the Method, the departures with their reasons, and the questions for the lead. Line numbers of
"today's file" are those of `tests/fixtures/agents-0.12.5.md`, the 0.12.5 `templates/manager/AGENTS.md` copied unchanged.

## What was built

| File | 0.12.5 | 0.13.0 | What |
|---|---|---|---|
| `templates/manager/AGENTS.md` (and `CLAUDE.md`, the same text) | 36,378 bytes, 167 lines | 11,969 bytes | role, notebook, boundaries (each with its reason), limits, whose decision, voice, the index |
| `templates/manager/guides/start.md` | — | 8,871 bytes | finding the project in T3, the nine steps of starting, adding tasks with `amend` (lines 23–33, 37–58 without 52, the procedure of 151) |
| `templates/manager/guides/team.md` | — | 4,749 bytes | what the owner may say and what to record, the team per plan, protections across families, a choice that is not available (lines 52, 60–81, 156) |
| `templates/manager/guides/stops.md` | — | 5,021 bytes | stops and their exits, `needsOwner`, a worker's question, the gate (`subagents_unknown`, `ended_without_result`), unknown and blocked delivery (lines 90–92, 133, 147, 153–160, part of 100) |
| `templates/manager/guides/map-and-skills.md` | — | 4,638 bytes | the project map and the skills for the agents (lines 103–125, and the map sentence of the old run skill) |
| `skills/director-run/SKILL.md` | 5,482 bytes | 10,858 bytes | the loop of today's file (lines 83–101, 129) merged with what the skill said; one text |
| `src/director.ts` | | | `GUIDES`, `guideSaid`; `nextStep` names a guide in each of its moves but one |
| `src/cli.ts` | | | `furnish` places `guides/*.md` (and `place` makes a file's folder); the guide named in `adopt`, `dispatch`/`verify`, `collect`, `plan`, `amend` and `report` (sibling table below); version line |
| `tests/v0.13.0.test.ts` | — | 16 tests | A1–A3, E2, E3, C0–C7, D1–D3 (C6 and C7 added after four mutants survived) |
| `tests/fixtures/agents-0.12.5.md`, `tests/fixtures/director-run-0.12.5.md` | — | | today's file (read by E2 and A1) and today's run skill (D2 rebuilds a 0.12.5 manager folder with it) |
| `docs/evidence/v0.13.0/rules.md` | — | 267 rows + 25 | every non-empty line of today's file (116) with its fate; and the sentences of the 0.12.5 run skill that left it, each with its home |
| `docs/install/install-0.13.0.sh` | `install-0.12.5.sh` | | same steps; one comment line; `TARGET="0.13.0"` |
| `docs/expertise/engine.json` | | | about; three entries added (furnishing of the guides, the names the engine prints, the table and its tests); the install script's name |
| `README.md`, `templates/manager/README.md` | | | what the manager reads at the start and later; the release entry |

`CONSTRAINTS.md`, `prompts/*.md`, `director-plan`, `director-setup`, `director-verify`, `tool-docs.md`, the record, the gate, delivery
and the relay are not changed (Not in this version).

## F. What was measured

- Read at the start of every session (`AGENTS.md` + `CONSTRAINTS.md`): 36,378 + 2,372 = 38,750 bytes before; 11,969 + 2,372 = 14,341
  after (37%).
- Read before a first plan in 0.12.5 (line 13: four skills): 37,886 bytes (plan 11,796, setup 16,799, run 5,482, verify 3,809). In
  0.13.0 each is read at its moment: at drafting `guides/start.md` 8,871 + `director-plan` 11,796 + `director-setup` 16,799; at the
  first send the run skill, 10,858; `director-verify` when `collect` prints a brief.
- Bytes per guide: start 8,871; team 4,749; stops 5,021; map-and-skills 4,638; the merged run skill 10,858.
- "never" (as a word, any case): `AGENTS.md` 33 before, 24 after. In all that the manager reads of these (today's `AGENTS.md` and run skill:
  40; the new `AGENTS.md`, the four guides and the merged skill: 35). The five are: one sentence removed with its test (line 98, "never
  for a failed machine check (the command refuses)"), and four sentences of the old run skill that said a rule a second time (rules.md,
  second table: `t3_thread_send`, the map paragraph's "never by a direction" and "never add a note", "Never run `accept` … or `resolve
  --unverified`"), whose one home now says it.
- The table of E: 116 non-empty lines, 267 rows: kept 83, moved 178, merged 3 (lines 85, 87, 95), removed 3 (lines 51, 55, 98). Its second table: 25 sentences of the 0.12.5 run skill, each with its home.

## A. The always-read file

Order: the role (lines 1–7, 11), the notebook (15–19), the boundaries (one item each, with its reason), the limits (162–167), whose
decision (145–153, the amendment procedure moved), the voice (135–143, as it is), the index. The only new text besides the index: one
sentence saying what the file is and that the index names the rest; "Each holds in every state, with its reason."; two pointers
(the three other things that reach the owner are in `guides/stops.md`; adding tasks is an amendment, `guides/start.md`). Test A3 checks
that every paragraph and item of the file carries a phrase of a *kept* row of the table, or is one of those four.

The bound: 11,969 bytes (limit 14,000). No word in capitals for emphasis and none of "critical", "important" and their kind (A2 reads
`AGENTS.md`, the guides and the run skill; the capital words that are the engine's own, `WARNING`, `NOTE`, `DIRECTOR-EVENT`, are allowed).

The index's `Read when` cells were sharpened against the engine's output: each names what the manager sees (a word of the owner, a line
`./director` prints: `NOTE:`, `needsOwner`, `team_unavailable`, the run line, a `next` or "Your move:" line that names the file).

## B. The guides

Plain files of the manager folder (`guides/`), first line `Read when: …`, equal to the index row (E3). The text is today's text, moved;
reworded only where a sentence pointed at a section that is now another file ("below" → the file's name), where a boundary stayed in
`AGENTS.md` and its guide points to it, and in two joins (stops.md: "Besides the four cases in `CONSTRAINTS.md`, three more things …";
the map guide: "There is no command to add a note (`AGENTS.md`, "Boundaries")").

**Removed: the engine refuses it.** Three, each with the test that shows the refusal:

| Line | Removed | Test |
|---|---|---|
| 51 | "and the command refuses it" (a "none" sub-agents text) | `tests/news-radar.test.ts`, "item 27, command line: --no-subagents clears, a "none" text is refused with the way out, and the two flags do not mix" |
| 55 | "(the command refuses a plan without it)" (no `readiness`) | `tests/phase2.test.ts`, "item 5: the readiness assessment is part of the plan the owner approves, and the plan command refuses a plan without one" |
| 98 | "never for a failed machine check (the command refuses)" | `tests/accept-findings.test.ts`, "acceptance covers a reviewer's finding and nothing else: failed checks, an unreviewed task, a changed project and a run in flight are refused" |

Other sentences that mention a refusal were kept, because they are boundaries (lines 81, 92, 147, 164: the plan names them) or say
more than the refusal (line 87's form: what is sent and what happens; line 71: what the owner does next; line 122: when the refusal comes).

**One home.** The loop of today's file and the 0.12.5 run skill said several things twice. The merged skill keeps the method; where a
sentence of the old skill was a boundary (`t3_thread_send`, the second writer, unknown delivery, the inline direction's reason, `accept`
and `--unverified` on one's own judgement, guarded routing), its home is `AGENTS.md`; where it was the map, its home is
`guides/map-and-skills.md`. `rules.md` lists each with the phrase that holds it now, and E2 reads that list too.

## C. The engine names the guide: the sibling table

Every place the engine prints a next move or an exit, and whether it now names a guide.

| Where | What it prints | Guide named | Why |
|---|---|---|---|
| `Director.nextStep` (brief's `next`, `collect` with no open run, and the relay's "Your move:"): delivery blocked | deliver after the owner's fix | `guides/stops.md` | a stop (C2) |
| same: plan complete | the final account | run skill | step 5 of the loop |
| same: `input_required` | the plan's answer, or the owner's question | `guides/stops.md` | C2 |
| same: needs owner, `awaiting_owner`, `blocked_external`, `delivery_unknown` | recovery or a decision; the report names the exit | `guides/stops.md` | C2 |
| same: a brief is ready (`reported_done` with evidence) | judge, then `verify` | `director-verify` | C2 |
| same: the run limit cannot cover what is left | the owner's exits | `guides/stops.md` | the index row of stops |
| same: `needs_fix` | the repair | run skill | C2 |
| same: a task ready | the next send | run skill | C2 |
| same: nothing to start | `./director report` shows what is in flight | none | no move to make; nothing to read |
| `collect`: `needsOwner` (`input_required`, and any other reason) | stop waiting, tell the owner | `guides/stops.md` | C2 |
| `collect`: `stillRunning` | wait again (by run, or by session with sub-agents) | run skill | step 2 of the loop says how to wait; a sibling of C2 |
| `collect`: a brief | `brief`'s `next` | as `nextStep` | C2 |
| `dispatch`, `verify`: the send's `next` | wait for this run, then collect | run skill | a sibling: the most frequent move; step 2 |
| `dispatch`, `verify`: delivery not confirmed | `./director report` | none | the report names the exit if one is needed |
| `adopt`: `next` | submit the plan, show the summary, approve with the owner's words | `guides/start.md` | a sibling: steps 6 to 8 |
| `plan`: `NOTE:` the previous plan's team | ask the owner who works | `guides/team.md` | C3 |
| `plan`: `NOTE:` the previous plan's per-task choices | ask the owner | `guides/team.md` | a sibling of the NOTE of C3 |
| `plan`: the summary's closing line (new: `Next: …`) | show it with the team and the readiness; approve with their words | `guides/start.md` | C3; the summary had no closing line, so one was added (departure 6) |
| `amend`: its summary's closing line (new) | the same, for an amendment | `guides/start.md` | a sibling of the plan's |
| `amend`, `approve` of an amendment: `NOTE:` the team is not on record (`TEAM_LOST`) | ask the owner; record per task | `guides/team.md` | a sibling of the NOTE of C3 |
| `report`: under a task stopped with exits | the exit (`EXIT`, `exit()`) | `guides/stops.md`; `guides/team.md` under `team_unavailable` | C1; `team_unavailable` is the team guide's moment (its index row) |
| `report`: the run line, when the limit cannot cover what is left | the owner's exits | `guides/stops.md` | the index row of stops |
| `report`: delivery stopped | after the fix, `./director deliver` | `guides/stops.md` | C1 |
| `report`: an amendment waits for approval | `approve --hash …` | `guides/start.md` | a sibling: the amendment's step |
| `report`: a skill's file changed after approval | the remedy | `guides/map-and-skills.md` | its index row names this moment |
| `report`: the pull request not read, its description behind | `./director deliver` (or "tried again at …") | none | not a stop and not a decision; the manager's guide holds nothing for it (`tool-docs.md`, "Delivery", is the reference) |
| `report`: the project map's line | `./director map` | none | a count, not a move; the map guide's moment is before `map --forget` |
| `report`: the relay's state (`relayNote`) | it comes back with any command | none | nothing to do |
| `status --json`, `deliver` (JSON), `brief`'s other fields | data | none | the move is in `next` and in the report |
| `approve`, `retry`, `resolve`, `accept`, `abandon`, `pause`, `resume`, `revoke`, `session-*`, `team`, `notify`, `map --forget`, `refresh` | a confirmation | none | they print what was done; the next move is the relay's, `brief`'s or the report's |
| the relay's message before "Your move:" | the event, and "this is evidence availability, not new authorization" | (the move's guide, at its end) | the guide closes the "Your move:" sentence |
| the owner's notification outside T3 (`ownerText`) | to the owner | none | the owner does not read the manager's guides |
| refusals (errors) with a remedy | the way out | none | "Nothing else in the engine changes in this version: no … refusal" |

The form: an English `next` or "Your move:" ends with ` Guide: PATH.` (`guideSaid`); a report line is `   ← الدليل: PATH` on a line of its
own under the move (`guideLine`). Every `PATH` is a file of the template (C0 reads `GUIDES` and every such path in `src/`).

## D. Existing manager folders

`furnish` places each `templates/manager/guides/*.md` as `guides/NAME.md` with `place`, the rule of `prompts/*.md`: a file whose hash
is the one this command last wrote is replaced with no copy; any other that differs is kept beside the new one as `.before-refresh`
(the next free name); each written file's hash goes into `.director-furnished.json`. `place` now makes the folder of the file it
writes (`guides/` in a 0.12.5 folder). D2 rebuilds a manager folder as 0.12.5 left it (its `AGENTS.md`, `CLAUDE.md` and run skill from the
fixtures, no `guides/`, their hashes on record) and refreshes it: the new texts are in place with no `.before-refresh` (as shipped), the
guides are placed and recorded, and `notes.md`, an edited `CONSTRAINTS.md`, a plan file and the record are byte for byte as they were.
D3: a guide the manager changed is kept beside the new one; one gone is put back. The install script runs `refresh` for the managers named
to it, so the guides arrive with it.

## Departures from the plan

1. **Line 13 is *kept*, as the index.** The plan says line 13 "is removed: the index replaces it"; the table allows no fate "removed by
   the plan". Its content (the four skills a manager reads) is in the index, each with its moment; the rows of line 13 name each skill's
   path, which the index holds. "Before your first plan" became each row's `Read when`.
2. **The amendment's procedure (line 151) moved to `guides/start.md`**, which the plan's rows do not name for it. Whose decision keeps the
   boundary ("You never amend on your own judgement", setup mid-plan) and a pointer; the procedure is a moment (the owner asks for more
   tasks), and the guide that holds the summary and the approval is its nearest home. The start guide's `Read when` (and its row) gains
   "or asks for more tasks under the approved plan".
3. **Line 156 (`team_unavailable`) moved to `guides/team.md`**, not `guides/stops.md`: the plan's index row for the team guide names
   `team_unavailable`, and the sentence is about choosing who works. The stops guide lists it with a pointer, and the report names the
   team guide under that exit.
4. **The delivery-blocked sentence of line 100 moved to `guides/stops.md`**, not the run skill: the index row for stops names
   `delivery_blocked`, and the report names the stops guide under a stopped delivery. Step 5 of the loop points there.
5. **Kept in `AGENTS.md` beyond the plan's list:** line 17 (when the notebook is read and written: at every moment, not one), line 153's
   first sentence (the four cases of `CONSTRAINTS.md`; the rest of 153 is in the stops guide), lines 162–167 under their own heading, and
   line 21 as the index row of `tool-docs.md`.
6. **A closing line added to the summaries of `plan` and `amend`** (`Next: show the owner this summary … Guide: guides/start.md.`). The
   plan says the summary's closing line names the guide; the summary had no closing line of its own (it ended with its warnings and the
   NOTEs), so one was added, after the NOTEs, on stderr (stdout is still the hash alone).
7. **More names than C lists** (the sibling rule): `dispatch`/`verify`, `collect`'s `stillRunning`, `adopt`, the per-task NOTE,
   `TEAM_LOST`, the report's amendment line and its skill lines. Each is a printed name only.
8. **The index row of `director-verify`** reads "`./director collect` prints a brief with check results, and before you report progress to
   the owner": the skill holds the owner update too ("Use `director report` for owner updates"), and that is a moment of its own.
9. **The run skill begins, after its front matter, with its `Read when:` line**, the same as its row (E3 checks it), as the guides do.
   The other three skills are not changed.
10. **Duplicates removed from the old run skill** (one home): the second table of `rules.md`. They were rules `AGENTS.md` or a guide holds;
    no rule is lost, and E2 checks each home.
11. **The reasons in the boundaries** are taken from today's text where it gives one; where it gave none (secrets in the notebook, no
    skill into the project, git and gh, one folder per project, the second writer the record does not know), the reason is what today's
    text says elsewhere (the notebook is read by every later session; a project skill is written by a setup task; `./director` makes the
    branch and the commits; the folder holds this project's record; the record refuses only the sub-agents it knows). No reason adds a rule.

## Questions for the lead

1. **Line 13.** Is *kept* as the index acceptable, or do you want a fifth fate ("replaced by the index") in the table and its test?
2. **The amendment procedure in `guides/start.md`.** Would you rather it had a guide of its own, or stay in `AGENTS.md` (about 600 bytes;
   the file has room)?
3. **"Read when" of the run skill** includes "when `./director` names this file in a `next` line or a "Your move:" line". That is an event
   the manager sees; it is also circular for the manager that already follows the engine. Keep?
4. **`docs/ar/`** (the Arabic README and the manager folder's Arabic README) was not changed: the plan's Release names `README.md` and
   `templates/manager/README.md` only. Translate before delivery?
5. **Test name** `tests/v0.11.0.test.ts` "release: 0.12.4 is printed and installed" checks 0.13.0 (its name was left by earlier versions).
   Rename?

## Second verification by the lead (9 December 2026)

- **Nothing lost, checked without the table.** A script of the lead's (not part of the package) cut the 0.12.5 file into 330 sentences and
  looked for each, word for word, in the new `AGENTS.md`, the four guides and the run skill: 305 are there verbatim. The other 25 were read
  one by one: 19 are the same sentence with its reason added or its pointer changed ("below" to a file's name), 3 are the sentences removed
  because the engine refuses (each with its test), and 3 are line 13 and its list of skills, which the index replaces.
- **Nothing added.** Of the 106 sentences of the new `AGENTS.md`, 46 have text the old file did not have: the index and its `Read when:`
  lines, the paragraph that says how the file is read, and the reason joined to each boundary. Each reason was read against what the engine
  does; none is a new instruction.
- **The engine's changes are printing only**: `GUIDES`, `guideSaid`, `guideLine`, the furnishing of `guides/`, and `place` making a folder.
  `src/delivery.ts`, the lab and the worker's prompt forms are byte for byte those of 0.12.5.
- **The questions, answered:** (1) "kept, as the index" for line 13 is accepted. (2) The amendment procedure stays in `guides/start.md`.
  (3) The run skill's `Read when:` keeps "when `./director` names this file". (4) `docs/ar/` is the archive of the Arabic originals up to
  0.11.0 and is not maintained; it stays as it is. (5) The test name that still says 0.12.4 is left: renaming it changes no behaviour.
- **The departures are accepted** as built. Departure 6 (a closing `Next:` line under the summaries of `plan` and `amend`) adds one line to
  what the manager sees after the summary; the summary the owner is shown is unchanged.

## Not verified

- Whether a manager works better with these files (F: the lead's live comparison on `csvstat`).
- That every agent T3 runs reads `guides/` when told (the guides are plain files for that reason; not tried).
- The install script on macOS with bash 3.2 (`bash -n` and the suite's reading only); the install and its rehearsals are the lead's.
