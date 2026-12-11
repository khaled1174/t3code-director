// v0.9.0: the project's guard (docs/PLAN-0.9.0.md, item 11). The manager never writes in the project, so the guard reaches it the way
// every other setup does: a setup task the coordinator carries out, with checks. `./director guard-task` prints that task, filled in
// with this package's paths, or says the project already has this guard.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

export const GUARD_DIR = ['templates', 'project-guard'];
export type GuardState = {
  hook: 'absent' | 'same' | 'different';
  settings: 'absent' | 'invalid' | 'ok' | string[];
  installed: boolean;
};

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const FILE = "The installed guard is the package's copy, byte for byte";
const SETTINGS =
  '.claude/settings.json carries the guard: its hook entry for Bash|Write|Edit|MultiEdit|NotebookEdit (node named by its absolute path) and every deny rule, with hooks switched on';
const SAMPLES = "The installed guard refuses and allows as the package's samples say";

export async function guardState(project: string, pkg: string): Promise<GuardState> {
  // The same two checks the setup task runs, so "installed" here means what its checks would say.
  const dir = join(pkg, ...GUARD_DIR),
    mine = join(project, '.claude', 'hooks', 'director-guard.mjs'),
    file = join(project, '.claude', 'settings.json');
  const hook = !existsSync(mine)
    ? 'absent'
    : sha(readFileSync(mine)) === sha(readFileSync(join(dir, 'director-guard.mjs')))
      ? 'same'
      : 'different';
  let settings: GuardState['settings'] = 'absent';
  if (existsSync(file)) {
    const r = spawnSync(process.execPath, [join(dir, 'check.mjs'), 'settings'], {
      cwd: project,
      encoding: 'utf8',
      timeout: 30000
    });
    settings =
      r.status === 0
        ? 'ok'
        : String(r.stderr)
            .split('\n')
            .map(x => x.replace(/^\.claude\/settings\.json: /, '').trim())
            .filter(Boolean);
    if (Array.isArray(settings) && settings.some(x => /JSON|Unexpected token|Expected/.test(x))) settings = 'invalid';
  }
  return { hook, settings, installed: hook === 'same' && settings === 'ok' };
}

/** The settings the guard needs, with node named by its absolute path: an app started from the Dock (T3) may not have node on its PATH,
 * and a hook whose command cannot start does not block anything. The node that runs ./director is the one used. */
export function guardSettings(pkg: string, nodePath = process.execPath) {
  const t = JSON.parse(readFileSync(join(pkg, ...GUARD_DIR, 'settings.json'), 'utf8'));
  t.hooks.PreToolUse[0].hooks[0].command = `"${nodePath}" "\${CLAUDE_PROJECT_DIR}/.claude/hooks/director-guard.mjs"`;
  return t;
}
export function guardTask(pkg: string, id = 'SG', nodePath = process.execPath) {
  const dir = join(pkg, ...GUARD_DIR),
    src = join(dir, 'director-guard.mjs'),
    want = guardSettings(pkg, nodePath);
  return {
    id,
    goal:
      `Install the project's guard for Claude sessions (a PreToolUse hook and deny rules) from the Project Director package, unchanged. ` +
      `(1) Copy ${src} to .claude/hooks/director-guard.mjs byte for byte: \`mkdir -p .claude/hooks && cp "${src}" .claude/hooks/director-guard.mjs\`. ` +
      `If the shell refuses because a guard is already installed, read the package file and write it with the file tools, exactly as it is. Do not edit it. ` +
      `(2) .claude/settings.json: if it does not exist, write exactly this: ${JSON.stringify(want)} . If it exists, keep every key and entry it has and add what is missing: ` +
      `each rule of that permissions.deny into permissions.deny, and that hooks.PreToolUse entry, exactly as written (its absolute path to node included), into hooks.PreToolUse. Remove nothing. ` +
      `If it sets disableAllHooks to true, change nothing and report it as blocked_external: that is the owner's setting. ` +
      `(3) Do not create or change .claude/settings.local.json. Nothing else in the project changes. Out of scope: any other hook, rule or setting.`,
    dependsOn: [] as string[],
    criteria: [FILE, SETTINGS, SAMPLES],
    files: ['.claude/hooks/director-guard.mjs', '.claude/settings.json'],
    // v0.11.0: the rule question's answer, recorded so the plan summary does not warn about this setup task. Its criteria are the rule.
    rule: 'none',
    allowProtected: ['.claude/hooks/director-guard.mjs', '.claude/settings.json'],
    checks: [
      { id: FILE, argv: ['node', join(dir, 'check.mjs'), 'file'] },
      { id: SETTINGS, argv: ['node', join(dir, 'check.mjs'), 'settings'] },
      { id: SAMPLES, argv: ['node', join(dir, 'selftest.mjs'), '.claude/hooks/director-guard.mjs'] }
    ]
  };
}

export function guardReadiness(id = 'SG') {
  return {
    need: 'guard for Claude sessions',
    saw: 'what the guard refuses (secrets, Git changes, publishing, writes outside the project) is otherwise an instruction only',
    task: id,
    binds:
      "Claude sessions: refused before it happens, from the command text; other agents: the instruction, and ./director's checks after each run",
    scope: 'claude-only'
  };
}
