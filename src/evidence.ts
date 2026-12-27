import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync, statSync, existsSync, lstatSync, readlinkSync } from 'node:fs';
import { join, relative, isAbsolute } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

/** Names the fingerprint never reads, at any depth. Exported (v0.13.7) for `git-init`, which keeps the same names out of the first commit. */
export const excluded = new Set([
  '.git',
  '.director',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.cache',
  '.pytest_cache',
  '__pycache__',
  '.DS_Store'
]);
/** A name the engine keeps out of what it reads because it looks like a secret. */
export const secretName = (n: string) => /(^|\/)(\.env(?:\..*)?|credentials.*|auth\.json)$/.test(n);
/** v0.15.0: a path the fingerprint leaves out, whatever Git says of it: no list of what changed ever names it. */
export const unlisted = (n: string) => n.split('/').some(x => excluded.has(x)) || secretName(n);
export function fingerprint(root: string, includes: string[] = []) {
  root = realpathSync(root);
  let names: string[] = [];
  let policy = 'filesystem-source-v1';
  try {
    names = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 4 * 1024 * 1024
    })
      .split('\0')
      .filter(Boolean);
    policy = 'git-source-v1';
  } catch {
    const walk = (p: string) => {
      for (const e of readdirSync(join(root, p), { withFileTypes: true })) {
        if (excluded.has(e.name)) continue;
        const n = p ? `${p}/${e.name}` : e.name;
        if (e.isDirectory()) walk(n);
        else names.push(n);
      }
    };
    walk('');
  }
  names = names.filter(n => !unlisted(n));
  for (const n of includes) {
    if (isAbsolute(n) || n.split(/[\\/]/).includes('..') || secretName(n) || n.split('/').includes('.git'))
      throw new Error('invalid explicit source include');
    names.push(n);
  }
  names = [...new Set(names)].sort();
  if (names.length > 20000) throw new Error('source manifest too large');
  const files = names.map(name => {
    if (!existsSync(join(root, name))) return { path: name, sha256: null };
    const p = realpathSync(join(root, name));
    const r = relative(root, p);
    if (r.startsWith('..') || isAbsolute(r)) throw new Error('source symlink outside workspace');
    const s = statSync(p);
    if (!s.isFile() || s.size > 32 * 1024 * 1024) throw new Error('unsupported source file');
    return {
      path: name,
      sha256: createHash('sha256').update(readFileSync(p)).digest('hex'),
      executable: s.mode & 0o111,
      linkTarget: lstatSync(join(root, name)).isSymbolicLink() ? readlinkSync(join(root, name)) : null
    };
  });
  policy += ':mode-and-links-v2';
  const hash = createHash('sha256').update(JSON.stringify({ policy, includes, files })).digest('hex');
  return { root, policy, includes, files, hash };
}
/** Which of the two fingerprint policies applies to a folder, without hashing it: 'git' honours .gitignore, 'filesystem' counts every file but a fixed list of names. */
export function sourcePolicy(root: string): 'git' | 'filesystem' | 'unreadable' {
  if (!existsSync(root)) return 'unreadable';
  try {
    execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.gitignore'], {
      cwd: root,
      stdio: ['ignore', 'ignore', 'ignore'],
      maxBuffer: 1024 * 1024
    });
    return 'git';
  } catch {
    return 'filesystem';
  }
}
/**
 * Where the repository stands: the commit HEAD points at and the branch it is on. Null when the folder is not a repository.
 * Only these two are compared. The contents of .git are not: T3 keeps its own checkpoints there (refs/t3/...) while agents work.
 */
