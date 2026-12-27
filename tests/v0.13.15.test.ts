// v0.13.15: the relay outlives the manager's session. T3 (v0.1.18, ClaudeAdapter.ts) closes a Claude session about two minutes after its turn
// and kills what the session started: its process tree, and any process with the session's mark in its environment. `closeSession` below
// does the same. No T3 runs here, and launchctl is a script, except in the last test, which runs on macOS only and uses the real one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { labelOf, plistOf } from '../src/launchd.ts';
import { bin, lab } from './cli-lab.ts';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (what: () => boolean, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (what()) return true;
  return what();
};
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
const relay = (l: any) => {
  try {
    return JSON.parse(read(join(l.mgr, 'instance', 'relay.json'))) as { pid: number; by: string };
  } catch {
    return null;
  }
};
const events = (l: any, type: string) =>
  JSON.parse(l.director('status', '--json').stdout).events.filter((e: any) => e.type === type);

/**
 * A launchctl that keeps its jobs in a folder. As with the real one, the job is not its child: it hands the request to a process outside the
 * session (LAUNCHD below), which starts the job with the environment of its description only.
 */
const LAUNCHCTL = `#!/usr/bin/env node
const fs=require('fs'),path=require('path'),D=__dirname+'/jobs',[verb,...a]=process.argv.slice(2);
fs.mkdirSync(D,{recursive:true});if(process.env.IN_LAUNCHD)fs.appendFileSync(__dirname+'/calls',[verb,...a].join(' ')+'\\n');
if(!process.env.IN_LAUNCHD){const q=__dirname+'/'+process.pid;fs.writeFileSync(q+'.t',JSON.stringify([verb,...a]));fs.renameSync(q+'.t',q+'.ask');
 while(!fs.existsSync(q+'.answer'))Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,20);
 const r=JSON.parse(fs.readFileSync(q+'.answer','utf8'));fs.unlinkSync(q+'.answer');process.stdout.write(r.out);process.stderr.write(r.err);process.exit(r.status)}
const mode=fs.existsSync(__dirname+'/mode')?fs.readFileSync(__dirname+'/mode','utf8'):'';
const fail=(c,m)=>{console.error(m);process.exit(c)},job=t=>D+'/'+t.split('/').pop();
const alive=p=>{try{process.kill(p,0);return true}catch{return false}};
if(a[0].startsWith('user/'))fail(125,'Domain does not support specified action');
if(verb==='print'){if(!fs.existsSync(job(a[0])))fail(113,'Could not find service');const p=+fs.readFileSync(job(a[0]),'utf8');console.log('\\tstate = '+(p&&alive(p)?'running':'not running'));process.exit(0)}
if(verb==='bootout'){if(!fs.existsSync(job(a[0])))fail(3,'No such process');const p=+fs.readFileSync(job(a[0]),'utf8');fs.unlinkSync(job(a[0]));if(p&&alive(p))process.kill(p,'SIGTERM');process.exit(0)}
if(mode==='refuse')fail(5,'Bootstrap failed: 5: Input/output error');
const x=fs.readFileSync(a[1],'utf8'),un=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
fs.writeFileSync(__dirname+'/seen',JSON.stringify({file:a[1],mode:fs.statSync(a[1]).mode&0o777}));
const part=(k,t)=>new RegExp('<key>'+k+'</key><'+t+'>([\\\\s\\\\S]*?)</'+t+'>').exec(x)[1],all=(s,r)=>[...s.matchAll(r)];
const label=un(part('Label','string'));if(fs.existsSync(D+'/'+label))fail(5,'Bootstrap failed: 5: already there');
if(mode==='accept'){fs.writeFileSync(D+'/'+label,'0');process.exit(0)}
const argv=all(part('ProgramArguments','array'),/<string>([\\s\\S]*?)<\\/string>/g).map(m=>un(m[1]));
const env=Object.fromEntries(all(part('EnvironmentVariables','dict'),/<key>([\\s\\S]*?)<\\/key><string>([\\s\\S]*?)<\\/string>/g).map(m=>[un(m[1]),un(m[2])]));
const log=fs.openSync(un(part('StandardOutPath','string')),'a');
const c=require('child_process').spawn(argv[0],argv.slice(1),{env,cwd:un(part('WorkingDirectory','string')),detached:true,stdio:['ignore',log,log]});
fs.writeFileSync(D+'/'+label,String(c.pid));c.unref();
`;
const LAUNCHD = `const fs=require('fs');process.on('SIGTERM',()=>process.exit(0));
setInterval(()=>{for(const f of fs.readdirSync(__dirname).filter(x=>x.endsWith('.ask'))){const p=__dirname+'/'+f,a=JSON.parse(fs.readFileSync(p,'utf8'));fs.unlinkSync(p);
 const r=require('child_process').spawnSync(__dirname+'/launchctl',a,{encoding:'utf8',env:{PATH:process.env.PATH,IN_LAUNCHD:'1'}}),q=p.replace(/ask$/,'answer');
 fs.writeFileSync(q+'.t',JSON.stringify({status:r.status,out:r.stdout,err:r.stderr}));fs.renameSync(q+'.t',q)}},20);
`;
const rows = () =>
  spawnSync('ps', ['-A', '-o', 'pid=,ppid=,pgid='], { encoding: 'utf8' })
    .stdout.trim()
    .split('\n')
    .map(x => x.trim().split(/\s+/).map(Number));
