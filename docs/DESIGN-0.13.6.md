# Design 0.13.6 — Project Director on T3 Code 0.1.16

The owner, on 15 December 2026: «نعم. وكل أوبيس خليه يشتغل عليه.» [yes; hand it to Opus]. The plan: `docs/PLAN-0.13.6.md`. The field by
field comparison of T3 0.1.13 and 0.1.16, with file and line in both: `docs/T3-0.1.16-COMPAT.md`.

## What happened

T3 Code 0.1.16 leaves `pendingBackgroundTasks` out of `t3 thread show --json` when it is empty and `blockedOnThreadWait` when it is
false (`OrchestratorMcpService.ts`, `threadDetail`, 1232-1233); 0.1.13 always printed both. 0.13.5 read the absence as "unknown", as it
must for a T3 it was not shown, so every idle session was refused: `session busy or descendants unknown`.

## What changed

1. **The T3 version** (`src/t3.ts`: `CliAdapter.t3Version`, `parseT3Version`). Read with `t3 --version` through the adapter's own call,
   as text (`Call` takes `{ text: true }`; `cliCall` then returns standard output as it is). T3 0.1.15 and 0.1.16 print
   `t3 v<version>` (`cliVersion.ts`), colour only on a terminal; 0.1.13 and 0.1.14 print through Effect's `Command.run` (said by
   0.1.16 to be the same text; Effect's source not read). Garbage, a non-zero exit and a missing binary are unknown. It is read only when
   `pendingBackgroundTasks` is absent, then kept for the process; an unknown result is asked again after a minute, because a relay lives
   for days and one failed spawn should not hold it to "unknown" (a departure from "once per process", for unknown only).
2. **The table** (`T3_VERIFIED`): 0.1.13, 0.1.14, 0.1.15 always print both fields (absent = unknown); 0.1.16 omits them when empty
   (absent = `[]` / `false`). Each version's nightly tagged on the same commit is listed with it; no other nightly. 0.1.14 and 0.1.15 were
   settled from their own source (shallow clones of the tags, `threadDetail` 1177 and 1179). A present field is read as before on every
   version.
3. **The refusal names the version** (`CliAdapter.background`; `SessionSnapshot.backgroundUnknown`, `Observation.backgroundUnknown`):
   with the field absent on an unread version or one not in the table, `sessionFor`, `resolve` and the writers gate (`judgeWriters`) add
   one sentence after their own words (`session busy or descendants unknown: …`; `T3 did not say whether the coordinator session has
   background work pending: …`): the T3 version (or that it could not be read) is not one this engine was verified with, the verified
   list, and that it is a stop for the owner, never a reason to send outside the record or to wrap `t3`. A version in the table that always prints the field
   and leaves it out keeps 0.13.5's words. `pick` now keeps 480 characters of a skipped session's reason (it kept 160, which cut the new
   sentence off on `dispatch` with no session named, the owner's command).
4. **A send into an open question** (found by the audit). T3 0.1.16's `thread send` answers an open question with the message instead of
   starting a run (`cli/thread.ts` 1173-1188), printing `{threadId, requestId, delivery: "answered"}` with no `runId`. 0.13.5 would have
   called that an unknown delivery, and its absence proof (the run count unchanged) could then have called it not delivered. Now
   `sessionFor` refuses a session whose `pendingRequestCount` is above zero, on every version (on 0.1.13 such a send queued behind the
   question; refusing it there is stricter and costs nothing an idle session needs), and `send` names an `answered` receipt as what it is
   (an error, not "not sent": it reached T3).
5. **The manager's words**: one sentence in `templates/manager/guides/stops.md` ("Is anyone still writing?") and one in
   `skills/director-run/SKILL.md` ("Sessions, pauses and quota"). `templates/manager/AGENTS.md` is unchanged (12,409 bytes).
6. **The live check**: `docs/live-check-t3-0.1.16.md`, two read-only commands.

## Not changed, on purpose

- A sub-agent's own `pendingBackgroundTasks` (`childState`) was already read as none when absent; that is what 0.1.16 means. On a
  version not in the table it stays 0.13.5's lenient reading; the coordinator's own field still gates the send.
- `seen.blockedOnThreadWait` is filled with `false` on 0.1.16 only when the version is already known in the process (the version is not
  asked for a field that decides nothing), so a look on 0.1.16 with background work present may still record `null` there.
- The 0.1.13 fixtures and every earlier test are unchanged, but for the version and the install script's name.

## Tests

`tests/v0.13.6.test.ts` (nine) on `tests/fixtures/t3-0.1.16/` (derived from source, its README says so). On 0.13.5's engine (with the
two new names exported as inert stubs so the file loads) seven of nine fail; the two that pass there are the fixtures' shape and "a
present field is refused as before", which must hold on both. Thirteen mutants, each killed (`docs/EXECUTION_LOG.md`).
