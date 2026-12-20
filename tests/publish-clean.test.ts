// v0.11.2: the package can be handed to anyone (docs/PLAN-0.11.2.md, P2 to P4). Every text file outside node_modules and .git is read;
// a failure names file, line and rule, never the text it found, so that its own output can be kept in the package.
// The sample values in the scanner's own test are put together at run time, so this file holds none of them and does not flag itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Names found in the package today that identify no one: the neutral user of the examples, the lead's work container, and placeholders.
const HOMES = new Set(['owner', 'you', 'claude', 'NAME']);
// The neutral volume of the examples, the course disk named in the original design, and a placeholder.
const VOLUMES = new Set(['work', 'disk2-1', 'NAME']);
const NAME = '([A-Za-z0-9][A-Za-z0-9._-]*)';
const RULES: [string, RegExp, (m: RegExpExecArray) => boolean][] = [
  ['home folder', new RegExp(`/(?:Users|home)/${NAME}`, 'g'), m => !HOMES.has(m[1])],
  [
    'home folder, encoded',
    new RegExp(`(?:-|%2[Ff])Users(?:-|%2[Ff])${NAME}`, 'g'),
    m => !HOMES.has(m[1].split(/-|%2[Ff]/)[0])
  ],
  ['volume', new RegExp(`/Volumes/${NAME}`, 'g'), m => !VOLUMES.has(m[1])],
  ['notification topic', /ntfy\.sh\/([^\s<`'"\\)\]]+)/g, () => true],
  [
    'email address',
    /([A-Za-z0-9._%+-]+)@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g,
    m => !invented(m[1], m[2].toLowerCase())
  ]
];
/** The addresses the package may carry: reserved example domains, GitHub's SSH user, and a no-reply address of the neutral user. */
function invented(local: string, domain: string) {
  if (/^example\.(invalid|org|com|net)$/.test(domain) || /\.(invalid|test|example)$/.test(domain)) return true;
  if (local === 'git' && domain === 'github.com') return true;
  return domain === 'users.noreply.github.com' && /^\d+\+owner$/.test(local);
}
/** Each finding as "file:line (rule)"; the text itself is never returned. */
export function scan(file: string, text: string): string[] {
  const out: string[] = [];
  text.split('\n').forEach((line, i) => {
    for (const [rule, re, bad] of RULES) {
      re.lastIndex = 0;
      for (let m; (m = re.exec(line));)
        if (bad(m)) {
          out.push(`${file}:${i + 1} (${rule})`);
          break;
        }
    }
  });
  return out;
}
function textFiles(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) textFiles(p, acc);
    else if (e.isFile()) acc.push(p);
  }
  return acc;
}

// The scanner itself: each rule fires on an invented value and stays quiet on the neutral ones, so the whole-package test cannot pass by being blind.
test('publish-clean: the scanner finds an unknown home folder, volume, topic and address, and passes the neutral ones', () => {
  const s = (...p: string[]) => p.join('/'),
    someone = 'jdoe' + 'sample';
  const bad = [
    s('', 'Users', someone, 'x'),
    s('', 'home', someone),
    `-Users-${someone}-proj`,
    s('', 'Volumes', 'Backup' + 'Disk'),
    `https://${['ntfy', 'sh'].join('.')}/abc123topic`,
    `${someone}@${'mail'}.com`,
    `${someone}@users.noreply.github.com`
  ];
  for (const b of bad)
    assert.equal(scan('f', `see ${b} here`).length, 1, `not found: rule for sample ${bad.indexOf(b)}`);
  const good = [
    s('', 'Users', 'owner', 'x'),
    s('', 'home', 'claude', 'x'),
    s('', 'Volumes', 'work'),
    s('', 'Volumes', '...'),
    'https://ntfy.sh/<your-topic>',
    'owner@example.invalid',
    '123+owner@users.noreply.github.com',
    'git@github.com:acme/demo.git',
    'typescript@5.6.3'
  ];
  for (const g of good) assert.deepEqual(scan('f', `see ${g} here`), [], `flagged: neutral sample ${good.indexOf(g)}`);
  assert.deepEqual(scan('f', `a\nb ${bad[0]}`), ['f:2 (home folder)'], 'file and line, not the text');
});

// The package names no machine, account, volume, topic or real address, in any text file, fixtures and evidence included.
test('publish-clean: no text file names a home folder, volume, notification topic or address outside the neutral ones', () => {
  const files = textFiles(ROOT);
  assert.ok(files.length > 100, `read ${files.length} files`);
  const hits: string[] = [];
  for (const f of files) {
    const buf = readFileSync(f);
    if (buf.includes(0)) continue;
    hits.push(...scan(relative(ROOT, f), buf.toString('utf8')));
  }
  assert.equal(hits.length, 0, `${hits.length} line(s) to make neutral:\n${hits.join('\n')}`);
});

// A licence ships with the package, and package.json names the same one.
test('publish-clean: LICENSE exists and package.json names the same licence', () => {
  assert.ok(existsSync(join(ROOT, 'LICENSE')), 'LICENSE is missing');
  const first = readFileSync(join(ROOT, 'LICENSE'), 'utf8')
      .split('\n')
      .find(l => l.trim())
      ?.trim(),
    ids: Record<string, string> = { 'MIT License': 'MIT' };
  assert.ok(first && ids[first], `LICENSE starts with a licence this test knows: ${first}`);
  assert.equal(
    JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).license,
    ids[first!],
    'package.json "license" matches LICENSE'
  );
});

// The install script takes the package and the managers as arguments: with none it prints its usage, and a folder without a package is refused.
test('publish-clean: the install script has no default folders and refuses without a package', () => {
  const install = join(ROOT, 'docs', 'install', 'install-0.13.10.sh');
  assert.ok(existsSync(install), 'docs/install/install-0.13.10.sh');
  const sh = readFileSync(install, 'utf8');
  assert.doesNotMatch(sh, /PD_PKG|PD_M1|PD_M2/);
  assert.doesNotMatch(sh, /\/(Users|Volumes)\//);
  assert.match(sh, /^HERE="\$\{PD_HERE:-\$\(cd "\$\(dirname "\$0"\)" && pwd\)\}"$/m);
  let r = spawnSync('bash', [install], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stdout, /^usage: bash install-0\.13\.10\.sh PACKAGE_FOLDER \[MANAGER_FOLDER \.\.\.\]/);
  const dir = mkdtempSync(join(tmpdir(), 'pd-install-refusal-'));
  try {
    r = spawnSync('bash', [install, dir], { encoding: 'utf8' });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /STOPPED: there is no package at /);
    assert.doesNotMatch(r.stdout, /== 2\./, 'nothing after step 1');
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'another-package', version: '1.0.0' }));
    r = spawnSync('bash', [install, dir], { encoding: 'utf8' });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /holds a package, but not Project Director/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
