// v0.13.1 (A): what `new` and `refresh` place in a manager folder, moved here from src/cli.ts so that it is decided whole before anything is
// written. `furnish` reads the folder and the package, decides every text it will place and every path it will write, and checks that each
// path can take it (every folder on the way is a folder or absent; the file itself is a file or absent). Any conflict: nothing is written,
// and the refusal names every conflicting path. Otherwise it writes in an order in which the index (AGENTS.md, CLAUDE.md) comes last but
// for the furnished record and the command: a stop in the middle leaves the old index, which names nothing that is absent.
// v0.13.2 (C): only what changes is written (a file already as this version ships it is not touched, its time and its mode included); a
// file that must change and cannot be written (read-only, or a folder refresh cannot write in) is a conflict; each write is made beside its
// target and renamed into place once every write beside has succeeded, in the order of 0.13.1, the index last.
import * as fs from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';

/** CONSTRAINTS.md as earlier versions shipped it (0.8.0 to 0.8.2, 0.9.0 to 0.9.1), by sha256. A file equal to one of these was not edited by the owner. */
const SHIPPED_CONSTRAINTS = [
  '1442fccab63444d3d7ecbc27ba5a5d3afd387eca91d5846d0127c440d03fcd93',
  '0532d24651a398135760cbfb1d27a92535ca356d42b9150efab9df543e383966'
];
/** v0.12.2 (F): the record of what new and refresh wrote in a manager folder, `{ "relative/path": "sha256" }`. */
export const FURNISHED = '.director-furnished.json';
const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
export const MANAGER_SKILLS = ['director-plan', 'director-setup', 'director-run', 'director-verify'];
/** One thing furnish does: make a folder, or write a file (after keeping the manager's copy of it, when there is one to keep). */
// v0.13.2 (C): `exists`: the target is there and is replaced; `modeOnly`: its content is this version's and only its mode changes.
export type Op =
  | { kind: 'dir'; rel: string }
  | {
      kind: 'file';
      rel: string;
      data: string;
      mode?: number;
      keep?: { rel: string; data: Buffer };
      why: string;
      exists?: boolean;
      modeOnly?: boolean;
    };
