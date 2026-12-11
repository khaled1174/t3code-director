import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Director } from '../src/director.ts';
import type { Adapter, Observation, Absence } from '../src/director.ts';

export function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'director-flow-')),
    project = join(root, 'project'),
    management = join(root, 'manager');
  mkdirSync(project);
  mkdirSync(management);
  const d = new Director(join(root, 'state.sqlite'));
  const sessions = [
    { threadId: 'worker', projectId: 'p', workspace: project, role: 'executor' as const, model: 'approved-model' },
    { threadId: 'review', projectId: 'p', workspace: project, role: 'reviewer' as const, model: 'approved-review' }
  ];
  d.bind({
    environmentId: 'env',
    projectId: 'p',
    root: project,
    manager: { threadId: 'manager', projectId: 'm', workspace: management },
    sessions
  });
  d.setHome(root); // as a record made by `adopt` or `init` has it
  const adapter = new RemoteBoundary(project, management);
  return {
    d,
    adapter,
    root,
    project,
    management,
    cleanup() {
      this.d.close();
      rmSync(root, { recursive: true, force: true });
    }
  };
}
export class RemoteBoundary implements Adapter {
  project: string;
  management: string;
  sends: any[] = [];
  observations = new Map<string, Observation>();
  uncertain = false;
  afterInspect?: () => void;
  constructor(project: string, management: string) {
    this.project = project;
    this.management = management;
  }
  async inspect(id: string) {
    this.afterInspect?.();
    return {
      threadId: id,
      projectId: id === 'manager' ? 'm' : 'p',
      environmentId: 'env',
      workspace: id === 'manager' ? this.management : this.project,
      status: 'completed',
      model: id === 'review' ? 'approved-review' : 'approved-model',
      archived: false,
      hasLiveChildren: false
    };
  }
  async send(threadId: string, prompt: string, marker: string) {
    const runId = 'run-' + (this.sends.length + 1);
    this.sends.push({ threadId, prompt, marker, runId });
    this.observations.set(runId, { runId, status: 'running', hasLiveChildren: false });
    if (this.uncertain) throw new Error('reply lost after remote acceptance');
    return { runId, threadId };
  }
  // v0.7.0: the gate asks whether the whole history of a run was read. The scripted platform lets the record read all of it, unless a test's
  // observation says otherwise (`history: 'truncated' | 'failed'`).
  async observe(_id: string, runId: string) {
    const o = this.observations.get(runId);
    return o ? { history: 'complete' as const, ...o } : { runId, status: 'unknown' as const, hasLiveChildren: null };
  }
  async reconcile(threadId: string, marker: string) {
    const s = this.sends.find(x => x.threadId === threadId && x.marker === marker);
    return s ? { runId: s.runId, threadId } : null;
  }
  absence?: (threadId: string, marker: string, before?: any) => Promise<Absence> = async (threadId, marker) =>
    this.sends.some(x => x.threadId === threadId && x.marker === marker) ? 'delivered' : 'absent';
  // The scripted coordinator follows the report format: a delegating run says which sub-agent sessions it used (none, unless the test says).
  finish(a: any, result: any, status: Observation['status'] = 'completed', hasLiveChildren: boolean | null = false) {
    if (a?.team && result && result.status === 'reported_done' && result.subagents === undefined)
      result = { ...result, subagents: [] };
    this.observations.set(a.runId, { runId: a.runId, status, hasLiveChildren, result });
  }
}
export function plan(tasks = 1) {
  return {
    title: 'approved work',
    maxRuns: 10,
    maxRepairs: 2,
    allowedModels: ['approved-model', 'approved-review'],
    tasks: Array.from({ length: tasks }, (_, i) => ({
      id: 'T' + (i + 1),
      goal: 'produce correct result',
      dependsOn: i ? ['T' + i] : [],
      criteria: ['AC1'],
      checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
    }))
  };
}
export function approve(d: Director, tasks = 1) {
  const h = d.setPlan(plan(tasks));
  d.approve(h);
  return h;
}
// v0.11.0: the task's JSON contract is the line inside the prompt's <task> part (it was the prompt's third line before).
export function promptContract(prompt: string) {
  const l = String(prompt).split('\n'),
    i = l.indexOf('<task>');
  return JSON.parse(i >= 0 ? l[i + 1] : l[2]); /* before 0.11.0 (upgrade tests): the third line */
}
/** The manager's direction as sent: the text of the <manager_direction> part after its first (the engine's) line, or null. */
export function promptDirection(prompt: string): string | null {
  const m = /\n<manager_direction>\n[^\n]*\n([\s\S]*?)\n<\/manager_direction>(?:\n|$)/.exec(String(prompt));
  return m ? m[1] : null;
}
/** v0.11.0: one complete direction per form (templates/manager/prompts/direction-<kind>.md), each slot carrying `text`. */
export const DIRECTION = {
  first: (text = 'the task as approved') =>
    `Since the last task: nothing.\nFocus: ${text}\nWatch: the approved criteria.\nDone when: the approved checks pass.`,
  repair: (text = 'the failed check') =>
    `Still wrong: ${text}\nWhy the last attempt missed: see the findings.\nChange: fix the cause.\nKeep: what already passes.`,
  review: (text = 'every criterion') =>
    `Judge: ${text}\nChallenge: what the tests could be missing.\nEvidence: The director attaches the results of the approved checks on this source hash below.`,
  answer: (text = 'as the plan says') => `Question: the coordinator's question.\nAnswer: ${text}\nFrom: the plan.`
};
