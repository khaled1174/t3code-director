// Opt-in acceptance against the already-created owned disposable T3 lab only.
import { writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { Director } from '../src/director.ts';
import { CliAdapter } from '../src/t3.ts';

const base = resolve('.director/live/control');
const d = new Director(join(base, 'state.sqlite'));
const adapter = new CliAdapter(d);
try {
  const b = d.binding();
  if (
    b.projectId !== '3e56ce49-4117-4189-9b15-6ec51c0aa953' ||
    b.manager.projectId !== '922f6716-431c-4ce6-97c2-50e59de55f92'
  )
    throw new Error('Not the owned lab; refusing');
  const original = d.currentTasks();
  if (original.some(t => t.state !== 'verified_done')) throw new Error('Prior lab must be complete');
  let foreignRejected = false;
  try {
    await adapter.readExpected(b.manager.threadId, {
      projectId: b.projectId,
      environmentId: b.environmentId,
      workspace: b.root
    });
  } catch (e: any) {
    if (!/project or thread mismatch/.test(e.message)) throw e;
    foreignRejected = true;
  }
  if (!foreignRejected) throw new Error('Foreign project was accepted');
  writeFileSync(
    join(base, 'original-completion.json'),
    JSON.stringify(
      {
        tasks: original,
        attempts: d.all('attempt'),
        progress: JSON.parse(readFileSync(join(base, 'progress.json'), 'utf8'))
      },
      null,
      2
    )
  );
  const p = {
    title: 'Final hardened transport and independent verification — owned lab',
    allowedModels: ['claude-opus-5-5'],
    maxRuns: 2,
    maxRepairs: 0,
    tasks: [
      {
        id: 'F1',
        goal: 'Read-only validation: value.txt must be beta and summary.md must be done. Do not modify any file. Inspect the two files, run the approved check, then return the required JSON.',
        criteria: ['AC1'],
        checks: [
          {
            id: 'AC1',
            argv: [
              process.execPath,
              '-e',
              "const f=require('node:fs'),a=require('node:assert/strict');a.equal(f.readFileSync('value.txt','utf8').trim(),'beta');a.equal(f.readFileSync('summary.md','utf8').trim(),'done')"
            ]
          }
        ]
      }
    ]
  };
  d.approve(d.setPlan(p));
  let complete = false;
  for (let i = 0; i < 90; i++) {
    await d.tick(adapter, { advance: true });
    const task = d.task('F1');
    console.log(JSON.stringify({ tick: i, state: task.state, reason: task.reason }));
    if (task.state === 'verified_done') {
      complete = true;
      break;
    }
    if (['blocked_external', 'awaiting_owner'].includes(task.state))
      throw new Error('Live check needs attention; not retrying');
    await new Promise(r => setTimeout(r, 3000));
  }
  if (!complete) throw new Error('Bounded final live check did not complete');
  await d.tick(adapter);
  const result = {
    date: new Date().toISOString(),
    foreignRejected,
    tasks: d.currentTasks(),
    attempts: d.all('attempt'),
    notifications: d.all('inbox'),
    evidence: d.all('evidence')
  };
  writeFileSync(join(base, 'final-live-result.json'), JSON.stringify(result, null, 2));
  console.log(
    JSON.stringify({ result: 'verified_done', foreignRejected, workerRunsAcrossBothPlans: result.attempts.length })
  );
} finally {
  d.close();
}
