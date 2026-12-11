// Explicit, owned T3 acceptance lab. Never imported by default tests.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { Director } from '../src/director.ts';
import { CliAdapter, cliCall } from '../src/t3.ts';
const base = resolve('.director/live/control'),
  state = join(base, 'state.sqlite'),
  progressFile = join(base, 'progress.json');
const progress: any = existsSync(progressFile)
  ? JSON.parse(readFileSync(progressFile, 'utf8'))
  : { injected: false, replaced: false };
const d = new Director(state),
  a = new CliAdapter(d),
  call = cliCall(process.env.T3_BIN ?? '/Users/owner/.t3/bin/t3');
const firstHalf = process.argv.includes('--first-half');
try {
  for (let i = 0; i < 200; i++) {
    const live = d
      .status()
      .attempts.find((x: any) => x.kind === 'execute' && x.taskId === 'L1' && x.state === 'running');
    if (live && !progress.injected) {
      const observed = await a.observe(live.threadId, live.runId);
      if (observed.status === 'completed' && observed.hasLiveChildren === false && observed.result) {
        writeFileSync(join(d.binding().root, 'value.txt'), 'INJECTED TEST FAULT');
        progress.injected = true;
        console.log('Injected owned test fault before result acceptance');
      }
    }
    await d.tick(a);
    let t = d.task('L1');
    if (
      !progress.replaced &&
      t.state === 'reported_done' &&
      t.checkEvidence &&
      d.get('evidence', t.checkEvidence)?.passed
    ) {
      const r = await call([
        'thread',
        'start',
        d.binding().projectId,
        'Owned disposable integration lab. You are the replacement executor for this lab only. No tools or edits needed now. Reply READY. Later obey the scoped task and return the exact JSON identities.',
        '--title',
        'Director lab replacement',
        '--provider',
        'claudeAgent',
        '--model',
        'claude-opus-5-5',
        '--option',
        'effort=low',
        '--json'
      ]);
      if (!r.threadId) throw new Error('replacement missing id');
      const old = d.all('session').find((s: any) => s.role === 'executor' && s.active);
      if (old) d.retireSession(old.threadId);
      d.registerSession({
        threadId: r.threadId,
        projectId: d.binding().projectId,
        workspace: d.binding().root,
        role: 'executor',
        model: 'claude-opus-5-5'
      });
      progress.replaced = true;
      progress.replacementThreadId = r.threadId;
      console.log('Replacement executor registered', r.threadId);
    }
    writeFileSync(progressFile, JSON.stringify(progress, null, 2));
    if (firstHalf && progress.injected && t.state === 'needs_fix') {
      console.log('CHECKPOINT: verified failure saved; stop relay process before repair');
      break;
    }
    try {
      await d.tick(a, { advance: true });
    } catch (e: any) {
      if (!/busy/.test(e.message)) throw e;
    }
    const s = d.status();
    console.log(
      JSON.stringify({
        tick: i,
        tasks: s.tasks.map((t: any) => ({ id: t.id, state: t.state, repairs: t.repairs, reason: t.reason })),
        workerRuns: s.attempts.length
      })
    );
    if (s.tasks.every((t: any) => t.state === 'verified_done')) {
      progress.complete = true;
      writeFileSync(progressFile, JSON.stringify(progress, null, 2));
      break;
    }
    if (s.tasks.some((t: any) => t.state === 'blocked_external' || t.state === 'delivery_unknown'))
      throw new Error('Live lab paused on unresolved external state; inspect state, do not resend');
    await new Promise(r => setTimeout(r, 3000));
  }
  if (!firstHalf && !progress.complete) throw new Error('Live acceptance did not complete in its bounded window');
} finally {
  d.close();
}