/** The file system calls furnish makes. Tests pass their own to see the order and to stop it in the middle. */
export type Writer = {
  mkdir(path: string): void;
  write(path: string, data: string | Buffer): void;
  rename(from: string, to: string): void;
  chmod(path: string, mode: number): void;
  remove(path: string): void;
};
const disk: Writer = {
  mkdir: p => fs.mkdirSync(p, { recursive: true }),
  write: (p, d) => fs.writeFileSync(p, d),
  rename: (a, b) => fs.renameSync(a, b),
  chmod: (p, m) => fs.chmodSync(p, m),
  remove: p => fs.rmSync(p, { force: true })
};
/** v0.13.2 (C.3): where a write is made before it is renamed into place: beside its target, in the same folder. */
export const beside = (p: string) => `${p}.refresh-${process.pid}.tmp`;
/** v0.13.2 (C.2): a file or folder this process may write, and that is not marked read-only (no write bit), whoever runs it. */
function writable(p: string): boolean {
  try {
    fs.accessSync(p, fs.constants.W_OK);
  } catch {
    return false;
  }
  return (fs.statSync(p).mode & 0o222) !== 0;
}
/** What is at a path: nothing, a file, a folder (a link is what it points to), or something else (a link to nothing, a device, a socket). */
function kind(p: string): 'absent' | 'file' | 'dir' | 'other' {
  let l: fs.Stats;
  try {
    l = fs.lstatSync(p);
  } catch (e: any) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return 'absent';
    throw e;
  }
  let s: fs.Stats = l;
  if (l.isSymbolicLink()) {
    try {
      s = fs.statSync(p);
    } catch {
      return 'other';
    }
  }
  return s.isFile() ? 'file' : s.isDirectory() ? 'dir' : 'other';
}
const read = (p: string) => (kind(p) === 'file' ? fs.readFileSync(p) : null);
export type Decided = { ops: Op[]; conflicts: string[]; kept: boolean; record: Record<string, string> };
/** Everything furnish would do in `dir`, decided from what is there now, with no write. */
export function decide(dir: string, pkg: string): Decided {
  const template = join(pkg, 'templates', 'manager'),
    ops: Op[] = [],
    tpl = (...p: string[]) => fs.readFileSync(join(template, ...p), 'utf8');
  // v0.12.2 (F): a file whose hash is the one this command last wrote holds nothing of the manager's: it is replaced with no copy. Any other
  // file that differs from the new text is the manager's (or nobody can tell: no record, or one that cannot be read) and is kept beside the
  // new one, under the next free name (X.before-refresh, X.before-refresh.2, …), never over a kept copy, and not again when a kept copy has
  // exactly its content.
  let shipped: Record<string, string> = {};
  try {
    const j = JSON.parse(fs.readFileSync(join(dir, FURNISHED), 'utf8'));
    if (j && typeof j === 'object' && !Array.isArray(j)) shipped = j;
  } catch {}
  const wrote: Record<string, string> = {};
  // v0.13.1 (A): a name already taken by a folder (or anything that is not a file) is passed over like a kept copy that differs.
  const keepAs = (rel: string, was: Buffer): string | null => {
    for (let n = 1; ; n++) {
      const name = rel + '.before-refresh' + (n > 1 ? '.' + n : ''),
        k = kind(join(dir, name));
      if (k === 'absent') return name;
      if (k === 'file' && fs.readFileSync(join(dir, name)).equals(was)) return null;
    }
  };
  // v0.13.2 (C.1): a file whose content is already the text placed is not written (nor kept, nor touched): only a change is an op.
  const place = (rel: string, next: string, why: string) => {
    const was = read(join(dir, rel));
    let keep: { rel: string; data: Buffer } | undefined;
    wrote[rel] = sha(next);
    if (was && was.equals(Buffer.from(next))) return;
    if (was && sha(was) !== shipped[rel]) {
      const to = keepAs(rel, was);
      if (to) keep = { rel: to, data: was };
    }
    ops.push({ kind: 'file', rel, data: next, why, ...(keep ? { keep } : {}), ...(was ? { exists: true } : {}) });
  };
  // The constraints are the owner's file, and the owner edits it. Installed when missing; one the owner edited is never replaced: this
  // version's text is put beside it, for the owner to compare and take what they want. One that is exactly a text an earlier version
  // shipped was never edited, so it is updated (v0.9.0: point 7 changed, and 0.8.x's text would otherwise stay forever).
  // v0.12.2 (F): one this command wrote (on record) is as shipped too, and like the others it is replaced with no copy.
  const ruleText = tpl('CONSTRAINTS.md'),
    rules = read(join(dir, 'CONSTRAINTS.md'));
  let kept = false;
  if (
    rules === null ||
    rules.toString('utf8') === ruleText ||
    SHIPPED_CONSTRAINTS.includes(sha(rules)) ||
    sha(rules) === shipped['CONSTRAINTS.md']
  ) {
    wrote['CONSTRAINTS.md'] = sha(ruleText);
    if (rules?.toString('utf8') !== ruleText)
      ops.push({
        kind: 'file',
        rel: 'CONSTRAINTS.md',
        data: ruleText,
        why: "the owner's constraints, as this version ships them",
        ...(rules ? { exists: true } : {})
      });
  } else {
    const was = read(join(dir, 'CONSTRAINTS.md.new'));
    if (!was?.equals(Buffer.from(ruleText)))
      ops.push({
        kind: 'file',
        rel: 'CONSTRAINTS.md.new',
        data: ruleText,
        why: "this version's constraints, beside the owner's CONSTRAINTS.md",
        ...(was ? { exists: true } : {})
      });
    kept = true;
  }
  // The notebook is the manager's own writing: created once, never replaced.
  if (kind(join(dir, 'notes.md')) === 'absent')
    ops.push({ kind: 'file', rel: 'notes.md', data: tpl('notes.md'), why: 'the notebook, created once' });
  // v0.17.3: how the owner decides. A file of its own beside the constraints: this one is there to be edited, and an edited CONSTRAINTS.md is
  // never updated again.
  if (kind(join(dir, 'PRINCIPLES.md')) === 'absent')
    ops.push({
      kind: 'file',
      rel: 'PRINCIPLES.md',
      data: tpl('PRINCIPLES.md'),
      why: 'how the owner decides, created once'
    });
  // v0.13.0: the guides, read when their moment comes (AGENTS.md's index), by the same rule.
  ops.push({ kind: 'dir', rel: 'guides' });
  for (const name of fs
    .readdirSync(join(template, 'guides'))
    .filter(n => n.endsWith('.md'))
    .sort())
    place(join('guides', name), tpl('guides', name), 'a guide');
  // v0.11.0: the forms of what the manager writes (a task's goal, the four kinds of direction). Copied like the instructions: a file the
  // manager changed is kept beside the new one as .before-refresh.
  ops.push({ kind: 'dir', rel: 'prompts' });
  for (const name of fs
    .readdirSync(join(template, 'prompts'))
    .filter(n => n.endsWith('.md'))
    .sort())
    place(join('prompts', name), tpl('prompts', name), 'a form for what the manager writes');
  // v0.12.1: the manager's skills for the agents. Created when absent; what is in it is the manager's and is never touched here.
  ops.push({ kind: 'dir', rel: join('prompts', 'skills') });
  // v0.11.3: the skills follow the same rule: a SKILL.md the manager changed is kept beside the new one as SKILL.md.before-refresh.
  for (const skill of MANAGER_SKILLS) {
    ops.push({ kind: 'dir', rel: join('.claude', 'skills', skill) });
    place(
      join('.claude', 'skills', skill, 'SKILL.md'),
      fs.readFileSync(join(pkg, 'skills', skill, 'SKILL.md'), 'utf8'),
      'a manager skill'
    );
  }
  for (const [from, to] of [
    ['tool-docs.md', 'tool-docs.md'],
    ['README.md', 'README.md'],
    ['AGENTS.md', 'AGENTS.md'],
    ['AGENTS.md', 'CLAUDE.md']
  ])
    place(
      to,
      tpl(from),
      to === 'AGENTS.md' || to === 'CLAUDE.md' ? 'the index, read at the start of every session' : 'a reference'
    );
  // Written whole or not at all, like the relay's file (v0.13.2: as every file is now, beside it and renamed).
  const record = JSON.stringify(wrote, null, 1) + '\n',
    hadRecord = read(join(dir, FURNISHED));
  if (!hadRecord?.equals(Buffer.from(record)))
    ops.push({
      kind: 'file',
      rel: FURNISHED,
      data: record,
      why: 'the record of what refresh wrote',
      ...(hadRecord ? { exists: true } : {})
    });
  const quoted = "'" + pkg.replace(/'/g, `'\\''`) + "'";
  const command = `#!/bin/sh
# This manager's own command. It always uses the record in this folder and no other.
# Another project gets its own manager: ${'`'}director new --dir <folder>${'`'}. Copying this folder does not make one.
DIR="$(cd "$(dirname "$0")" && pwd -P)"
for a in "$@"; do [ "$a" = "--state" ] && { echo "director: this command is pinned to $DIR/instance; do not pass --state" >&2; exit 2; }; done
exec ${quoted}/bin/director "$@" --state "$DIR/instance/state.sqlite"
`,
    hadCommand = read(join(dir, 'director'));
  // v0.13.2 (C.1, C.4): the command is this version's when its text and its mode (0755) are; a command whose text is right and whose mode is
  // not (its execute bit lost) has its mode put back, and nothing else.
  if (!hadCommand?.equals(Buffer.from(command)))
    ops.push({
      kind: 'file',
      rel: 'director',
      mode: 0o755,
      why: "this manager's own command",
      data: command,
      ...(hadCommand ? { exists: true } : {})
    });
  else if ((fs.statSync(join(dir, 'director')).mode & 0o777) !== 0o755)
    ops.push({
      kind: 'file',
      rel: 'director',
      mode: 0o755,
      why: "this manager's own command",
      data: command,
      exists: true,
      modeOnly: true
    });
  // v0.13.1 (A): every place is checked before anything is written. A folder on the way must be a folder or absent; a file must be a file or absent.
  const conflicts = new Set<string>(),
    wantDir = (rel: string) => {
      for (let p = rel; p && p !== '.'; p = dirname(p)) {
        const k = kind(join(dir, p));
        if (k !== 'absent' && k !== 'dir')
          conflicts.add(
            `${p}: ${k === 'file' ? 'a file' : 'something that is not a folder'} where refresh needs a folder`
          );
      }
    };
  const wantFile = (rel: string) => {
    wantDir(dirname(rel));
    const k = kind(join(dir, rel));
    if (k === 'dir') conflicts.add(`${rel}: a folder where refresh writes a file`);
    else if (k === 'other')
      conflicts.add(
        `${rel}: neither a file nor absent (a link to nothing, or a special file) where refresh writes a file`
      );
  };
  // v0.13.2 (C.2): a file to be replaced must be writable, and so must the folder it is written in (the nearest one there): a read-only
  // file that must change is a conflict, named with what to do; it is never overridden. A file left as it is may be read-only.
  // v0.13.3 (C.1): the nearest folder that exists on the way to `rel`, and the conflict when it cannot be written, named with what to do.
  const nearest = (rel: string) => {
    let f = rel;
    while (f && f !== '.' && kind(join(dir, f)) === 'absent') f = dirname(f);
    return f && f !== '.' ? f : '.';
  };
  const wantIn = (f: string) => {
    const at = f === '.' ? dir : join(dir, f);
    if (kind(at) === 'dir' && !writable(at))
      conflicts.add(
        `${f}/: a folder refresh must write in and cannot (read-only): make it writable (chmod u+w ${f}) or move it`
      );
  };
  const wantWrite = (rel: string) => {
    const p = join(dir, rel);
    if (kind(p) === 'file' && !writable(p))
      conflicts.add(
        `${rel}: read-only, and refresh must change it, so it cannot be written: make it writable (chmod u+w ${rel}) or move it to another name`
      );
    wantIn(nearest(dirname(rel)));
  };
  if (kind(dir) !== 'dir') conflicts.add(`${dir}: not a folder`);
  // v0.13.3 (C.1): a folder refresh would make is made in its nearest existing folder, which must be writable too (0.13.2 asked it only of the
  // folders a file is written in: refresh --check foresaw making prompts/skills/ under a read-only prompts/, and refresh failed with EACCES).
  for (const o of ops) {
    if (o.kind === 'dir') {
      wantDir(o.rel);
      if (kind(join(dir, o.rel)) === 'absent') wantIn(nearest(o.rel));
    } else if (!o.modeOnly) {
      for (const r of [o.rel, ...(o.keep ? [o.keep.rel] : [])]) {
        wantFile(r);
        wantFile(beside(r));
        wantWrite(r);
      }
    }
  }
  return { ops, conflicts: [...conflicts].sort(), kept, record: wrote };
}
/**
 * What a refresh would change: each path it would create or write with other content, each mode it would put back, and each copy of the
 * manager's it would keep. v0.13.2 (C.1): read from the same decision furnish writes from, so the two agree by construction.
 */
export function pending(dir: string, d: Decided): string[] {
  const out: string[] = [];
  for (const o of d.ops) {
    if (o.kind === 'dir') {
      if (kind(join(dir, o.rel)) === 'absent') out.push(`create the folder ${o.rel}/`);
      continue;
    }
    if (o.modeOnly) {
      out.push(`set the mode of ${o.rel} to ${o.mode!.toString(8)} (${o.why}; its text is this version's)`);
      continue;
    }
    if (o.keep) out.push(`keep the manager's ${o.rel} as ${o.keep.rel}`);
    out.push(`${o.exists ? 'replace' : 'write'} ${o.rel} (${o.why})`);
  }
  return out;
}
export class Refused extends Error {
  conflicts: string[];
  constructor(conflicts: string[]) {
    super(
      `nothing was written: ${conflicts.length > 1 ? 'these paths cannot' : 'this path cannot'} take what refresh places:\n${conflicts.map(c => '- ' + c).join('\n')}\nMove each of them to another name (they are the owner's or the manager's, and refresh never removes them), then run ./director refresh again`
    );
    this.conflicts = conflicts;
  }
}
/**
 * Instructions, skills and the pinned command. Safe to run again on an existing manager folder: the record and the plans are not touched.
 * v0.13.1 (A): whole or not begun. Refused with every conflict named before any write; then the guides, the prompt forms, the skills,
 * tool-docs.md, README.md, then AGENTS.md and CLAUDE.md, then the furnished record and the command.
 * v0.13.2 (C): only the ops decided (what changes). Every text is first written beside its target (a replaced file keeps its mode, the
 * command gets 0755); a write that fails there removes what was written beside and changes no target. Then the renames, in that order.
 */