export function gitState(root: string): { head: string | null; branch: string | null } | null {
  const git = (args: string[]) => {
    try {
      return execFileSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: 1024 * 1024
      }).trim();
    } catch {
      return null;
    }
  };
  if (!existsSync(root) || git(['rev-parse', '--is-inside-work-tree']) !== 'true') return null;
  return {
    head: git(['rev-parse', '--verify', '-q', 'HEAD']) || null,
    branch: git(['symbolic-ref', '-q', '--short', 'HEAD']) || null
  };
}
// Only inspect group membership, never kill an inherited/reused PID during recovery.
export function groupAlive(pid: number): boolean | null {
  try {
    process.kill(-pid, 0);
  } catch (e: any) {
    return e.code === 'ESRCH' ? false : null;
  }
  try {
    return execFileSync('ps', ['-axo', 'pid=,pgid=,stat='], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 })
      .split('\n')
      .some(l => {
        const p = l.trim().split(/\s+/);
        return Number(p[1]) === pid && !p[2]?.startsWith('Z');
      });
  } catch {
    return null;
  }
}
const gate = `const {spawn}=require('node:child_process'),{writeSync}=require('node:fs');let started=false,finished=false;
process.on('SIGTERM',()=>{});
function finish(value){if(finished)return;finished=true;clearTimeout(timer);try{writeSync(3,JSON.stringify(value))}catch{};try{process.kill(-process.pid,'SIGTERM')}catch{};setTimeout(()=>{try{process.kill(-process.pid,'SIGKILL')}catch{}},150)}
const timer=setTimeout(()=>finish({exitCode:null,timedOut:true}),Number(process.argv[2]));
process.stdin.once('data',()=>{started=true;const a=JSON.parse(process.argv[1]);const c=spawn(a[0],a.slice(1),{shell:false,stdio:['ignore','inherit','inherit']});c.on('error',e=>finish({exitCode:null,timedOut:false,spawnError:e.code||e.message}));c.on('close',code=>finish({exitCode:code,timedOut:false}))});
process.stdin.on('end',()=>{if(!started)process.exit(0)});`;
/** Output of a check, bounded: the first 16,384 characters and the last 49,152, with one line saying how much of the middle is gone. */
export function kept(head = 16384, tail = 49152) {
  let h = '',
    t = '',
    dropped = 0;
  return {
    add(s: string) {
      if (h.length < head) {
        const room = head - h.length;
        h += s.slice(0, room);
        s = s.slice(room);
      }
      if (!s) return;
      t += s;
      if (t.length > tail) {
        dropped += t.length - tail;
        t = t.slice(-tail);
      }
    },
    text() {
      return dropped ? `${h}\n[... ${dropped} characters of output dropped from the middle ...]\n${t}` : h + t;
    }
  };
}
export async function executeCheck(root: string, argv: string[], timeoutMs = 60000, onStarted?: (pid: number) => void) {
  const started = Date.now();
  const result = await new Promise<{
    exitCode: number | null;
    stdout: string;
    stderr: string;
    timedOut: boolean;
    spawnError?: string;
    quiescent: boolean;
  }>(resolve => {
    const child = spawn(process.execPath, ['-e', gate, JSON.stringify(argv), String(timeoutMs)], {
      cwd: root,
      shell: false,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe', 'pipe']
    });
    let control = '',
      settled = false;
    const out = kept(),
      err = kept();
    let stdout = '',
      stderr = '';
    // Decoded as a stream (a character may straddle two chunks), and the beginning and the END are both kept: a test runner prints why it
    // failed last, and that is the part the executor needs for the repair.
    child.stdout!.setEncoding('utf8');
    child.stderr!.setEncoding('utf8');
    child.stdout!.on('data', (b: string) => {
      out.add(b);
      stdout = out.text();
    });
    child.stderr!.on('data', (b: string) => {
      err.add(b);
      stderr = err.text();
    });
    child.stdio[3]!.on('data', (b: Buffer) => {
      control += b.toString();
    });
    child.stdin!.on('error', () => {});
    child.on('error', e => {
      settled = true;
      resolve({ exitCode: null, stdout, stderr, timedOut: false, spawnError: e.message, quiescent: !child.pid });
    });
    child.on('close', async () => {
      if (settled) return;
      settled = true;
      let r: any;
      try {
        r = JSON.parse(control);
      } catch {
        r = { exitCode: null, timedOut: false, spawnError: 'check supervisor interrupted' };
      }
      let alive = child.pid ? groupAlive(child.pid) : false;
      for (let i = 0; alive !== false && i < 10; i++) {
        await new Promise(r => setTimeout(r, 50));
        alive = groupAlive(child.pid!);
      }
      resolve({ ...r, stdout, stderr, quiescent: alive === false });
    });
    child.once('spawn', () => {
      try {
        onStarted?.(child.pid!);
        child.stdin!.end('GO');
      } catch (e: any) {
        child.stdin!.end();
        stderr = e.message;
      }
    });
  });
  return { ...result, argv, elapsedMs: Date.now() - started };
}
