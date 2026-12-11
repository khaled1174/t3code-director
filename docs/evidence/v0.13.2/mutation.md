# v0.13.2: mutants

Each mutant was made on its own copy of the finished tree under `/home/claude/scratch/v0132-work/mutants/<id>/` (the tree copied, `node_modules`
linked), one exact replacement in one file; the copy was checked to load (`src/cli.ts help` exits 0, and `bash -n` for the install script)
before its tests ran. The runner is `/home/claude/scratch/v0132-work/tools/mutants.py`; the results are
`/home/claude/scratch/logs/v0132/20-mutants.jsonl` (first pass, all 54) and `21-mutants-second.jsonl` (the survivor and the mutants whose
test changed after it); each copy keeps its own `mutant-test.log`. At least one mutant per numbered item of A to D; for the remedy table one
mutant per stop (24, the `A2-` rows) that makes that stop outlive a remedy: for the stops a reading proves, the clearing with a task open
leaves that cause out; for the others, the clearing of the step (or, for `preflight` and `branch_failed`, of the first send; for
`abandoned_work`, of the abandoned plan) skips that cause. A3-a, B3-d and B5-a run the properties (the gate at 150 sequences, the engine's at
150). "Caught by" names the failing tests (the test's name up to its colon), from the last pass that ran the mutant.

First pass: 54 mutants, 53 caught, one survived: C5-c (the install's line said at the moment it stops a watch was removed, and the test
matched the relay's line, which has the same words). It led to a test (C5: the line for a watch, the options it ran with taken from
`ps -o args=`, and the printed command run: it starts a watch); second pass: C5-a, C5-b and C5-c run again, all caught.

The engine's property changed after the first pass (B.5: the first `npm run test:property` showed shortages too rare for its own coverage
assertion, and a run-limit count of `safety()` that did not count as the engine does; `test-changes.md`), so B3-d and B5-a, which run it,
were run again. On the property as first reshaped B3-d survived twice (`21-mutants-second.jsonl`): the owner was told only after the step
that ends the episode had already marked the notice, so the check at hand-over was never the one that decided; and the owner's notify was
switched on after the notice was made, so it was never owed. The property then gained a beat in which the notice is still waiting when the
shortage ends (`amendUntold`), with the owner's notify on before it; B3-d is now caught by the statement "a shortage notice handed over
after its episode ended". B5-a (an episode that never ends, so never begins again) is caught by the property's own count (no plan had two
episodes), and the same change (B3-a) by the example test B3. None survives.