export function furnish(dir: string, pkg: string, w: Writer = disk): { dir: string; kept: boolean; changed: number } {
  const d = decide(dir, pkg);
  if (d.conflicts.length) throw new Refused(d.conflicts);
  const changed = pending(dir, d).length;
  for (const o of d.ops) if (o.kind === 'dir' && kind(join(dir, o.rel)) === 'absent') w.mkdir(join(dir, o.rel));
  const files = d.ops.filter(o => o.kind === 'file' && !o.modeOnly) as Extract<Op, { kind: 'file' }>[],
    written: string[] = [];
  try {
    for (const o of files) {
      const p = join(dir, o.rel),
        mode = o.mode ?? (o.exists ? fs.statSync(p).mode & 0o777 : undefined);
      if (o.keep) {
        const k = beside(join(dir, o.keep.rel));
        written.push(k);
        w.write(k, o.keep.data);
      }
      written.push(beside(p));
      w.write(beside(p), o.data);
      if (mode !== undefined) w.chmod(beside(p), mode);
    }
  } catch (e) {
    for (const t of written) {
      try {
        w.remove(t);
      } catch {}
    }
    throw e;
  }
  for (const o of d.ops) {
    if (o.kind !== 'file') continue;
    const p = join(dir, o.rel);
    if (o.modeOnly) {
      w.chmod(p, o.mode!);
      continue;
    }
    if (o.keep) w.rename(beside(join(dir, o.keep.rel)), join(dir, o.keep.rel));
    w.rename(beside(p), p);
  }
  return { dir, kept: d.kept, changed };
}
