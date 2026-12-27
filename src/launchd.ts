/**
 * v0.13.15: on macOS the relay is started by launchd, not by the manager's session. T3 (read at v0.1.18, ClaudeAdapter.ts) closes a Claude
 * session about two minutes after its turn ended and then kills what the session started, a detached process too: it finds one by its parent
 * or by the mark `T3CODE_CLAUDE_CLI` in its environment. That is when the relay is needed. A process started by launchd has neither.
 * Nothing is installed: the job is described in a private temporary file that is removed at once, and it is gone after a restart.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const T3_MARK = 'T3CODE_CLAUDE_CLI';
// DIRECTOR_LAUNCHCTL names another launchctl, or `off` for none: the tests set it, so that they start no job of macOS by accident.
export const hasLaunchd = () =>
  process.env.DIRECTOR_LAUNCHCTL ? process.env.DIRECTOR_LAUNCHCTL !== 'off' : process.platform === 'darwin';
export const sleepSync = (ms: number) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const labelOf = (state: string) =>
  `com.t3code-director.relay.${createHash('sha256').update(state).digest('hex').slice(0, 12)}`;

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// What XML 1.0 cannot hold, escaped or not.
const UNWRITABLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/;
export type Job = { label: string; argv: string[]; env: NodeJS.ProcessEnv; cwd: string; log: string };

/** The job's description. The whole environment goes with it (a plan's checks run in the relay), without T3's mark. */
export function plistOf(j: Job): string {
  const str = (s: string) => `<string>${xml(s)}</string>`,
    env = Object.entries(j.env).filter(([k, v]) => k !== T3_MARK && typeof v === 'string' && !UNWRITABLE.test(k + v));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key>${str(j.label)}
<key>ProgramArguments</key><array>${j.argv.map(str).join('')}</array>
<key>EnvironmentVariables</key><dict>${env.map(([k, v]) => `<key>${xml(k)}</key>${str(v!)}`).join('')}</dict>
<key>WorkingDirectory</key>${str(j.cwd)}
<key>StandardOutPath</key>${str(j.log)}
<key>StandardErrorPath</key>${str(j.log)}
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><false/>
<key>ProcessType</key>${str('Interactive')}
</dict></plist>
`;
}
const ctl = (...args: string[]) => {
  const r = spawnSync(process.env.DIRECTOR_LAUNCHCTL || '/bin/launchctl', args, { encoding: 'utf8', timeout: 10000 });
  return {
    ok: r.status === 0,
    out: r.stdout ?? '',
    why: (r.stderr || r.error?.message || `exit ${r.status}`).trim().split('\n')[0].slice(0, 200)
  };
};
// The desktop login first; the user's own domain when nobody is signed in at the screen.
const domains = () => [`gui/${process.getuid!()}`, `user/${process.getuid!()}`];

/** Hands the job to launchd. null when it was taken (whether the process then runs is for the caller to see), or why not. */
export function launch(j: Job): string | null {
  const dir = mkdtempSync(join(tmpdir(), 'director-relay-')),
    file = join(dir, `${j.label}.plist`),
    whys: string[] = [];
  try {
    writeFileSync(file, plistOf(j), { mode: 0o600 });
    for (const domain of domains()) {
      const was = ctl('print', `${domain}/${j.label}`);
      if (was.ok && /^\s*state = running\s*$/m.test(was.out)) return null;
      // A job that ended stays registered until it is taken out; its name cannot be used again before that.
      if (was.ok) ctl('bootout', `${domain}/${j.label}`);
      let r = ctl('bootstrap', domain, file);
      for (let i = 0; !r.ok && was.ok && i < 5; i++) {
        sleepSync(300);
        r = ctl('bootstrap', domain, file);
      }
      if (r.ok) return null;
      whys.push(`${domain}: ${r.why}`);
    }
    return whys.join('; ');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Takes the job out, ending its process if it runs. */
export const remove = (label: string) => domains().forEach(x => ctl('bootout', `${x}/${label}`));
