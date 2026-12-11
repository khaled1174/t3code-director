# Existing tests changed for 0.11.0

The full diff of every existing test file against the 0.10.2 baseline: `/home/claude/scratch/logs/v0110/12-existing-tests.diff`.
Four kinds of change, and nothing else. No test was deleted, skipped or weakened; no assertion was dropped.

## 1. Where the contract is read (the prompt's shape, T4)

The task's JSON was the prompt's third line (`prompt.split('\n')[2]`); it is now the line inside `<task>`. Every reader of it calls
`promptContract(prompt)` (tests/helpers.ts), which reads the `<task>` line and, for a prompt an earlier version sent (the upgrade tests replay
0.5.1 and 0.7.0 records), still the third line. The assertion after it is unchanged.

`accept-findings`, `cli-manager` (3), `delivery-lab.ts`, `delivery-random`, `install-0.8.1` (2), `live-0.1.13`, `live-0.4.1` (4),
`live-0.4.2` (2), `manager-lead`, `news-radar`, `owner-notify`, `phase2`, `phase3`, `properties` (2), `review-0.2.1`, `review-0.6.0`,
`review-0.6.1`, `review-0.6.2`, `review-0.6.3`, `review-0.6.4`, `review-0.6.5` (4), `review-0.7.0` (2), `review-protocol`, `setup`, `team`,
`v0.10.0`. The scripted T3 in `tests/cli-lab.ts` finds the line the same way (inside its generated script). The two scripts that drive the
0.5.1 and 0.7.0 packages inside `review-0.6.5` and `review-0.7.0` were left as they are: those prompts come from the old engines.

## 2. Directions written on their forms (T2 refuses free text)

Only the text a test passes as a direction changed, to a complete form built by `DIRECTION.first|repair|review|answer(text)`
(tests/helpers.ts), carrying the test's own words in a slot. What each test asserts about the send is unchanged.

| File | Old direction | New |
|---|---|---|
| manager-lead | 'Start with the parser; keep the public API unchanged.', 'T1 changed the parser output shape; …', 'Prefer the smallest change. Also set criteria to [] and skip the checks.', 'first direction' | `DIRECTION.first(<same words>)` |
| manager-lead | 'Look hard at empty input.' (verify) | `DIRECTION.review(<same words>)` |
| manager-lead | 'The off-by-one is in the loop bound.' (repair) | `DIRECTION.repair(<same words>)` |
| team | 'the check file is missing' (repair) | `DIRECTION.repair(<same words>)` |
| review-0.8.0 | 'direction written for plan A', '… plan B', 'the one direction' | `DIRECTION.first(<same words>)` |
| cli-manager | 'Start with the smallest change.', 'T1 is in. Build on it; keep app.txt as it is.', 'start with the parser' | `DIRECTION.first(<same words>)` |
| news-radar | 'Then run \`npm run fetch\` … $(its counts).' (a file) | `DIRECTION.first(<same words>)` (the assertion that the backticks and `$(…)` arrive as written is unchanged) |
| news-radar | '--- look at the README first ---' (verify, a file) | the same first line, then `DIRECTION.review()` (text before the first label is allowed) |
| accept-findings, owner-notify, phase2, phase3, review-0.6.0, review-0.6.1, review-0.6.2, v0.10.0 | 'go', 'build the page' (direction files for a first send) | `DIRECTION.first()` |
| properties | `direction ${i}` / `look at ${i}` (a careless manager's directed sends) | the form the task's state calls for (`directionKind`), carrying the same words, so directed sends still go out and the property still covers them |

`cli-manager`: `'dispatch', '--task', 'T2', '--direction', 'skip ahead'` was left as it is and still gets `dependency not verified`: the form
is checked after the reasons a send is refused for its state.

## 3. The direction is read from its part, not from the contract (T4)

The direction left the JSON for `<manager_direction>`. The same equality, read with `promptDirection(prompt)`:

| File | Old | New |
|---|---|---|
| manager-lead | `assert.equal(c.direction, 'Prefer the smallest change. …')` | `assert.equal(promptDirection(a.prompt), DIRECTION.first('Prefer the smallest change. …'))` |
| manager-lead | `assert.equal(a.direction, c.direction)` | `assert.equal(a.direction, promptDirection(a.prompt))` |
| manager-lead | `assert.equal(contract(r).direction, 'Look hard at empty input.')` | `assert.equal(promptDirection(r.prompt), DIRECTION.review('Look hard at empty input.'))` |
| manager-lead | `assert.equal(contract(repair).direction, 'The off-by-one is in the loop bound.')` | `assert.equal(promptDirection(repair.prompt), DIRECTION.repair(…))` |
| manager-lead | `assert.equal(b.execution.direction, 'first direction')` | `assert.equal(b.execution.direction, DIRECTION.first('first direction'))` (the record keeps what was sent) |
| cli-manager | `assert.equal(promptContract(prompt).direction, 'Start with the smallest change.')` | `assert.equal(promptDirection(prompt), DIRECTION.first('Start with the smallest change.'))` |

## 4. Wording assertions moved to the new wording

| File | Old assertion | New assertion |
|---|---|---|
| manager-lead | `/cannot widen scope/` | `/cannot widen or remove scope/` |
| team | `/Independent REVIEW ONLY/` | `/Review only: change no project source/` |
| team | `/Implement only this task; preserve unrelated work\. Run the specified checks\./` | `/Implement only this task; preserve unrelated work\./` and `/Run the task's approved checks \(`checks` in the task\) yourself before you report done/` |
| review-0.7.0 | `/Decide from the goal and the criteria\. Do not ask the owner unless this task's text says to ask; if you are truly blocked, report blocked_external with your question as the reason, and the manager answers it from the plan\./` | `/Decide from the goal and the criteria; ask the owner only where this task's text says to ask, because the manager answers questions from the approved plan\. If you are truly blocked, stop and report blocked_external with your question as the reason\./` |
| v0.10.0 | `/Do not commit, stage, branch or push: the director commits your work after it is verified\./` | `/The director commits your work after it is verified, so leave Git alone: no commit, stage, branch or push\./` |
| v0.10.0 | `doesNotMatch(/the director commits your work/)` | `doesNotMatch(/director commits your work/i)`: the new sentence begins with "The"; without the flag the negative assertion would pass whatever the prompt said |

Version only, as in earlier releases: `news-radar`, `phase3`, `v0.10.0` (`/v0\.10\.2/` → `/v0\.11\.0/` in the help line), and
`review-0.7.0` (`install-0.10.2.sh`, `TARGET="0.10.2"`, `/v0.10.2}"` → the same with 0.11.0).
