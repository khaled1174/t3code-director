# v0.13.0: mutants

Each mutant was made on its own copy of the finished tree under `/home/claude/scratch/v0130-work/mutants/<id>/` (the tree copied, `node_modules` linked), one exact replacement in one file; the copy was checked to load (`src/cli.ts help` exits 0) before its tests ran. The runner is `/home/claude/scratch/v0130-work/tools/mutants.py`; the results are `/home/claude/scratch/logs/v0130/04a-mutants-first.jsonl` (first pass) and `05-mutants-final.jsonl` (all of them again, after the tests C6 and C7 were added); each copy keeps its own `mutant-test.log`.

E6-1 to E6-6 are the six the plan names (E.6); the others are mine.

| Mutant | File | Change | Loads | First pass | Final | Caught by |
|---|---|---|---|---|---|---|
| E6-1 boundary deleted | `templates/manager/AGENTS.md` | `- Always send through `./director dispatch` and `./director verify`, never with `t3_thread` → `(deleted)` | yes | caught | caught | E2 |
| E6-2 Read when changed, row not | `templates/manager/guides/stops.md` | `Read when: `./director report` shows a task or delivery stopped` → `Read when: `./director report` shows a task stopped` | yes | caught | caught | E3 |
| E6-3 a row names a file that is gone | `templates/manager/AGENTS.md` | `\| `guides/map-and-skills.md` \|` → `\| `guides/map.md` \|` | yes | caught | caught | E3; D1 |
| E6-4 guides not placed by refresh | `src/cli.ts` | ` for(const name of readdirSync(join(template,'guides'))` → ` if(!existsSync(join(dir,'AGENTS.md')))for(const name of readdirSync(join(template,'guides` | yes | caught | caught | D1; D2; D3 |
| E6-5 engine prints a name not in the template | `src/director.ts` | `stops:'guides/stops.md'` → `stops:'guides/stop.md'` | yes | caught | caught | C0; C1; C3; C4 |
| E6-6 moved sentence deleted from its guide | `templates/manager/guides/stops.md` | `A report's empty list and a report with no list are judged alike.` → `(deleted)` | yes | caught | caught | texts; E2 |
| own-7 verify guide named as run | `src/director.ts` | `prompts/direction-review.md.${guideSaid('verify')}` → `prompts/direction-review.md.${guideSaid('run')}` | yes | caught | caught | C1; C2; C4 |
| own-8 team_unavailable names stops | `src/cli.ts` | `guideLine(t.reason==='team_unavailable'?'team':'stops')` → `guideLine('stops')` | yes | caught | caught | C5 |
| own-9 plan closing line gone | `src/cli.ts` | `    console.error(`Next: show the owner this summary together with` → `    if(0)console.error(`Next: show the owner this summary together with` | yes | caught | caught | C3 |
| own-10 place makes no folder | `src/cli.ts` | `  mkdirSync(dirname(target),{recursive:true});if(existsSync(target))` → `  if(existsSync(target))` | yes | caught | caught | C3; C4; C5; C6 |
| own-11 needsOwner names no guide | `src/cli.ts` | `Do not send the task again.${guideSaid('stops')}`},null,2));` → `Do not send the task again.`},null,2));` | yes | SURVIVED | caught | C6 |
| own-12 a new rule in AGENTS.md | `templates/manager/AGENTS.md` | `- A coordinator's report is a claim.` → `- Never read the project's README before a plan is approved.⏎- A coordinator's report is a` | yes | caught | caught | A2; A3 |
| own-13 delivery stop names no guide | `src/cli.ts` | ` if(s.blocked)lines.push(guideLine('stops').slice(1));` → `(deleted)` | yes | SURVIVED | caught | C7 |
| own-14 dispatch next names no guide | `src/cli.ts` | `then ./director collect --task ${x.taskId}.${guideSaid('run')}`` → `then ./director collect --task ${x.taskId}`` | yes | caught | caught | C3 |
| own-15 amend closing line gone | `src/cli.ts` | `    console.error(`Next: show the owner this summary; when` → `    if(0)console.error(`Next: show the owner this summary; when` | yes | caught | caught | C5 |
| own-16 changed skill names no guide | `src/cli.ts` | `مهام جديدة تحمل النص الجديد${guideLine('map')}`` → `مهام جديدة تحمل النص الجديد`` | yes | SURVIVED | caught | C6 |
| own-17 stillRunning names no guide | `src/cli.ts` | `then ./director collect.${guideSaid('run')}`:`wait again` → `then ./director collect`:`wait again` | yes | SURVIVED | caught | C6 |
| own-18 a guide becomes a skill-style file | `templates/manager/guides/team.md` | `Read when:` → `---⏎name: team⏎---⏎Read when:` | yes | caught | caught | E3 |

## The survivors of the first pass, and the tests they led to

- **own-11** (`collect`'s `needsOwner` for a reason other than a question, no guide): C4 read only the question branch, and no earlier test reached that branch at all. C6 now holds a task for an outside reason while its run is open and reads the `next`.
- **own-13** (the report under a stopped delivery, no guide): no test read the report of a stopped delivery after its lines. C7 reads it, the stop's own lines before the guide.
- **own-16** (the report under a skill whose file changed, no guide): C6 reads the remedy line and the guide under it.
- **own-17** (`collect`'s `stillRunning` with sub-agents, no guide): C6 waits on a run with a sub-agent at work and reads the `next`, and the plain `stillRunning` too.

All eighteen are caught in the final pass. Not mutated separately: the other sentences of the guides (every row of the table is read by E2, so deleting any moved sentence is the mutant E6-6).

## Second verification by the lead (9 December 2026)

Seven mutants of the lead's own, each on its own copy (`/home/claude/scratch/v0130-verify/t-NAME`), each checked to load, run against
`tests/v0.13.0.test.ts` and `tests/cli-manager.test.ts`. All seven caught as the tree stood; no test was added for them.

| Id | The change | Caught by |
|---|---|---|
| K1 | a blocked delivery's wake-up names the loop's guide, not the stops' | C1 |
| K4 | the index loses its row for `tool-docs.md` | E2 |
| K6 | a boundary loses its reason | A3 |
| K8 | the wake-up for a question opened in T3 names no guide | C1 |
| K9 | `plan`'s NOTE about the previous plan's team names no guide | C3 |
| K10 | `adopt`'s `next` names no guide | C3 |
| K11 | a guide the manager edited is overwritten by `refresh` with nothing kept beside it | D3 |

