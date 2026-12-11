// Reads each manager folder's record without changing it and says whether the package they share can be replaced now.
// Usage: node preinstall-check.mjs [--relay-must-be-stopped] MANAGER_FOLDER...
//        node preinstall-check.mjs --hold MANAGER_FOLDER...
// Exit 0: nothing in flight. Exit 1: work in flight (or a relay alive with --relay-must-be-stopped). Exit 3: a record, or a row in it,
// could not be read. Lines starting with RELAY name a folder whose relay process is alive.
// Work in flight includes a command that holds the record's lease: a dispatch holds it while it waits for T3, before the attempt is
// written. A lease held for a moment (the relay's look every few seconds) is waited out, up to PD_LEASE_WAIT_MS (default 10000).
// v0.11.3: the holder and the rows are read together, in one read transaction, after that wait: an attempt that began while the check
// waited is seen.
// --hold (v0.11.3): for every folder, in one write transaction, confirms that no live process holds the record, that no attempt or check
// is unsettled and that no relay runs, and writes this process as the holder (the row the engine writes: lease id=1, pid, token). Every
// engine command that starts or settles work takes that row and finds it held by a live process: it says `instance busy`. All or
// nothing: if one folder fails, the rows already taken are removed and it exits 1 (3 when a record cannot be read). When all are held it
// prints one line starting with "HELD " and stays alive; on SIGTERM, SIGINT, SIGHUP or the end of its stdin it removes its own rows (by
// token) and exits 0. Killed outright, its rows name a dead process, which the engine treats as no holder. It creates nothing: a folder
// with no record has nothing to hold, and a record without a lease table is refused.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const args = process.argv.slice(2), strict = args.includes('--relay-must-be-stopped'), hold = args.includes('--hold'), dirs = args.filter(a => !a.startsWith('--'));
if (!dirs.length) { console.error('name at least one manager folder'); process.exit(3); }
let inFlight = false, unreadable = false, relayAlive = false;
const alive = (pid) => { try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const waitMs = () => Number(process.env.PD_LEASE_WAIT_MS ?? 10000);
const relayOf = (dir) => { try { const r = JSON.parse(readFileSync(join(dir, 'instance', 'relay.json'), 'utf8')); if (Number.isInteger(r.pid)) { process.kill(r.pid, 0); return r.pid; } } catch {} return null; };
/** What one record says, from a holder and rows read in the same transaction. Prints its lines; returns whether it may be replaced. */
function judge(dir, holder, rows) {
  // A row whose state cannot be read could be a run in flight: it stops the install, it is not skipped.
  const bad = rows.filter(r => { try { JSON.parse(r.value); return false; } catch { return true; } });
  if (bad.length) { for (const r of bad.slice(0, 5)) console.log(`${dir}: ${r.kind} ${r.id} cannot be read (its state is not valid JSON); look at it before replacing the package`); return { unreadable: true }; }
  if (holder) console.log(`${dir}: a command (pid ${holder}) holds this manager's record; let it finish, then run this again`);
  const of = k => rows.filter(r => r.kind === k).map(r => JSON.parse(r.value));
  const plan = of('plan')[0] ?? null, tasks = of('task').filter(t => !plan || t.planHash === plan.hash);
  const attempts = of('attempt').filter(a => ['prepared', 'unknown', 'running'].includes(a.state)), jobs = of('check-job').filter(j => ['prepared', 'started'].includes(j.state));
  const counts = {}; for (const t of tasks) counts[t.state] = (counts[t.state] ?? 0) + 1;
  const pid = relayOf(dir);
  console.log(`${dir}: tasks ${JSON.stringify(counts)}; unsettled attempts ${attempts.length}; checks running ${jobs.length}; relay ${pid ? `alive (pid ${pid})` : 'not running'}`);
  for (const a of attempts) console.log(`  attempt ${a.id} (${a.kind} of ${a.taskId}) is ${a.state}`);
  for (const j of jobs) console.log(`  check job ${j.id ?? ''} is ${j.state}`);
  if (pid) console.log(`RELAY ${dir}`);
  return { inFlight: !!holder || attempts.length > 0 || jobs.length > 0, relay: !!pid };
}
const ROWS = "SELECT kind,id,value FROM records WHERE kind IN ('attempt','check-job','task','plan')";
const holderOf = (db) => { const l = db.prepare('SELECT pid FROM lease WHERE id=1').get(); return l && alive(l.pid) ? Number(l.pid) : null; };

if (!hold) {
  for (const dir of dirs) {
    const state = join(dir, 'instance', 'state.sqlite');
    if (!existsSync(join(dir, 'director'))) { console.log(`${dir}: not a manager folder (no ./director)`); unreadable = true; continue; }
    if (!existsSync(state)) { console.log(`${dir}: no record yet (nothing to protect)`); continue; }
    let rows, holder = null;
    try { const db = new DatabaseSync(state, { readOnly: true }); try { db.exec('PRAGMA busy_timeout=2000');
        for (const until = Date.now() + waitMs(); holderOf(db) && Date.now() < until;) sleep(250);
        // The decision is made from what is there after the wait: holder and rows from one snapshot of the record.
        db.exec('BEGIN'); try { holder = holderOf(db); rows = db.prepare(ROWS).all(); } finally { db.exec('COMMIT'); }
      } finally { db.close(); } }
    catch (e) { console.log(`${dir}: the record could not be read: ${e.message}`); unreadable = true; continue; }
    const v = judge(dir, holder, rows);
    if (v.unreadable) { unreadable = true; continue; }
    if (v.inFlight) inFlight = true; if (v.relay) relayAlive = true;
  }
  process.exit(unreadable ? 3 : inFlight || (strict && relayAlive) ? 1 : 0);
}

// ------------------------------------------------------------------ --hold
const token = randomUUID(), held = [];
const release = () => { for (const h of held.splice(0)) { try { h.db.prepare('DELETE FROM lease WHERE id=1 AND token=?').run(token); h.db.close(); } catch (e) { console.log(`${h.dir}: could not let go of the record: ${e.message}`); } } };
let refused = 0;
for (const dir of dirs) {
  const state = join(dir, 'instance', 'state.sqlite');
  if (!existsSync(join(dir, 'director'))) { console.log(`${dir}: not a manager folder (no ./director)`); unreadable = true; break; }
  if (!existsSync(state)) { console.log(`${dir}: no record yet (nothing to hold)`); continue; }
  let db = null;
  try {
    db = new DatabaseSync(state); db.exec('PRAGMA busy_timeout=5000');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('lease','records')").all().map(r => r.name);
    if (!tables.includes('lease') || !tables.includes('records')) { console.log(`${dir}: this record has no ${tables.includes('records') ? 'lease' : 'records'} table, so its record cannot be held; nothing was created or changed. Run any ./director command there once with this package's version, then run this again`); unreadable = true; db.close(); break; }
    for (let until = Date.now() + waitMs(); ;) {
      db.exec('BEGIN IMMEDIATE');
      let holder, rows;
      try { holder = holderOf(db); rows = db.prepare(ROWS).all(); } catch (e) { db.exec('ROLLBACK'); throw e; }
      // A lease held for a moment (the relay's look) is waited out; the transaction is not kept open while waiting.
      if (holder && Date.now() < until) { db.exec('ROLLBACK'); sleep(250); continue; }
      const v = judge(dir, holder, rows);
      if (v.unreadable || v.inFlight || v.relay) { db.exec('ROLLBACK'); if (v.unreadable) unreadable = true; else refused++; if (v.relay && !v.inFlight) console.log(`${dir}: its relay is running; stop it (./director watch --stop) first`); break; }
      db.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid, token); db.exec('COMMIT');
      held.push({ dir, db }); db = null; break;
    }
    if (db) { db.close(); db = null; }
  } catch (e) { console.log(`${dir}: the record could not be read: ${e.message}`); unreadable = true; try { db?.close(); } catch {} }
  if (unreadable || refused) break;
}
if (unreadable || refused) {
  release();
  console.log(`NOT HELD: no manager's record is held (${unreadable ? 'a record could not be read' : 'work is in flight or a relay runs'}; see above)`);
  process.exit(unreadable ? 3 : 1);
}
// The ways to be told to let go are in place before the line that says the records are held: whoever reads that line may answer it at
// once (the install script's release, a Ctrl-C), and a signal that arrived before its handler would end this process without the release.
let done = false;
const finish = () => { if (done) return; done = true; release(); process.exit(0); };
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, finish);
process.stdin.on('end', finish); process.stdin.on('error', finish); process.stdin.on('data', () => {}); process.stdin.resume();
// One line, written straight to the descriptor so that it is out before anything waits on it.
writeSync(1, `HELD ${held.length} manager record(s) by pid ${process.pid}${held.length ? ': ' + held.map(h => h.dir).join(' ') : ' (none had a record)'}\n`);
