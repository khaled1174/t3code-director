// Offline executable demonstration. No T3, provider or network calls.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Director } from '../src/director.ts';
import type { Adapter, Observation } from '../src/director.ts';

const directory = mkdtempSync(join(tmpdir(), 'project-director-demo-'));
const root = join(directory, 'target'),
  management = join(directory, 'manager');
mkdirSync(root);
mkdirSync(management);
let director = new Director(join(directory, 'state.sqlite'));
const observations = new Map<string, Observation>();
const sent: Array<{ threadId: string; runId: string; marker: string }> = [];
const adapter: Adapter = {
  async inspect(threadId) {
    return {
      threadId,
      projectId: threadId === 'manager' ? 'management' : 'target',
      environmentId: 'demo',
      workspace: threadId === 'manager' ? management : root,
      status: 'completed',
      hasLiveChildren: false,
      model: 'offline-demo'
    };
  },
  async send(threadId, _prompt, marker) {
    const runId = `demo-${sent.length + 1}`;
    sent.push({ threadId, runId, marker });
    observations.set(runId, { runId, status: 'running', hasLiveChildren: false });
    return { threadId, runId };
  },
  async observe(_threadId, runId) {
    return observations.get(runId)!;
  },
  async reconcile(threadId, marker) {
    return sent.find(x => x.threadId === threadId && x.marker === marker) ?? null;
  }
};
try {
  director.bind({
    environmentId: 'demo',
    projectId: 'target',
    root,
    manager: { threadId: 'manager', projectId: 'management', workspace: management },
    sessions: [
      { threadId: 'worker', projectId: 'target', workspace: root, role: 'executor' },
      { threadId: 'reviewer', projectId: 'target', workspace: root, role: 'reviewer' }
    ]
  });
  director.approve(
    director.setPlan({
      title: 'Offline three-task demonstration',
      maxRuns: 10,
      maxRepairs: 2,
      allowedModels: ['offline-demo'],
      tasks: [1, 2, 3].map(n => ({
        id: `T${n}`,
        goal: `Produce result ${n}`,
        dependsOn: n > 1 ? [`T${n - 1}`] : [],
        criteria: ['AC1'],
        checks: [
          {
            id: 'AC1',
            argv: [
              process.execPath,
              '-e',
              `require('node:assert/strict').equal(require('node:fs').readFileSync('result','utf8'),'${n}')`
            ]
          }
        ]
      }))
    })
  );
  let repairShown = false,
    reopened = false,
    replaced = false;
  for (let i = 0; i < 45; i++) {
    await director.tick(adapter, { advance: true });
    const a = director.all('attempt').find(a => a.state === 'running');
    if (a) {
      let result: any;
      if (a.kind === 'execute') {
        writeFileSync(join(root, 'result'), a.taskId.slice(1));
        result = { taskId: a.taskId, attemptId: a.id, status: 'reported_done' };
      } else {
        const fail = !repairShown;
        repairShown = true;
        result = {
          taskId: a.taskId,
          attemptId: a.id,
          status: fail ? 'fail' : 'pass',
          sourceHash: director.task(a.taskId).sourceHash,
          criteria: { AC1: !fail },
          findings: fail ? 'Synthetic reviewer rejection: demonstrate bounded repair' : 'checked'
        };
      }
      observations.set(a.runId, { runId: a.runId, status: 'completed', hasLiveChildren: false, result });
    }
    if (!reopened && director.task('T1').state === 'reported_done') {
      director.close();
      director = new Director(join(directory, 'state.sqlite'));
      reopened = true;
      console.log('Resumed from durable SQLite state.');
    }
    if (!replaced && director.task('T1').state === 'verified_done') {
      director.retireSession('worker');
      director.registerSession({ threadId: 'replacement', projectId: 'target', workspace: root, role: 'executor' });
      replaced = true;
      console.log('Changed executor session within the same project.');
    }
    console.log(
      director
        .currentTasks()
        .map(t => `${t.id}=${t.state}`)
        .join(' | ')
    );
    if (director.currentTasks().every(t => t.state === 'verified_done')) break;
  }
  if (!director.currentTasks().every(t => t.state === 'verified_done')) throw new Error('Demo incomplete');
  console.log(
    `Verified 3/3; worker/reviewer attempts: ${director.all('attempt').length}. This was an offline boundary demonstration.`
  );
} finally {
  director.close();
  rmSync(directory, { recursive: true, force: true });
}
