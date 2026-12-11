# v0.13.1: mutants

Each mutant was made on its own copy of the finished tree under `/home/claude/scratch/v0131-work/mutants/<id>/` (the tree copied, `node_modules`
linked), one exact replacement in one file; the copy was checked to load (`src/cli.ts help` exits 0, and `bash -n` for the install script)
before its tests ran. The runner is `/home/claude/scratch/v0131-work/tools/mutants.py`; the results are
`/home/claude/scratch/logs/v0131/20-mutants.jsonl` (first pass, all 48) and `21-mutants-second.jsonl` (the survivors and the
mutants whose tests changed, after the tests they led to); each copy keeps its own `mutant-test.log`. At least one mutant per numbered item
of A to E, and F. "Caught by" names the first failing tests (the test's name up to its colon).

| Mutant | File | Change | Loads | First pass | Second pass | Caught by |
|---|---|---|---|---|---|---|
| A1-a conflicts ignored | `src/furnish.ts` | `const d=decide(dir,pkg);if(d.conflicts.length)throw new Refused(d.conf` → `const d=decide(dir,pkg);if(false)throw new Refused(d.conflicts);` | yes | caught | — | A1 |
| A1-b folders on the way not checked | `src/furnish.ts` | `if(k!=='absent'&&k!=='dir')conflicts.add(`${p}: ${k==='file'?'a file':` → `(deleted)` | yes | caught | — | A1 |
| A1-c a folder where a file goes is not a conflict | `src/furnish.ts` | `if(k==='dir')conflicts.add(`${rel}: a folder where refresh writes a fi` → `(deleted)` | yes | caught | — | A1 |
| A2-a the index before the guides | `src/furnish.ts` | ` ops.push({kind:'dir',rel:'guides'});⏎` → ` place('AGENTS.md',tpl('AGENTS.md'),'x');ops.push({kind:'dir',rel:'gui` | yes | caught | — | A2 |
| A2-b the record before the index | `src/furnish.ts` | `for(const [from,to] of [['tool-docs.md','tool-docs.md'],['README.md','` → `for(const [from,to] of [['tool-docs.md','tool-docs.md'],['README.md','` | yes | caught | — | A2 |
| A3-a check writes | `src/cli.ts` | `  if(has('check')){const v=decide(dir,PACKAGE);` → `  if(has('check')&&false){const v=decide(dir,PACKAGE);` | yes | caught | — | A1; A3 |
| A3-b check lists nothing | `src/furnish.ts` | ` return out;}⏎export class Refused` → ` return [];}⏎export class Refused` | yes | caught | — | A3 |
| A4-a install: a conflict does not stop | `docs/install/install-0.13.1.sh` | `[ -z "$BAD" ] \|\| stop "a refresh by` → `[ -z "$BAD" ] \|\| say "a refresh by` | yes | caught | caught | A4 |
| A4-b install: stop at the first refresh that fails | `docs/install/install-0.13.1.sh` | `(cd "$M" && ./director refresh) \|\| say "refresh failed in $M (above)"` → `(cd "$M" && ./director refresh) \|\| stop "refresh failed in $M (above)"` | yes | caught | caught | A4 |
| A4-c install: DONE whatever the check | `docs/install/install-0.13.1.sh` | `  said_stopped⏎  exit 1⏎fi⏎` → `  said_stopped⏎fi⏎` | yes | caught | caught | A4 |
| B1-a the run decision not printed | `src/director.ts` | `    if(held)return `Your move: ${this.runsSaid(runs!)}`;⏎` → `(deleted)` | yes | caught | — | B1; B3; C1; item 28 |
| B1-b the report names no spend | `src/cli.ts` | `(1) صرف الباقي بالترتيب: تُسجَّل كلماته بـ ./director spend --owner-sa` → `(1) صرف الباقي بالترتيب، وعند الحد` | yes | caught | — | B1 |
| B2-a spend when not short | `src/director.ts` | `      if(!r.short)throw new Error(`the runs left cover the plan` → `      if(false)throw new Error(`the runs left cover the plan` | yes | caught | — | B2 |
| B2-b spend twice | `src/director.ts` | `      if(this.spent())throw new Error(`the owner's choice` → `      if(false)throw new Error(`the owner's choice` | yes | caught | — | B2 |
| B2-c report shows no words | `src/cli.ts` | `اختار المالك صرف الباقي: «${chose.ownerSaid}»` → `اختار المالك صرف الباقي` | yes | caught | — | B2 |
| B3-a sends not refused | `src/director.ts` | `    if(this.runsHeld())throw new Error(`${this.runsSaid()} Nothing was` → `};` | yes | caught | — | B3; item 28 |
| B3-b the engine lead sends | `src/director.ts` | `        if(this.runsHeld()){const r=this.runs()!,id=`runs-short:${hash` → `        if(false){const r=this.runs()!,id=`runs-short:${hash}`;` | yes | caught | — | B3 |
| B3-c noted every step | `src/director.ts` | `if(!this.get('inbox',id))this.tx(()=>{this.eventOnce(id,` → `this.tx(()=>{this.eventOnce(id,` | yes | caught | — | B3 |
| B3-d held at zero runs left | `src/director.ts` | `runsHeld():boolean{const r=this.runs();return !!r&&r.short&&r.left>0&&` → `runsHeld():boolean{const r=this.runs();return !!r&&r.short&&!this.spen` | yes | SURVIVED | caught | B3 (guard) |
| B4-a accept dropped from the exits | `src/director.ts` | `    const take=t?` (3) if the owner takes` → `    const take=false?` (3) if the owner takes` | yes | caught | — | item 28 |
| C1-a no tip with a task open | `src/director.ts` | `const open=list.ok?list.value:[],tip=open.length?undefined:G.remoteTip` → `const open=list.ok?list.value:[],tip=open.length\|\|observe?undefined:G.` | yes | caught | — | C1 |
| C1-b no destinations with a task open | `src/director.ts` | `const dest=branchHead!==rec.head\|\|!repo?G.pushDestinations(cwd,dl.remo` → `const dest=!observe&&(branchHead!==rec.head\|\|!repo)?G.pushDestinations` | yes | caught | — | C1; T3 |
| C2-a push_destination not cleared | `src/director.ts` | `if([...PROVEN_STOPS,'gh_unavailable'].includes(was)&&!(was==='pr_merge` → `if([...PROVEN_STOPS.filter(c=>c!=='push_destination'),'gh_unavailable'` | yes | caught | — | C3; T3 |
| C2-b pr_merged cleared by merged | `src/director.ts` | `&&!(was==='pr_merged'&&v.act==='merged'))` → `&&true)` | yes | caught | — | C2 |
| C2-c merged clears nothing | `src/director.ts` | `&&!(was==='pr_merged'&&v.act==='merged'))` → `&&['write','adopt','delivered','create'].includes(v.act))` | yes | caught | — | T2 |
| C2-d same cause rewritten | `src/director.ts` | `    if(v.act==='stop'&&observe&&rec.blocked?.cause===v.cause)return th` → `(deleted)` | yes | caught | — | C2 |
| C2-e a failed reading stops with a task open | `src/director.ts` | `if(v.act==='stop'&&v.unread&&(proven\|\|observe))` → `if(v.act==='stop'&&v.unread&&proven)` | yes | caught | — | C1 |
| C2-f writes with a task open | `src/director.ts` | `    if(observe){const was=this.deliveryRecord().blocked?.cause;` → `    if(observe&&v.act!=='write'){const was=this.deliveryRecord().block` | yes | caught | — | A (e); A (e) (lead); C3; T3 |
| C4-a next try under a stop | `src/director.ts` | `const tries=!rec.blocked&&this.currentTasks().length>0` → `const tries=this.currentTasks().length>0` | yes | caught | — | T4 |
| C5-a no host on --repo | `src/delivery.ts` | `export const hosted = (repo: string) => `${GH_HOST}/${repo}`;` → `export const hosted = (repo: string) => repo;` | yes | caught | — | C2; C3; T2; T3 |
| C5-b auth status without host | `src/delivery.ts` | `['auth', 'status', '--hostname', GH_HOST]` → `['auth', 'status']` | yes | caught | — | T5 |
| C5-c gh asked without a repository | `src/delivery.ts` | `  if (!repo) return UNNAMED;⏎  const r = gh(cwd, ['pr', 'list',` → `  const r = gh(cwd, ['pr', 'list',` | yes | SURVIVED | caught | T5 |
| D1-a not approved: a send printed | `src/director.ts` | `    if(c?.approved!==plan.hash){⏎` → `    if(c?.approved!==plan.hash&&false){⏎` | yes | caught | — | D1 |
| D1-b paused: a send printed | `src/director.ts` | `    if(c.paused)return 'Your move: the plan is paused` → `    if(false)return 'Your move: the plan is paused` | yes | caught | — | D1 |
| D1-c a run in flight: a send printed | `src/director.ts` | `    if(open){const owner=tasks.find(x=>x.id===open.taskId);` → `    if(open&&false){const owner=tasks.find(x=>x.id===open.taskId);` | yes | caught | — | D1 |
| D1-d amendment waiting: the final account | `src/director.ts` | `if(tasks.length&&tasks.every(x=>SETTLED.includes(x.state))){const am=t` → `if(tasks.length&&tasks.every(x=>SETTLED.includes(x.state))){const am=n` | yes | caught | — | D1 |
| D1-e another task due: a send printed | `src/director.ts` | `    if(due&&due.id!==t?.id)return` → `    if(false)return` | yes | caught | — | D1 |
| D2-a resolutions of every plan | `src/director.ts` | `a.taskId===id&&a.planHash===t.planHash&&a.resolution` → `a.taskId===id&&a.resolution` | yes | caught | — | D2 |
| D2-b twins of every plan | `src/director.ts` | `&&this.planOf(x)===this.planOf(e)&&` → `&&` | yes | caught | — | D2 |
| D2-c runs in flight of every plan | `src/director.ts` | `UNSETTLED.includes(a.state)&&a.planHash===plan.hash);   // v0.13.1 (D2` → `UNSETTLED.includes(a.state));   // v0.13.1 (D2)` | yes | SURVIVED | SURVIVED | — |
| E1-a map guide says every note was reviewed | `templates/manager/guides/map-and-skills.md` | `A note enters the map only when its task becomes `verified_done`: afte` → `A note enters the map only when its task becomes `verified_done`, afte` | yes | caught | — | E1; E2; E3 |
| E1-b final account without checks only | `skills/director-run/SKILL.md` | `(read the kind of verification from the record before you describe a r` → `(machine checks plus review, or review only)` | yes | caught | — | E1; E3 |
| E2-a row without the map moment | `templates/manager/AGENTS.md` | `; when `./director report` says a file a map note relies on changed \|` → ` \|` | yes | caught | — | E2; E3 |
| E2-b the old sentence above the index | `templates/manager/AGENTS.md` | `Read it at its moment, before you act. The four guides and the run ski` → `Read it at its moment, before you act; a file's first line says the sa` | yes | caught | — | E2 |
| E3-a the review's clause removed | `templates/manager/guides/start.md` | `; if the owner picks the same family, say what that costs and do as th` → `(deleted)` | yes | caught | — | E3 |
| E3-b a listed sentence changed | `skills/director-run/SKILL.md` | `(stop waiting and tell the owner what it says; `guides/stops.md`)` → `(stop waiting and tell the owner)` | yes | caught | — | E3 |
| F-a nothing named after DONE | `docs/install/install-0.13.1.sh` | `CONSTRAINTS.md.new."⏎said_stopped⏎` → `CONSTRAINTS.md.new."⏎` | yes | SURVIVED | caught | F |
| F-b every process called the relay | `docs/install/install-0.13.1.sh` | `KIND="relay"; case "$(ps -o args= -p "$PID" 2>/dev/null)" in` → `KIND="relay"; case "" in` | yes | caught | caught | F |

## The survivors of the first pass, and what they led to

- (Not a survivor, tightened with F-a:) A4 found `exit 1` anywhere in step 6 and looked for `DONE:`, which `NOT DONE:` also matches; it
  now reads the block of the managers that are not whole (NOT DONE, `exit 1`, before the final `DONE`). A4-a to A4-c caught again.
- **B3-d** (the hold also at zero runs left, so the limit itself never stops a send and `spend` is refused there: no way out): every test
  that reached zero left had recorded a choice first. New test "B3 (guard): with no run left the limit stops the send as before".
- **C5-c** (`gh pr list` asked without a named repository): the engine never reaches it (`publish` stops `push_destination` first); T5 now
  calls the four gh functions with no repository and asserts that gh is not called.
- **F-a** (nothing named after `DONE`): the test found `said_stopped` after `NOT DONE:`; it now reads after the final `DONE:` line.
- **D2-c** (the run in flight counted for `runs()` from every plan) survives: it is equivalent. `setPlan` refuses while an attempt is
  unsettled and an amendment moves its attempts to the new hash, so an unsettled attempt of another plan cannot exist with the API; the
  filter is kept for the rule (design note, table D.2). No test was written that forges such a record.

Not mutated separately: the 17 stops of C.3 (each has its own test and the C1/C2 mutants above remove the reading those tests need); the
sentences of the guides beyond E3-a and E3-b (every one is read by E3).

## Second verification by the lead (9 December 2026)

Nine mutants of the lead's own, each on its own copy (`/home/claude/scratch/v0131-verify/t-NAME`), each checked to load, run against
`tests/v0.13.1.test.ts`, `tests/v0.10.0.test.ts` and `tests/v0.12.5.test.ts`. All nine caught.

| Id | The change | Caught by |
|---|---|---|
| N1 | `deliver` with a task open goes on to the door | 20 tests (A (e), T3, C1, C3, ...): a write command in the log |
| N2 | a reading with a task open clears `pr_merged` too | A (e) cannot prove the stop gone; C2 |
| N3 | with a task open the push destinations are not read | A (e); T3; C1 |
| N4 | the engine's lead does not wait for the owner's choice | B3 |
| N5 | a task at its repair limit counts two runs again | D6 (red) and D6 (defence), by the lead's assertions |
| N6 | `spend` is taken when the runs are not short | D6 (red); B2 |
| N7 | the index is written before the guides' folder is made | A2 |
| N8 | `gh auth status` is asked without its host | T5 |
| N13 | the manager's send is not refused while the runs wait for the owner | B3 |