| Mutant | File | Change | Loads | First pass | Second pass | Caught by |
|---|---|---|---|---|---|---|
| A1-a delivered returns before clearing | `src/director.ts` | `if(!observe)return 'done';}` → `return 'done';}` | yes | caught (6 failing) | — | A1; R04 remedy table; R05 remedy table |
| A2-pr_base pr_base outlives its remedy (task open) | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS.filter((c:string)=>c!=='pr_base'),'gh_unavailable'` | yes | caught (9 failing) | — | A1; R01 remedy table; R02 remedy table; R04 remedy table |
| A2-pr_closed pr_closed outlives its remedy (task open) | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS.filter((c:string)=>c!=='pr_closed'),'gh_unavailabl` | yes | caught (9 failing) | — | A1; R13 remedy table; R14 remedy table; R16 remedy table |
| A2-pr_merged pr_merged outlives its remedy (task open) | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS.filter((c:string)=>c!=='pr_merged'),'gh_unavailabl` | yes | caught (1 failing) | — | R26 remedy table |
| A2-pr_branch pr_branch outlives its remedy (task open) | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS.filter((c:string)=>c!=='pr_branch'),'gh_unavailabl` | yes | caught (2 failing) | — | R28 remedy table; R29 remedy table |
| A2-pr_unverified pr_unverified outlives its remedy (task open) | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS.filter((c:string)=>c!=='pr_unverified'),'gh_unavai` | yes | caught (2 failing) | — | R31 remedy table; R32 remedy table |
| A2-push_destination push_destination outlives its remedy (task open) | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS.filter((c:string)=>c!=='push_destination'),'gh_una` | yes | caught (2 failing) | — | R34 remedy table; R35 remedy table |
| A2-gh_unavailable gh_unavailable outlives its remedy (task open) | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS].includes(was)&&!(was==='pr_merged'&&v.act==='merg` | yes | caught (1 failing) | — | R38 remedy table |
| A2-preflight preflight outlives its remedy | `src/director.ts` | `this.tx(()=>{this.putDelivery({...this.deliveryRecord(),blocked:null})` → `return;}` | yes | caught (2 failing) | — | R41 remedy table; R44 remedy table |
| A2-branch_failed branch_failed outlives its remedy | `src/director.ts` | `if(!o.retry\|\|!approved\|\|!tasks.some(t=>t.reason==='delivery_blocked'))` → `if(!o.retry\|\|!approved\|\|!tasks.some(t=>t.reason==='delivery_blocked')\|` | yes | caught (1 failing) | — | R44 remedy table |
| A2-head_moved head_moved outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (3 failing) | — | R46 remedy table; R47 remedy table; R48 remedy table |
| A2-commit_failed commit_failed outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (2 failing) | — | R50 remedy table; R51 remedy table |
| A2-secret secret outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (2 failing) | — | R53 remedy table; R54 remedy table |
| A2-hook_changed_files hook_changed_files outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (2 failing) | — | R56 remedy table; R57 remedy table |
| A2-unattributed unattributed outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (2 failing) | — | R59 remedy table; R60 remedy table |
| A2-error error outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (3 failing) | — | R61 remedy table; R62 remedy table; R63 remedy table |
| A2-push_failed push_failed outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (2 failing) | — | R65 remedy table; R66 remedy table |
| A2-pr_failed pr_failed outlives its remedy | `src/director.ts` | `if(this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_b` → `if((this.deliveryRecord().blocked\|\|tasks.some(t=>t.reason==='delivery_` | yes | caught (2 failing) | — | R68 remedy table; R69 remedy table |
| A2-abandoned_work abandoned_work outlives its remedy | `src/director.ts` | `else if(o.retry&&rec.blocked?.cause==='abandoned_work'` → `else if(false&&o.retry&&rec.blocked?.cause==='abandoned_work'` | yes | caught (1 failing) | — | R72 remedy table |
| A3-a the property meets delivered kept | `src/director.ts` | `if(!observe)return 'done';}` → `return 'done';}` | yes | caught (1 failing) | — | property |
| A4-a same cause kept word for word | `src/director.ts` | `    if(v.act==='stop')return block(v.cause,v.detail,...(v.more??[]));` → `    if(v.act==='stop'&&observe&&rec.blocked?.cause===v.cause)return 's` | yes | caught (2 failing) | — | A4; C2 |
| A4-b held task keeps the old sentence | `src/director.ts` | `    for(const t of this.currentTasks().filter(t=>t.reason==='delivery_` → `(deleted)` | yes | caught (1 failing) | — | A4 |
| A5-a never due again after a failure | `src/director.ts` | `due:!failed\|\|(tries<BODY_TRIES_MAX&&!(this.now()-Date.parse(pr.bodyTri` → `due:!failed` | yes | caught (1 failing) | — | A5 |
| B1-a resume ignores the review mode | `src/director.ts` | `return n+(['review','checks'].includes(t.resumePhase)?own:1+own);},0);` → `return n+(['review','checks'].includes(t.resumePhase)?1:2);},0);` | yes | caught (11 failing) | — | B1; B11c run table; B12c run table |
| B1-b run_limit counted | `src/director.ts` | `      if(t.reason==='run_limit')return n;⏎` → `(deleted)` | yes | caught (2 failing) | — | B24c run table; B24r run table |
| B1-c held task counted by its stale phase | `src/director.ts` | `      if(t.reason==='delivery_blocked'&&t.deliveryHeld)t={...t,...t.de` → `(deleted)` | yes | caught (2 failing) | — | B27c run table; B27r run table |
| B1-d execution in flight counts a review | `src/director.ts` | `if(mine)return n+(mine.kind==='execute'?own:0);` → `if(mine)return n+(mine.kind==='execute'?1:0);` | yes | caught (2 failing) | — | B03c run table; B07c run table |
| B1-e repair limit counted (the lead's row) | `src/director.ts` | `      if(t.state==='awaiting_owner'&&t.reason==='repair_limit')return ` → `(deleted)` | yes | caught (4 failing) | — | B23c run table; B23r run table; D6 (defence); D6 (red) |
| B2-a report names no free step | `src/cli.ts` | `const step=r.short&&r.left===0?d.freeStep():null;` → `const step=null as any;` | yes | caught (1 failing) | — | B2 |
| B2-b decision names no free step | `src/director.ts` | `const s=this.freeStep();return s?` → `const s=null as any;return s?` | yes | caught (1 failing) | — | B2 |
| B3-a once per plan | `src/director.ts` | `if(!ep\|\|ep.ended)this.tx(()=>{const k=` → `if(!ep)this.tx(()=>{const k=` | yes | caught (1 failing) | — | B3 |
| B3-b the end of an episode not seen by the step | `src/director.ts` | `if(ep&&!ep.ended&&!this.runsHeld())this.tx(()=>this.shortEnds('the run` → `(deleted)` | yes | caught (1 failing) | — | B3 |
| B3-c spend does not end the episode | `src/director.ts` | `this.event('runs_spend_chosen',{plan:p.hash,...rec});this.shortEnds('t` → `this.event('runs_spend_chosen',{plan:p.hash,...rec});` | yes | caught (1 failing) | — | B3 |
| B3-d an ended notice handed over | `src/director.ts` | `ownerNoticeEnded(e:any):boolean{if(!this.shortOver(e))return false;` → `ownerNoticeEnded(e:any):boolean{if(true)return false;` | yes | caught (1 failing) | caught | property |
| B4-a accept refused at the run limit | `src/director.ts` | `if(t.state==='needs_fix'\|\|(t.state==='awaiting_owner'&&['repair_limit'` → `if(t.state==='needs_fix'\|\|(t.state==='awaiting_owner'&&['repair_limit'` | yes | caught (1 failing) | — | B4 |
| B4-b report without accept at the run limit | `src/cli.ts` | `t.reason==='run_limit'&&d&&!d.unacceptable(t,{source:false})?EXIT.run_` → `false?EXIT.run_limit_acceptable:` | yes | caught (1 failing) | — | B4 |
| B5-a the episode never ends | `src/director.ts` | `if(!ep\|\|ep.ended)this.tx(()=>{const k=` → `if(!ep)this.tx(()=>{const k=` | yes | caught (1 failing) | caught | property |
| C1-a an identical file rewritten | `src/furnish.ts` | `if(was&&was.equals(Buffer.from(next)))return;` → `(deleted)` | yes | caught (5 failing) | — | A3; C1; C4 |
| C1-b the record always rewritten | `src/furnish.ts` | `if(!hadRecord?.equals(Buffer.from(record)))ops.push(` → `ops.push(` | yes | caught (5 failing) | — | A3; C1; C4 |
| C2-a read-only not a conflict | `src/furnish.ts` | `if(kind(p)==='file'&&!writable(p))conflicts.add(` → `if(false)conflicts.add(` | yes | caught (3 failing) | — | C2; C4 |
| C2-b the mode bits ignored | `src/furnish.ts` | `return (fs.statSync(p).mode&0o222)!==0;}` → `return true;}` | yes | caught (3 failing) | — | C2; C4 |
| C3-a what was written beside is left | `src/furnish.ts` | `catch(e){for(const t of written){try{w.remove(t);}catch{}}throw e;}` → `catch(e){throw e;}` | yes | caught (1 failing) | — | C3 |
| C3-b a replaced file loses its mode | `src/furnish.ts` | `mode=o.mode??(o.exists?fs.statSync(p).mode&0o777:undefined);` → `mode=o.mode;` | yes | caught (1 failing) | — | C3 |
| C4-a no --json | `src/cli.ts` | `if(has('check')&&has('json')){` → `if(false){` | yes | caught (4 failing) | — | C4 |
| C4-b install refreshes through ./director | `docs/install/install-0.13.2.sh` | `for M in "$@"; do node --experimental-strip-types --no-warnings "$PKG/` → `for M in "$@"; do (cd "$M" && ./director refresh) \|\| say` | yes | caught (2 failing) | — | A4; C4 |
| C4-c install reads standard error | `docs/install/install-0.13.2.sh` | `> "$JF" 2> "$EF"; RC=$?; set -e` → `> "$JF" 2>&1; RC=$?; set -e` | yes | caught (2 failing) | — | C4 |
| C4-d the lost execute bit not put back | `src/furnish.ts` | `else if((fs.statSync(join(dir,'director')).mode&0o777)!==0o755)ops.pus` → `else if(false)ops.push(` | yes | caught (1 failing) | — | C4 |
| C5-a install promises the next command | `docs/install/install-0.13.2.sh` | `the manager's next ./director collect starts the relay again; report a` → `the next ./director command starts the relay again.` | yes | caught (2 failing) | caught | C5; F |
| C5-b collect does not start the relay | `src/cli.ts` | `if(['approve','dispatch','verify','collect',` → `if(['approve','dispatch','verify',` | yes | caught (1 failing) | caught | C5 |
| C5-c nothing said when a watch is stopped | `docs/install/install-0.13.2.sh` | `      if [ "$KIND" = "watch" ]; then say "$M: a watch (pid $PID) is st` → `      if false; then say "$M: a watch (pid $PID) is stopped now.` | yes | SURVIVED (0 failing) | caught | C5 |
| D1-a five kept | `src/director.ts` | `export const UNREAD_KEPT = 50;` → `export const UNREAD_KEPT = 5;` | yes | caught (1 failing) | — | D1 |
| D1-b a resolution keeps five | `src/director.ts` | `listUpTo(gate.why,UNREAD_KEPT)` → `listUpTo(gate.why,5)` | yes | caught (1 failing) | — | D1 |
| D2-a verify skill silent | `skills/director-verify/SKILL.md` | ` A task verified by its checks alone (`"review": "checks"`) has no rev` → `(deleted)` | yes | caught (2 failing) | — | D2 |
| D2-b run skill silent | `skills/director-run/SKILL.md` | `   - A task verified by its checks alone (`"review": "checks"`) is ver` → `(deleted)` | yes | caught (2 failing) | — | D2 |

## Second verification by the lead (10 December 2026)

Seven mutants of the lead's own, each on its own copy (`/home/claude/scratch/v0132-verify/t-NAME`), each checked to load, run against
`tests/v0.13.2.test.ts` and `tests/v0.13.1.test.ts`. First run: five caught, two survived. Run again on fresh copies (`t-NAMEb`) after
two tests of the lead's (named "(lead)"): Q4 is caught; Q8 survives and is equivalent. Six of seven caught, one equivalent.

| Id | The change | First run | After the lead's tests |
|---|---|---|---|
| Q1 | the owner's `spend` does not end the shortage episode | caught (B3: a notice whose episode ended is not sent) | |
| Q2 | a task at the run limit is counted as needing runs | caught (run table B24r, B24c) | |
| Q3 | a task held by a delivery stop is counted as held, not as the state it goes back to | caught (run table B27r, B27c) | |
| Q4 | with no run left, a report whose checks have not run is not named as a step that spends none | **survived** | caught (B2 (lead)) |
| Q8 | the clean-tree condition of the `abandoned_work` clearing removed | **survived** | **survives, equivalent**: the branch before it raises the stop again whenever the abandoned task's work is in the tree, so the condition never decides; A2 (lead) states that the stop stands while any of that work is there |
| Q9 | a task held by a stop keeps the stop's old facts | caught (A4) | |
| Q10 | every episode of a plan shares one notice key | caught (B3: a shortage is an episode) | |

