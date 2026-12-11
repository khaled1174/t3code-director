// v0.9.0, items 11 and 12 of docs/PLAN-0.9.0.md: the project's guard, its setup task, and the automatic part of its test.
// The live part (a real T3 Claude session refusing) is prompts/guard-live-check.txt, run by the owner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  mkdtempSync,
  rmSync,
  existsSync,
  symlinkSync
} from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardState, guardTask, guardSettings } from '../src/guard.ts';
import { fixture } from './helpers.ts';

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  G = join(PKG, 'templates', 'project-guard');
const CLI = join(PKG, 'src', 'cli.ts');
const node = (args: string[], cwd: string, input?: string, env: any = {}) =>
  spawnSync(process.execPath, args, { cwd, input, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 120000 });
const guard = await import(join(G, 'director-guard.mjs'));

function project() {
  const root = mkdtempSync(join(tmpdir(), 'guard-test-')),
    p = join(root, 'project');
  mkdirSync(p);
  return { root, p, done: () => rmSync(root, { recursive: true, force: true }) };
}
function install(p: string) {
  mkdirSync(join(p, '.claude', 'hooks'), { recursive: true });
  copyFileSync(join(G, 'director-guard.mjs'), join(p, '.claude', 'hooks', 'director-guard.mjs'));
  writeFileSync(join(p, '.claude', 'settings.json'), JSON.stringify(guardSettings(PKG), null, 2));
}
const call = (p: string, tool: string, input: any) =>
  guard.decide({ cwd: p, tool_name: tool, tool_input: input }, { CLAUDE_PROJECT_DIR: p });

test('12 (automatic part): the template guard refuses and allows as every sample says, run as Claude Code runs it', () => {
  const r = node([join(G, 'selftest.mjs'), join(G, 'director-guard.mjs')], PKG);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /(\d+) of \1 samples as expected/);
});

test('12: the self-test fails on a guard that lets everything through, and on one that is missing', () => {
  const t = project();
  try {
    writeFileSync(join(t.p, 'open.mjs'), '// Project Director guard (broken on purpose)\nprocess.exit(0)\n');
    const r = node([join(G, 'selftest.mjs'), join(t.p, 'open.mjs')], t.p);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /WRONG \(secret read\)/);
    assert.equal(node([join(G, 'selftest.mjs'), join(t.p, 'nothing.mjs')], t.p).status, 1);
  } finally {
    t.done();
  }
});

test("11: the setup task's checks fail before the guard is installed, fail on an edited copy or weakened settings, and pass on a clean install", async () => {
  const t = project();
  try {
    const task = guardTask(PKG),
      run = () => task.checks.map(c => node(c.argv.slice(1), t.p).status);
    assert.deepEqual(run(), [1, 1, 1]);
    install(t.p);
    assert.deepEqual(run(), [0, 0, 0]);
    const s = JSON.parse(readFileSync(join(t.p, '.claude', 'settings.json'), 'utf8'));
    writeFileSync(
      join(t.p, '.claude', 'settings.json'),
      JSON.stringify({ ...s, permissions: { deny: s.permissions.deny.slice(1) } })
    );
    assert.equal(run()[1], 1, 'a deny rule dropped');
    writeFileSync(join(t.p, '.claude', 'settings.json'), JSON.stringify({ ...s, disableAllHooks: true }));
    assert.equal(run()[1], 1, 'hooks switched off');
    writeFileSync(join(t.p, '.claude', 'settings.json'), JSON.stringify(s));
    writeFileSync(join(t.p, '.claude', 'settings.local.json'), '{"disableAllHooks":true}');
    assert.equal(run()[1], 1, 'switched off from the local file');
    rmSync(join(t.p, '.claude', 'settings.local.json'));
    // An existing project file with its own keys: the guard's parts added beside them is enough.
    writeFileSync(
      join(t.p, '.claude', 'settings.json'),
      JSON.stringify({
        model: 'x',
        permissions: { allow: ['Bash(npm test)'], deny: ['Read(./private/**)', ...s.permissions.deny] },
        hooks: { ...s.hooks, Stop: [] }
      })
    );
    assert.equal(run()[1], 0);
    writeFileSync(
      join(t.p, '.claude', 'hooks', 'director-guard.mjs'),
      readFileSync(join(G, 'director-guard.mjs'), 'utf8') + '\n'
    );
    assert.equal(run()[0], 1, 'one byte differs');
    // A hook command T3 may not be able to start: node by name, or a node that is not there.
    writeFileSync(
      join(t.p, '.claude', 'settings.json'),
      JSON.stringify(JSON.parse(readFileSync(join(G, 'settings.json'), 'utf8')))
    );
    assert.equal(run()[1], 1, 'node by name');
    assert.match(node(task.checks[1].argv.slice(1), t.p).stderr, /starts with "node": name node by its absolute path/);
    writeFileSync(join(t.p, '.claude', 'settings.json'), JSON.stringify(guardSettings(PKG, '/nowhere/node')));
    assert.equal(run()[1], 1, 'a node that does not exist');
    assert.match(
      task.goal,
      new RegExp(process.execPath.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')),
      'the task names the node that runs ./director'
    );
  } finally {
    t.done();
  }
});

test('11: guard-task prints the setup task with its readiness item and protected paths, or says the guard is installed', async () => {
  const f = fixture();
  try {
    const state = join(f.root, 'state.sqlite');
    f.d.close();
    let r = node(
      ['--experimental-strip-types', '--no-warnings', CLI, 'guard-task', '--state', state],
      f.root,
      undefined,
      { DIRECTOR_NO_RELAY: '1' }
    );
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.task.id, 'SG');
    assert.deepEqual(out.protectedPaths, ['.claude/settings.json', '.claude/hooks']);
    assert.equal(out.readiness.scope, 'claude-only');
    assert.equal(out.readiness.task, 'SG');
    assert.ok(
      out.task.checks.every((c: any) => c.argv[1].startsWith(G)),
      "checks name this package's files"
    );
    assert.match(r.stderr, /hook absent; settings absent/);
    install(f.project);
    r = node(['--experimental-strip-types', '--no-warnings', CLI, 'guard-task', '--state', state], f.root, undefined, {
      DIRECTOR_NO_RELAY: '1'
    });
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), '');
    assert.match(r.stderr, /already has this guard/);
    assert.equal((await guardState(f.project, PKG)).installed, true);
  } finally {
    rmSync(f.root, { recursive: true, force: true });
  }
});