const marked = (pid: number, mark: string) =>
  process.platform === 'linux'
    ? read(`/proc/${pid}/environ`).split('\0').includes(mark)
    : spawnSync('ps', ['-E', '-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout.includes(mark);
/** Runs commands inside a session as T3 starts one (its own process group, its mark in the environment) and closes it as T3 does. */
async function inSession(l: any, env: Record<string, any>, ...commands: string[][]) {
  const mark = `T3CODE_CLAUDE_CLI=${Math.random().toString(36).slice(2)}`,
    out = join(l.root, 'session.out'),
    before = new Set(rows().map(r => r[0])),
    line = commands
      .map(c => ['./director', ...c].map(x => `'${x.replaceAll("'", `'\\''`)}'`).join(' ') + ` >>'${out}' 2>&1`)
      .join(' && '),
    cli = spawn('/bin/sh', ['-c', `${line}; echo finished >>'${out}'; sleep 600`], {
      cwd: l.mgr,
      detached: true,
      stdio: 'ignore',
      env: { ...env, [mark.split('=')[0]]: mark.split('=')[1] }
    }),
    tree = new Set<number>();
  const look = () => {
    const now = rows();
    for (let more = true; more;) {
      more = false;
      for (const [pid, ppid] of now)
        if ((ppid === cli.pid || tree.has(ppid)) && !tree.has(pid)) {
          tree.add(pid);
          more = true;
        }
    }
    return now;
  };
  assert.ok(await until(() => (look(), read(out).includes('finished')), 40000), read(out));
  return {
    out: read(out),
    close() {
      const now = look();
      process.kill(-cli.pid!, 'SIGKILL');
      for (const [pid, , pgid] of now)
        if (tree.has(pid) || (!before.has(pid) && pid !== cli.pid && marked(pid, mark)))
          try {
            process.kill(pgid === pid ? -pid : pid, 'SIGKILL');
          } catch {}
    }
  };
}
const DIRECTION =
  'Since the last task: this is the first.\nFocus: the step.\nWatch: nothing else.\nDone when: c holds.';
function ready(launchctl: 'script' | 'real' | 'off') {
  const l = lab(),
    ctl = join(l.root, 'ctl');
  mkdirSync(ctl);
  writeFileSync(join(ctl, 'launchctl'), LAUNCHCTL);
  chmodSync(join(ctl, 'launchctl'), 0o755);
  writeFileSync(join(ctl, 'launchd.js'), LAUNCHD);
  const launchd =
    launchctl === 'script' ? spawn(process.execPath, [join(ctl, 'launchd.js')], { stdio: 'ignore' }) : null;
  // The scripted t3 with a version, for the check.
  const t3 = join(l.root, 't3-with-version');
  writeFileSync(
    t3,
    `#!/bin/sh\n[ "$1" = "--version" ] && { echo 0.1.18; exit 0; }\nexec '${join(l.root, 't3')}' "$@"\n`
  );
  chmodSync(t3, 0o755);
  const env: Record<string, any> = {
    ...process.env,
    T3_BIN: t3,
    FAKE_T3_WORLD: l.world,
    DIRECTOR_RELAY_INTERVAL: '1',
    DIRECTOR_LAUNCHCTL: { script: join(ctl, 'launchctl'), real: '/bin/launchctl', off: 'off' }[launchctl]
  };
  assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
  const a = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R');
  assert.equal(a.status, 0, a.stderr);
  writeFileSync(
    join(l.mgr, 'plans', 'p.json'),
    JSON.stringify({
      title: 'one step',
      readiness: { summary: 'nothing needed', items: [] },
      tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [{ id: 'c', argv: [process.execPath, '-e', '0'] }] }]
    })
  );
  const hash = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim();
  return {
    ...l,
    env,
    ctl,
    approve: ['approve', '--hash', hash, '--owner-said', 'نعم'],
    cmd: (...args: string[]) => spawnSync(join(l.mgr, 'director'), args, { encoding: 'utf8', env }),
    /** The manager's send, from outside the closed session and starting no relay. */
    dispatch() {
      const r = l.director('dispatch', '--task', 'T1', '--direction', DIRECTION);
      assert.equal(r.status, 0, r.stderr);
      return r.stderr as string;
    },
    calls: (verb: string) =>
      read(join(ctl, 'calls'))
        .split('\n')
        .filter(x => x.startsWith(verb)).length,
    woken: () => (l.read().messages.M ?? []).some((m: any) => /^\[DIRECTOR-EVENT/.test(m.text)),
    end() {
      const r = relay(l);
      if (r && alive(r.pid)) process.kill(r.pid, 'SIGKILL');
      if (launchctl === 'real')
        spawnSync('/bin/launchctl', [
          'bootout',
          `gui/${process.getuid!()}/${labelOf(join(l.mgr, 'instance', 'state.sqlite'))}`
        ]);
      launchd?.kill('SIGKILL');
      l.cleanup();
    }
  };
}

test('A: a relay started by the session is killed when T3 closes it, with a start and no end in its log: what the field trial saw', async () => {
  const l = ready('off');
  try {
    const s = await inSession(l, l.env, l.approve);
    assert.ok(
      await until(
        () => relay(l)?.by === 'session' && /^relay \d+ started/m.test(read(join(l.mgr, 'instance/relay.log')))
      )
    );
    const { pid } = relay(l)!;
    assert.match(l.cmd('report').stdout, /تعمل من جلسة المدير، وT3 ينهيها/);
    s.close();
    assert.ok(await until(() => !alive(pid)), 'T3 killed it');
    assert.doesNotMatch(read(join(l.mgr, 'instance/relay.log')), /^relay \d+ stopped/m);
    // The first command after the death says it.
    assert.match(
      l.dispatch(),
      /was killed without a clean stop.*It was started by your session, and T3 ends what a Claude session started/s
    );
    await sleep(3000);
    assert.equal(l.woken(), false, 'nothing wakes the manager');
    assert.equal(events(l, 'relay_died')[0].by, 'session');
  } finally {
    l.end();
  }
});

/** The same session and the same close, with the relay started by launchd: it lives, and it wakes the manager afterwards. */
async function outlives(launchctl: 'script' | 'real') {
  const l = ready(launchctl);
  try {
    const s = await inSession(l, l.env, l.approve);
    assert.doesNotMatch(s.out, /NOTE: macOS did not start/);
    assert.equal(relay(l)?.by, 'launchd', s.out);
    const { pid } = relay(l)!;
    assert.equal(marked(pid, 'T3CODE_CLAUDE_CLI'), false);
    assert.match(l.cmd('report').stdout, /تعمل، ويشغّلها macOS/);
    s.close();
    await sleep(1500);
    assert.ok(alive(pid), 'T3 does not find it');
    l.dispatch();
    assert.ok(await until(() => l.woken(), 20000), 'the manager is woken after its session was closed');
    assert.equal(relay(l)?.pid, pid, 'by the same relay');
    assert.equal(events(l, 'relay_died').length, 0);
    assert.match(l.cmd('watch', '--stop').stdout, /stopped/);
    assert.ok(await until(() => !alive(pid)));
    assert.match(
      read(join(l.mgr, 'instance/relay.log')),
      new RegExp(`^relay ${pid} stopped \\S+: a stop was asked`, 'm')
    );
    // The job that ended is still registered under its name: the next command starts a new one all the same.
    assert.equal(l.cmd('collect').status, 0);
    const again = relay(l)!;
    assert.ok(again.by === 'launchd' && again.pid !== pid && alive(again.pid));
  } finally {
    l.end();
  }
}
test('B: a relay started by launchd outlives the session and wakes the manager after T3 closed it', () =>
  outlives('script'));

test("C: the job's description: the whole environment without T3's mark, escaped, in a private file that is removed", async () => {
  const p = plistOf({
    label: 'l',
    argv: ['/n', 'a & <b>'],
    env: { PATH: '/x', K: 'a<&>"b', T3CODE_CLAUDE_CLI: 'mark', BAD: 'a\u0001b', T3CODE_THREAD_ID: 't' },
    cwd: '/c d',
    log: '/l'
  });
  assert.match(p, /<string>a &amp; &lt;b&gt;<\/string>/);
  assert.match(p, /<key>K<\/key><string>a&lt;&amp;&gt;"b<\/string>/);
  assert.match(p, /T3CODE_THREAD_ID/);
  assert.doesNotMatch(p, /T3CODE_CLAUDE_CLI|BAD/);
  assert.match(p, /<key>KeepAlive<\/key><false\/>/);
  const l = ready('script');
  try {
    assert.equal(l.cmd(...l.approve).status, 0);
    const seen = JSON.parse(read(join(l.ctl, 'seen')));
    assert.equal(seen.mode, 0o600);
    assert.equal(existsSync(seen.file), false);
  } finally {
    l.end();
  }
});

for (const [mode, why] of [
  ['refuse', /Bootstrap failed: 5/],
  ['accept', /nothing ran within 10 seconds/]
] as const)
  test(`D: when macOS does not start it (${mode}), the session does, it is said with the way out, and the next command does not wait again`, async () => {
    const l = ready('script');
    try {
      writeFileSync(join(l.ctl, 'mode'), mode);
      const a = l.cmd(...l.approve);
      assert.equal(a.status, 0);
      assert.match(a.stderr, /NOTE: macOS did not start the relay .*watch --check/);
      assert.match(a.stderr, why);
      const { pid, by } = relay(l)!;
      assert.equal(by, 'session');
      assert.ok(alive(pid));
      assert.match(l.cmd('report').stdout, /لم يشغّلها macOS: .*watch --check/);
      const n = l.calls('bootstrap');
      process.kill(pid, 'SIGKILL');
      assert.ok(await until(() => !alive(pid)));
      l.cmd('collect');
      assert.equal(l.calls('bootstrap'), n, 'not asked again within half an hour');
      assert.ok(alive(relay(l)!.pid));
      // The owner puts it right and says so with the check: launchd is used again at once.
      writeFileSync(join(l.ctl, 'mode'), '');
      assert.equal(l.cmd('watch', '--check').status, 0);
      const last = relay(l)!.pid;
      process.kill(last, 'SIGKILL');
      assert.ok(await until(() => !alive(last)));
      l.cmd('collect');
      assert.equal(relay(l)!.by, 'launchd');
    } finally {
      l.end();
    }
  });

async function check(launchctl: 'script' | 'real') {
  const l = ready(launchctl);
  try {
    const ok = l.cmd('watch', '--check');
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /OK: macOS runs it, outside any T3 session/);
    assert.equal(existsSync(join(l.mgr, 'instance', 'relay-check.json')), false);
    assert.equal(relay(l), null, 'the check starts no relay');
    l.env.T3_BIN = join(l.root, 'no-t3');
    const bad = l.cmd('watch', '--check');
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /cannot run the relay for this manager: the T3 command: .*Privacy & Security/);
    assert.deepEqual(
      events(l, 'relay_launchd').map((e: any) => e.ok),
      [true, false]
    );
  } finally {
    l.end();
  }
}
test('E: watch --check says whether macOS can run the relay and what it cannot reach', () => check('script'));

test('F: without launchd the check says so and the relay starts as before', () => {
  const l = ready('off');
  try {
    assert.match(l.cmd('watch', '--check').stdout, /This is not macOS/);
    assert.doesNotMatch(l.cmd(...l.approve).stderr, /macOS/);
    assert.equal(relay(l)!.by, 'session');
  } finally {
    l.end();
  }
});

const mac = process.platform === 'darwin' ? false : 'macOS only';
test(
  'G: on macOS, with the real launchd: the relay outlives the closed session and wakes the manager',
  { skip: mac },
  () => outlives('real')
);
test('H: on macOS, with the real launchd: the check', { skip: mac }, () => check('real'));