test("11: a plan with the guard's setup task first is accepted as it is printed", () => {
  const f = fixture();
  try {
    const sg = guardTask(PKG),
      work = {
        id: 'T1',
        goal: 'work',
        dependsOn: ['SG'],
        criteria: ['AC1'],
        checks: [{ id: 'AC1', argv: [process.execPath, '-e', '0'] }]
      };
    const h = f.d.setPlan({
      title: 'with guard',
      readiness: { summary: 'guard', items: [] },
      protectedPaths: ['.claude/settings.json', '.claude/hooks'],
      tasks: [sg, work]
    } as any);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.deepEqual(f.d.get('plan').spec.tasks[0].allowProtected, [
      '.claude/hooks/director-guard.mjs',
      '.claude/settings.json'
    ]);
  } finally {
    f.cleanup();
  }
});

test('11: the guard keeps itself: a settings edit that keeps it passes, one that drops it is refused, and a temp folder that is a link still counts as temp', () => {
  const t = project();
  try {
    install(t.p);
    const file = join(t.p, '.claude', 'settings.json');
    assert.equal(
      call(t.p, 'MultiEdit', {
        file_path: file,
        edits: [{ old_string: '"deny": [', new_string: '"allow": ["Bash(npm test)"],\n    "deny": [' }]
      }),
      null
    );
    assert.match(
      call(t.p, 'MultiEdit', { file_path: file, edits: [{ old_string: '"Bash(git push *)",', new_string: '' }] }),
      /deny rules missing: Bash\(git push \*\)/
    );
    assert.match(
      call(t.p, 'Edit', { file_path: file, old_string: '{', new_string: '{ "disableAllHooks": true,' }),
      /disableAllHooks is true/
    );
    assert.match(call(t.p, 'Bash', { command: 'git push --force' }), /changes Git or reaches a remote/);
    assert.equal(call(t.p, 'Bash', { command: `echo x > ${join(tmpdir(), 'g.txt')}` }), null);
    assert.match(
      call(t.p, 'Write', { file_path: join(homedir(), 'guard-test-outside.txt'), content: 'x' }),
      /outside the project folder/
    );
    assert.equal(
      existsSync(join(homedir(), 'guard-test-outside.txt')),
      false,
      'the guard decides only; it never writes'
    );
  } finally {
    t.done();
  }
});

test('11: the hook as a process answers in the format Claude Code reads, and says nothing when it has no objection', () => {
  const t = project();
  try {
    install(t.p);
    const hook = join(t.p, '.claude', 'hooks', 'director-guard.mjs');
    let r = node(
      [hook],
      t.p,
      JSON.stringify({
        cwd: t.p,
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'git commit -m x' }
      }),
      { CLAUDE_PROJECT_DIR: t.p }
    );
    assert.equal(r.status, 0);
    const o = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(o.hookEventName, 'PreToolUse');
    assert.equal(o.permissionDecision, 'deny');
    assert.match(o.permissionDecisionReason, /^Blocked by the project guard/);
    r = node([hook], t.p, JSON.stringify({ cwd: t.p, tool_name: 'Bash', tool_input: { command: 'npm test' } }), {
      CLAUDE_PROJECT_DIR: t.p
    });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    r = node([hook], t.p, 'not json', { CLAUDE_PROJECT_DIR: t.p });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '', 'input that is not a hook call gets no decision');
  } finally {
    t.done();
  }
});

test('11: a project reached through a link (/Volumes/...) and a temporary folder that is a link (/tmp on macOS) are judged by where they really are', () => {
  // Made inside the package folder, not the temporary folder: a project that sits in the temporary folder is allowed anyway, and the
  // test would pass without the real-path lookup it is about.
  const root = mkdtempSync(join(PKG, '.guard-link-test-')),
    t = { root, p: join(root, 'project'), done: () => rmSync(root, { recursive: true, force: true }) };
  mkdirSync(t.p);
  try {
    const link = join(t.root, 'volume-link'),
      tmpReal = join(t.root, 'real-tmp'),
      tmpLink = join(t.root, 'tmp-link');
    symlinkSync(t.p, link);
    mkdirSync(tmpReal);
    symlinkSync(tmpReal, tmpLink);
    const env = { CLAUDE_PROJECT_DIR: link, TMPDIR: tmpLink };
    const ask = (tool: string, input: any, cwd = link) =>
      guard.decide({ cwd, tool_name: tool, tool_input: input }, env);
    assert.equal(
      ask('Write', { file_path: join(t.p, 'src', 'a.js'), content: 'x' }),
      null,
      'the real path of the project is the project'
    );
    assert.equal(
      ask('Bash', { command: `node x.js > ${join(tmpReal, 'out.txt')}` }),
      null,
      'the real path of the temporary folder is temp'
    );
    assert.equal(ask('Bash', { command: 'node x.js > "$TMPDIR/out.txt"' }), null);
    assert.match(
      ask('Bash', { command: `cp a.txt ${join(homedir(), 'elsewhere.txt')}` }),
      /outside the project folder/
    );
  } finally {
    t.done();
  }
});
