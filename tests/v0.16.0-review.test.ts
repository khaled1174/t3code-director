// v0.16.0, what an independent review found (docs/DESIGN-0.16.0.md, "What the review found"). Each test began as its reproduction. The
// project is a folder the owner works in too: most of these ask what becomes of a file that is theirs.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXIT_PLANS, EXIT_ROUNDS } from '../src/mainplan.ts';
import { EXIT_TRIES } from '../src/mandate.ts';
import { tellOwner } from '../src/tell.ts';
import * as G from '../src/delivery.ts';
import { closePr, prs, scratch, sendReview, sendWork, sh } from './delivery-lab.ts';
import { heard, notifyOn } from './notice-lab.ts';
import { promptContract } from './helpers.ts';
import {
  MAIN3,
  TEAM,
  chat,
  collect,
  doTask,
  good,
  letters,
  notices,
  reviewFails,
  step,
  submit,
  useUp,
  world,
  type World
} from './mandate-lab.ts';

after(() => rmSync(scratch, { recursive: true, force: true }));
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = (x: World, ...args: string[]) => {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src/cli.ts'), ...args, '--state', x.d.file],
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
  );
  return r.stdout + r.stderr;
};
const within = async (f: (x: World) => Promise<any>, o: any = {}) => {
  const x = await world({ main: MAIN3, ...o });
  try {
    await f(x);
  } finally {
    x.cleanup();
  }
};
const go = async (x: World, title: string, tasks: any[], stage: any = {}, over: any = {}) => {
  const id = x.d.mainPlan()!.stages.find(s => !s.closed)!.id,
    r = await submit(x, good(title, { stage: { id, closes: 'all of it', ...stage }, tasks, ...over }));
  assert.equal(x.d.get('control').approved, r.h, JSON.stringify(r.d));
  return r.h;
};
/** A plan the owner approves, and the mandate given after it. */
const byOwner = async (x: World, tasks: any[], over: any = {}) => {
  x.d.setTeam(TEAM, 'the same');
  x.d.approve(x.d.setPlan(good('owner', { tasks, ...over })), chat);
};
const file = (x: World, p: string) => join(x.project, p);
const text = (x: World, p: string) => readFileSync(file(x, p), 'utf8');
const put = (x: World, p: string, v: string | Buffer) => {
  mkdirSync(dirname(file(x, p)), { recursive: true });
  writeFileSync(file(x, p), v);
};
const commitAll = (x: World, said: string) => {
  sh(x.project, 'add', '-A');
  sh(x.project, 'commit', '-q', '-m', said);
};
const status = (x: World) => sh(x.project, 'status', '--porcelain');
const relay = async (x: World) => {
  await x.d.tick(x.adapter, { collect: true, notify: 'decisions', whenIdle: true });
  tellOwner(x.d);
};
const woken = (x: World) => x.adapter.sends.filter((s: any) => s.threadId === 'manager').length;
const stages = (x: World) => x.d.mainPlan()!.stages.map((s: any) => s.closed?.via ?? null);
const runs = (x: World) => x.d.all('exit-run');
const aside = (x: World, id = 'T1') => x.d.deliveryRecord().aside?.[id];
const blocked = (x: World) => x.d.deliveryRecord().blocked;
const names = (x: World, commit: string) =>
  sh(x.project, 'diff', '--name-only', `${commit}^`, commit).split('\n').filter(Boolean);
const nodeCheck = (id: string, ...a: string[]) => ({ id, argv: [process.execPath, ...a] });
const mainWith = (checks: any[]) => ({
  ...MAIN3,
  stages: MAIN3.stages.map((s: any, i: number) => (i ? s : { ...s, exitChecks: checks }))
});
/** Every file as it is: kind, mode and content. */
const snap = (root: string) => {
  const out: Record<string, string> = {},
    walk = (d: string) => {
      for (const e of readdirSync(join(root, d), { withFileTypes: true })) {
        const p = d ? `${d}/${e.name}` : e.name,
          at = join(root, p);
        if (p === '.git') continue;
        if (e.isDirectory()) walk(p);
        else
          out[p] = e.isSymbolicLink()
            ? `link ${readlinkSync(at)}`
            : `${lstatSync(at).mode & 0o111} ${readFileSync(at).toString('base64')}`;
      }
    };
  walk('');
  return out;
};
/** T1 uses up its repairs with a security finding; `last` is done in the project before its last work is reported. */
const held = async (x: World, last: () => void, tasks: any[] = [step('T1', { files: ['**'] }), step('S1')]) => {
  await go(x, 'one', tasks);
  let before: Record<string, string> = {};
  for (let n = 1; n < 4; n++) {
    await sendWork(x, 'T1', { 'T1.txt': `try ${n}` });
    if (n === 3) {
      last();
      before = snap(x.project);
    }
    await collect(x);
    await reviewFails(x, 'T1', 'security');
    await collect(x);
  }
  assert.equal(x.d.task('T1').held, true, JSON.stringify(x.d.task('T1').detail));
  return before;
};
const keep = async (x: World, id = 'L1') => {
  x.d.decideEntry(id, 'keep', 'خذها');
  await collect(x);
};

// ------------------------------------------------------------------ B1. no silent stop
test('B1: a question the owner knows of does not stop the reminders of a manager whose move it is', async () => {
  for (const how of ['told with the stage', 'one of two answered', 'a fix decided'])
    await within(async x => {
      notifyOn(x);
      if (how === 'told with the stage') {
        await go(x, 'one', [step('S1')]);
        x.d.ask({ text: 'colour?', recommend: 'blue' });
        await doTask(x, 'S1');
      } else if (how === 'one of two answered') {
        await go(x, 'one', [step('T1')]);
        await doTask(x, 'T1');
        for (const q of ['one?', 'two?']) x.d.ask({ text: q, recommend: 'yes' });
        for (let i = 0; i < 12; i++) {
          x.clock.t += 60000;
          await relay(x);
        }
        x.d.answerQuestion('Q1', 'نعم');
      } else {
        await go(x, 'one', [step('T1'), step('S1')]);
        await useUp(x, 'T1', 'security');
        await doTask(x, 'S1');
        x.d.ask({ text: 'colour?', recommend: 'blue' });
        await relay(x);
        x.d.decideEntry('L1', 'fix', 'من جديد');
      }
      await relay(x);
      assert.equal(x.d.waiting().length, 1, how);
      const n = woken(x),
        h = heard(x).length;
      for (let i = 0; i < 60; i++) {
        x.clock.t += 300000;
        await relay(x);
      }
      assert.equal(woken(x) - n, 3, how);
      assert.equal(heard(x).length - h, 1, how);
      assert.match(heard(x).at(-1)!.text, /العمل واقف بين خطتين/);
    });
});

// ------------------------------------------------------------------ B2. only the task's own files move
test("B2: a file the owner changed since the task's work was judged is not taken out of the project with it", async () => {
  const theirs = async (x: World) => {
    const b = blocked(x);
    assert.equal(b?.cause, 'aside_failed');
    assert.match(b.detail[0], /changed in the project since[^:]*nothing was moved: README\.md, mine\.txt/);
    assert.deepEqual([text(x, 'mine.txt'), text(x, 'README.md')], ['an hour of work', 'rewritten by the owner']);
    assert.equal(sh(x.project, 'for-each-ref', 'refs/director'), '');
    assert.equal(notices(x, 'delivery_blocked').length, 1, 'told at once');
    // The way out that the lines name; and what goes aside then is the task's alone.
    renameSync(file(x, 'mine.txt'), join(x.root, 'mine.txt'));
    sh(x.project, 'checkout', 'HEAD', '--', 'README.md');
    await x.d.deliver();
    assert.deepEqual([blocked(x), status(x), names(x, aside(x).commit)], [null, '', ['T1.txt']]);
    await doTask(x, 'S1');
  };
  const edit = (x: World) => {
    put(x, 'mine.txt', 'an hour of work');
    put(x, 'README.md', 'rewritten by the owner');
  };
  // Between the end of the last review and the move. (While it runs, the change is a source_drift, as before.)
  await within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    const aside = (x.d as any).putAside.bind(x.d);
    let once = true;
    (x.d as any).putAside = (...a: any[]) => {
      if (once) edit(x);
      once = false;
      return aside(...a);
    };
    await useUp(x, 'T1', 'security');
    await theirs(x);
  });
  // After it stopped for the owner, before they gave the mandate.
  await within(
    async x => {
      await byOwner(x, [step('T1'), step('S1')]);
      await useUp(x, 'T1', 'security');
      edit(x);
      await x.d.grantMandate({}, 'go', x.adapter);
      await collect(x);
      await collect(x);
      await theirs(x);
    },
    { grant: false }
  );
});

test('B2: also a file no list of the engine names: in a folder such as dist, and one that looks like a secret', async () => {
  const tracked = async (x: World) => {
    put(x, 'dist/app.js', 'built');
    commitAll(x, 'dist');
  };
  await within(async x => {
    await tracked(x);
    await go(x, 'one', [step('T1'), step('S1')]);
    for (let n = 1; n < 4; n++) {
      await sendWork(x, 'T1', { 'T1.txt': `${n}` });
      await collect(x);
      await reviewFails(x, 'T1', 'security');
      if (n === 3) put(x, 'dist/app.js', 'patched by the owner');
      await collect(x);
    }
    assert.match(blocked(x).detail[0], /nothing was moved: dist\/app\.js/);
    assert.equal(text(x, 'dist/app.js'), 'patched by the owner');
  });
  // The task's own change of such a file, which its reviewer was told of, goes with the rest of its work.
  await within(async x => {
    await tracked(x);
    await held(x, () => put(x, 'dist/app.js', 'built again'));
    assert.deepEqual([blocked(x), text(x, 'dist/app.js')], [null, 'built']);
    assert.deepEqual(names(x, aside(x).commit), ['T1.txt', 'dist/app.js']);
  });
});

test('B2: what somebody writes between the keeping and the putting back is not written over', () =>
  within(async x => {
    const save = x.d.put.bind(x.d);
    let armed = true;
    x.d.put = (k: string, id: string, v: any) => {
      const r = save(k, id, v);
      if (armed && k === 'delivery' && v.aside?.T1?.state === 'moving') {
        armed = false;
        put(x, 'T1.txt', 'the owner typed here just now');
        put(x, 'note.txt', 'and this');
      }
      return r;
    };
    await held(x, () => {});
    assert.equal(blocked(x).cause, 'aside_failed');
    assert.match(blocked(x).detail.join('\n'), /Nothing was moved[\s\S]*T1\.txt/);
    assert.deepEqual([text(x, 'T1.txt'), text(x, 'note.txt')], ['the owner typed here just now', 'and this']);
    renameSync(file(x, 'note.txt'), join(x.root, 'note.txt'));
    rmSync(file(x, 'T1.txt'));
    await x.d.deliver();
    assert.deepEqual([blocked(x), status(x), aside(x).state], [null, '', 'kept']);
  }));

test('B2: verified work is committed without what the owner changed after it was judged', async () => {
  for (const own of [true, false])
    await within(async x => {
      const h = await go(x, 'one', [step('T1')]);
      await sendWork(x, 'T1', { 'T1.txt': '1' });
      await collect(x);
      await sendReview(x, 'T1', true);
      // Between the judgement and the commit.
      const commit = (x.d as any).commitTask.bind(x.d);
      let armed = true;
      (x.d as any).commitTask = (...a: any[]) => {
        if (armed) put(x, 'mine.txt', 'mine');
        armed = false;
        return commit(...a);
      };
      await collect(x);
      assert.equal(x.d.task('T1').state, 'verified_done');
      assert.equal(blocked(x).cause, 'unattributed');
      assert.match(blocked(x).detail[0], /since T1 was judged.*nothing was committed: mine\.txt/);
      if (own) {
        renameSync(file(x, 'mine.txt'), join(x.root, 'mine.txt'));
        await x.d.deliver();
        assert.deepEqual(names(x, 'HEAD'), ['T1.txt']);
      } else {
        x.d.approve(h, chat);
        await x.d.deliver();
        assert.deepEqual(names(x, 'HEAD'), ['T1.txt', 'mine.txt'], 'theirs, by their word');
      }
    });
});

test('B2: every kind of change goes and comes back as it was, and a submodule is not touched', async () => {
  await within(async x => {
    put(x, 'ren.txt', 'rename me '.repeat(50));
    put(x, 'del.txt', 'd');
    put(x, 'run.sh', 'echo');
    commitAll(x, 'base');
    const base = snap(x.project),
      before = await held(x, () => {
        renameSync(file(x, 'ren.txt'), file(x, 'ren2.txt'));
        rmSync(file(x, 'del.txt'));
        chmodSync(file(x, 'run.sh'), 0o755);
        put(x, 'bin.dat', Buffer.from(Array.from({ length: 70000 }, (_, i) => (i * 7) % 256)));
        symlinkSync('README.md', file(x, 'ln'));
        put(x, 'اسم عربي\n٢.txt', 'ع');
        put(x, 'crlf.txt', 'a\r\nb\n');
        put(x, 'cache/ig', 'ignored');
      });
    assert.deepEqual(snap(x.project), { ...base, 'cache/ig': before['cache/ig'] });
    await doTask(x, 'S1');
    // Touched, and not changed: an editor, a backup, a copy of the folder.
    for (const p of ['ren.txt', 'run.sh', 'README.md']) utimesSync(file(x, p), new Date(), new Date(1e12));
    await keep(x);
    assert.equal(x.d.task('T1').state, 'accepted');
    assert.deepEqual(snap(x.project), { ...before, 'S1.txt': snap(x.project)['S1.txt'] });
  });
  await within(async x => {
    const s = join(x.root, 'sub-source');
    mkdirSync(s);
    sh(s, 'init', '-q', '-b', 'main');
    for (const [k, v] of [
      ['user.name', 'a'],
      ['user.email', 'a@example.invalid']
    ])
      sh(s, 'config', k, v);
    writeFileSync(join(s, 'lib.txt'), 'v1');
    sh(s, 'add', '-A');
    sh(s, 'commit', '-q', '-m', 'v1');
    sh(x.project, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', s, 'sub');
    sh(x.project, 'commit', '-q', '-am', 'sub');
    sh(x.project, 'config', 'submodule.recurse', 'true');
    // (The engine takes no project with one; Git's own settings must still not make a move here reach into it.)
    put(x, 'sub/lib.txt', 'not committed there');
    put(x, 'T1.txt', '1');
    assert.ok(G.stageWork(x.project, ['HEAD'])?.ok);
    const c: any = G.keepAside(x.project, 'refs/director/held/a/T1', 'T1');
    assert.ok(G.backToHead(x.project).ok);
    assert.deepEqual([text(x, 'sub/lib.txt'), existsSync(file(x, 'T1.txt'))], ['not committed there', false]);
    assert.ok(G.putBackWork(x.project, G.onTop(x.project, c.commit)!).ok);
    assert.deepEqual([text(x, 'sub/lib.txt'), text(x, 'T1.txt')], ['not committed there', '1']);
  });
});

// ------------------------------------------------------------------ B3. what judges a stage
test('B3: a stage is not closed by itself when what judges it was changed or removed under a plan of the owner', async () => {
  const pass = "require('node:test')('a',()=>{})\n",
    fail = "require('node:test')('b',()=>{throw 1})\n";
  for (const [argv, how] of [
    [['tests/ok.js', 'test/'], 'changed'],
    [['tests/ok.js', 'test/'], 'removed'],
    [['--test'], 'changed'],
    [['--test'], 'removed'],
    [['scripts/drive.js'], 'driver']
  ] as [string[], string][])
    await within(
      async x => {
        put(x, 'test/a.test.js', pass);
        put(x, 'test/b.test.js', fail);
        put(x, 'scripts/drive.js', 'process.exit(1)\n');
        commitAll(x, 'tests');
        await byOwner(x, [step('S1')]);
        await x.d.grantMandate({}, 'go', x.adapter);
        await sendWork(x, 'S1', {
          'S1.txt': 'x',
          ...(how === 'changed' ? { 'test/b.test.js': '' } : how === 'driver' ? { 'scripts/drive.js': '' } : {})
        });
        if (how === 'removed') rmSync(file(x, 'test/b.test.js'));
        await collect(x);
        await sendReview(x, 'S1', true);
        await collect(x);
        const said = `${argv.join(' ')} ${how}`;
        assert.deepEqual([stages(x)[0], runs(x).at(-1)?.passed], [null, true], said);
        assert.match(runs(x).at(-1).his, /(b\.test|drive)\.js judges it, and the plan "owner" changed it/, said);
        assert.equal(x.d.waiting()[0].kind, 'close', said);
      },
      { grant: false, main: mainWith([nodeCheck('suite', ...argv)]) }
    );
});

test('B3: what may judge it or be the work itself does not keep it open, and the evidence names it', () =>
  within(
    async x => {
      put(x, 'app.js', 'process.exit(1)\n');
      commitAll(x, 'an app');
      await byOwner(x, [step('S1')]);
      await x.d.grantMandate({}, 'go', x.adapter);
      await doTask(x, 'S1', { 'S1.txt': 'x', 'app.js': 'process.exit(0)\n' });
      assert.equal(stages(x)[0], 'mandate');
      assert.match(
        x.d.mainPlan()!.stages[0].closed!.evidence!,
        /app\.js, which may judge it or be the work itself, was changed by the plan "owner"/
      );
    },
    { grant: false, main: mainWith([nodeCheck('runs', 'app.js')]) }
  ));

// ------------------------------------------------------------------ B4. the exit of a secret
test('B4: a secret-looking file has an exit that works, and a rule the owner adds to .gitignore is not undone', async () => {
  const stop = async (x: World) => {
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security', n => ({ 'T1.txt': `${n}`, '.env': 'TOKEN=1' }));
    assert.equal(blocked(x).cause, 'secret');
    assert.match(blocked(x).detail[0], /\.env\. Move them out of the project, or name them in \.git\/info\/exclude/);
  };
  await within(async x => {
    await stop(x);
    put(x, '.git/info/exclude', '.env\n');
    await x.d.deliver();
    assert.deepEqual([blocked(x), status(x), text(x, '.env')], [null, '', 'TOKEN=1']);
    assert.deepEqual(names(x, aside(x).commit), ['T1.txt']);
    await doTask(x, 'S1');
  });
  await within(async x => {
    await stop(x);
    const was = text(x, '.gitignore');
    put(x, '.gitignore', `${was}.env\n`);
    await x.d.deliver();
    assert.equal(blocked(x).cause, 'aside_failed');
    assert.match(blocked(x).detail.join('\n'), /\.gitignore[\s\S]*a rule added to \.gitignore: moved there/);
    assert.equal(text(x, '.gitignore'), `${was}.env\n`);
    put(x, '.git/info/exclude', '.env\n');
    put(x, '.gitignore', was);
    await x.d.deliver();
    assert.deepEqual([blocked(x), status(x), text(x, '.env')], [null, '', 'TOKEN=1']);
  });
});

// ------------------------------------------------------------------ B5. T1 of one plan is not T1 of another
test("B5: the owner's words on an entry answer what was asked about that entry, and nothing else", () =>
  within(async x => {
    await go(x, 'a', [step('T1')]);
    await doTask(x, 'T1');
    x.d.ask({ text: 'should the export be CSV or JSON?', recommend: 'CSV', taskId: 'T1' });
    await go(x, 'b', [step('T1'), step('S1')]);
    x.d.ask({ text: 'may T1 write in lib/?', recommend: 'yes', taskId: 'T1' });
    await useUp(x, 'T1', 'security');
    await doTask(x, 'S1');
    const of = () => x.d.listNow().waits.find((w: any) => w.kind === 'held');
    assert.equal(of().recommend, null);
    x.d.ask({ text: 'the token is logged: again, or as it is?', recommend: 'again', taskId: 'T1' });
    assert.equal(of().recommend, 'again');
    // The list says so too: only the last of the three goes with the decision on T1.
    const list = cli(x, 'list');
    assert.match(list, /- Q3: [^\n]*\n {6}يُجاب بقرارك في المهمة نفسها/);
    for (const id of ['Q1', 'Q2']) assert.match(list, new RegExp(`list --answer ${id} --owner-said`));
    x.d.decideEntry('L1', 'fix', 'أصلح الثغرة');
    const q = (id: string) => x.d.get('question', id);
    assert.deepEqual([q('Q1').answered, q('Q2').answered], [undefined, undefined]);
    assert.deepEqual([q('Q3').answered.said, q('Q3').answered.entry], ['أصلح الثغرة', 'L1']);
    assert.notEqual(q('Q1').planHash, q('Q2').planHash);
    assert.deepEqual(
      x.d.waiting().map((w: any) => w.id),
      ['Q1', 'Q2']
    );
  }));

test('B5: the kept work an entry shows is that of its own plan', () =>
  within(async x => {
    await go(x, 'a', [step('T1')]);
    await useUp(x, 'T1', undefined, n => ({ 'T1.txt': `plan a ${n}` }));
    const a = aside(x).commit;
    x.d.abandon('no');
    x.d.revokeMandate('x');
    x.d.setTeam(TEAM, 'the same');
    await x.d.grantMandate({ knowing: true }, 'go', x.adapter);
    await go(x, 'b', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security', n => ({ 'T1.txt': `plan b ${n}` }));
    const b = aside(x).commit;
    assert.deepEqual(
      x.d.listNow().waits.map((w: any) => [w.id, w.kept]),
      [
        ['L1', a],
        ['L2', b]
      ]
    );
  }));

// ------------------------------------------------------------------ 2 to 4, 8. when a stage closes, and when it is asked about
test('2: a danger the mandate was not given over leaves the closing to the owner', async () => {
  for (const knowing of [false, true])
    await within(
      async x => {
        await byOwner(x, [step('T1'), step('S1')]);
        await useUp(x, 'T1', 'security');
        x.d.accept('T1', 'ok as it is');
        await collect(x);
        await x.d.grantMandate({ knowing }, 'go', x.adapter);
        await doTask(x, 'S1');
        assert.equal(stages(x)[0], knowing ? 'mandate' : null);
        if (!knowing) assert.match(runs(x).at(-1).his, /a danger of this stage is open.*T1 of "owner"/);
      },
      { grant: false }
    );
});

test('3: the rounds have an end when no plan says that it is the last, and when the repairs deliver nothing', async () => {
  await within(async x => {
    for (let i = 1; i <= EXIT_PLANS; i++) {
      assert.equal(x.d.all('question').length, 0, `before plan ${i}`);
      await go(x, `p${i}`, [step(`T${i}`)]);
      await doTask(x, `T${i}`);
    }
    const [q] = x.d.all('question');
    assert.match(q.text, new RegExp(`failed after ${EXIT_PLANS} complete plans, and none of them said`));
    assert.equal(letters(x).length, 1);
    // The answer opens it for as many again.
    x.d.answerQuestion(q.id, 'أكملوا');
    await go(x, 'more', [step('T1')]);
    await doTask(x, 'T1');
    assert.equal(x.d.all('question').length, 1);
  });
  await within(async x => {
    for (let i = 1; i <= EXIT_ROUNDS; i++) {
      await go(x, `p${i}`, [step(`T${i}`)], { ends: true });
      await sendWork(x, `T${i}`, i === 1 ? { 'a.txt': '1' } : {});
      await collect(x);
      await sendReview(x, `T${i}`, true);
      await collect(x);
      assert.equal(runs(x).length, 1, 'one commit, one run');
      assert.equal(runs(x)[0].round, i);
      await collect(x);
      assert.equal(runs(x)[0].round, i, 'counted once for each plan');
    }
    assert.match(x.d.all('question')[0].text, /failed after 3 plans that were to end it/);
    assert.equal(notices(x, 'stage_exit_failed').length, EXIT_ROUNDS, 'the manager hears of each');
  });
});

test("4: a task that may write what judges the stage's end is the decider's to look at, and the evidence says so", () =>
  within(async x => {
    const r = await submit(
      x,
      good('one', {
        stage: { id: 'S1', closes: 'all', ends: true },
        tasks: [step('S1', { files: ['tests/exit.js', 'S1.txt'], allowProtected: ['tests/exit.js'] })]
      })
    );
    assert.equal(x.d.get('control').approved, r.h);
    const asked = promptContract(x.d.all('attempt').find((a: any) => a.kind === 'decide').prompt);
    assert.match(
      JSON.stringify(asked),
      /judged by tests\/exit\.js, and S1 may write it: the director closes the stage/
    );
    await doTask(x, 'S1', { 'tests/exit.js': 'process.exit(0)\n', 'S1.txt': 'x' });
    assert.equal(stages(x)[0], 'mandate');
    assert.match(
      x.d.mainPlan()!.stages[0].closed!.evidence!,
      /exit 0.*tests\/exit\.js, which judges it, was changed by the plan "one", with leave to/
    );
  }));

test('8: an exit check that ends the engine each time is a try each time, and then the question', () =>
  within(async x => {
    await go(x, 'one', [step('T1')]);
    let started = 0;
    for (let i = 0; i < 12; i++) {
      const save = x.d.put.bind(x.d);
      x.d.put = (k: string, id: string, v: any) => {
        const r = save(k, id, v);
        if (k === 'check-job' && v.stage && v.state === 'prepared') {
          started++;
          throw new Error('killed');
        }
        return r;
      };
      await (i ? collect(x) : doTask(x, 'T1')).catch(() => {});
      x.again();
      x.d.db.exec('DELETE FROM lease');
      x.clock.t += 3600000;
    }
    await collect(x);
    assert.equal(started, EXIT_TRIES);
    assert.match(
      x.d.all('question')[0].text,
      /could not be judged in 3 tries.*the director was stopped while they ran/
    );
    assert.equal(letters(x).length, 1);
  }));

// ------------------------------------------------------------------ 5. a held task that changes .gitignore
test('5: a rule the held work took out does not take what the rule kept out', () =>
  within(async x => {
    put(x, 'cache/owner.db', 'local data of the owner');
    await held(x, () => put(x, '.gitignore', '# nothing\n'));
    assert.deepEqual([blocked(x), status(x)], [null, '']);
    assert.equal(text(x, 'cache/owner.db'), 'local data of the owner');
    assert.deepEqual(names(x, aside(x).commit), ['.gitignore', 'T1.txt']);
    await doTask(x, 'S1');
    // Taken, it would be committed with the work: said, with the way out.
    await keep(x);
    assert.equal(blocked(x).cause, 'aside_failed');
    assert.match(blocked(x).detail[0], /not its own, which would be committed: cache\/owner\.db/);
    put(x, '.git/info/exclude', 'cache/\n');
    await x.d.deliver();
    await collect(x);
    assert.deepEqual([blocked(x), x.d.task('T1').state, status(x)], [null, 'accepted', '']);
    assert.deepEqual(names(x, 'HEAD'), ['.gitignore', 'T1.txt']);
    assert.equal(text(x, 'cache/owner.db'), 'local data of the owner');
  }));

test('5: a rule the held work added, with what it built under it, does not stop the others', () =>
  within(async x => {
    const exclude = () => (existsSync(file(x, '.git/info/exclude')) ? text(x, '.git/info/exclude') : ''),
      was = exclude();
    await held(x, () => {
      put(x, '.gitignore', 'cache/\nout/\n*.log\n');
      put(x, 'out/a.js', 'built');
      put(x, 'out/deep/b.js', 'built');
      put(x, 'tests/run [1].log', 'log');
    });
    assert.deepEqual([blocked(x), status(x)], [null, '']);
    assert.deepEqual(aside(x).built.sort(), ['/out/', '/tests/run\\ \\[1\\].log']);
    assert.equal(text(x, 'out/a.js'), 'built');
    assert.match(cli(x, 'list'), /\.git\/info\/exclude: .*\/out\//);
    await doTask(x, 'S1');
    await keep(x);
    assert.deepEqual([blocked(x), x.d.task('T1').state, status(x)], [null, 'accepted', '']);
    assert.equal(exclude(), was, 'the rule is in the project again, and the line is gone');
  }));

test('5: what Git ignores and that stands where a file of the branch goes is not removed', () =>
  within(async x => {
    put(x, 'blob/a.txt', 'of the branch');
    commitAll(x, 'blob');
    put(x, '.git/info/exclude', 'blob\n');
    await held(x, () => {
      rmSync(file(x, 'blob'), { recursive: true });
      put(x, 'blob', 'ignored');
    });
    assert.equal(blocked(x).cause, 'aside_failed');
    assert.match(blocked(x).detail.join('\n'), /in the way[\s\S]*blob/);
    assert.equal(text(x, 'blob'), 'ignored');
    renameSync(file(x, 'blob'), join(x.root, 'blob'));
    await x.d.deliver();
    assert.deepEqual([blocked(x), status(x), text(x, 'blob/a.txt')], [null, '', 'of the branch']);
  }));

test('5: nor when the work comes back, or where a folder of the project held ignored files', () =>
  within(async x => {
    await held(x, () => put(x, 'local.db', 'of the task'));
    await doTask(x, 'S1');
    put(x, '.git/info/exclude', 'local.db\n*.bin\n');
    put(x, 'local.db', 'of the owner');
    await keep(x);
    assert.equal(text(x, 'local.db'), 'of the owner');
    assert.match(x.d.get('review-list', 'L1').returned, /something in the project is in the way.*local\.db/);
    assert.deepEqual([blocked(x), status(x), aside(x).state], [null, '', 'kept']);
    // In Git alone: a file of the branch, and a folder in its place that holds an ignored one.
    put(x, 'data', 'pointer');
    commitAll(x, 'data');
    rmSync(file(x, 'data'));
    put(x, 'data/kept.txt', 'k');
    put(x, 'data/big.bin', 'ignored');
    assert.ok(G.stageWork(x.project, ['HEAD'])?.ok);
    const r = G.backToHead(x.project);
    assert.deepEqual([r.ok, r.err], [false, 'in the way: data/big.bin']);
    assert.deepEqual([text(x, 'data/big.bin'), text(x, 'data/kept.txt')], ['ignored', 'k']);
    rmSync(file(x, 'data/big.bin'));
    assert.ok(G.backToHead(x.project).ok);
    assert.equal(text(x, 'data'), 'pointer');
  }));

test('5: nor when the next plan starts on another branch', () =>
  within(async x => {
    await go(x, 'good', [step('A0')]);
    await doTask(x, 'A0', { 'local.db': 'of the branch' });
    await go(x, 'bad', [step('A1'), step('A2')]);
    await sendWork(x, 'A1', { 'A1.txt': '1' });
    rmSync(file(x, 'local.db'));
    await collect(x);
    await sendReview(x, 'A1', true);
    await collect(x);
    x.d.abandon('the wrong direction');
    put(x, '.git/info/exclude', 'local.db\n');
    put(x, 'local.db', 'of the owner');
    await go(x, 'next', [step('S1')]);
    await assert.rejects(sendWork(x, 'S1', { 'S1.txt': '1' }), /that Git ignores: local\.db/);
    assert.deepEqual([text(x, 'local.db'), blocked(x).cause], ['of the owner', 'branch_failed']);
    renameSync(file(x, 'local.db'), join(x.root, 'local.db'));
    await x.d.deliver();
    await sendWork(x, 'S1', { 'S1.txt': '1' });
    assert.equal(text(x, 'local.db'), 'of the branch');
  }));

// ------------------------------------------------------------------ 6. work the owner turned down
const PR = { delivery: { mode: 'pr', remote: 'origin', base: 'main' } };
test('6: the next plan does not start from a plan the owner abandoned, but from what is under it', () =>
  within(async x => {
    await go(x, 'good', [step('A0')]);
    await doTask(x, 'A0');
    const under = x.d.deliveryRecord().branch;
    await go(x, 'bad', [step('A1'), step('A2')]);
    await doTask(x, 'A1', { 'wrong.txt': 'no' });
    const bad = x.d.deliveryRecord().branch;
    x.d.abandon('the wrong direction');
    x.d.setPlan(good('next', { tasks: [step('S1')] }));
    assert.match(
      x.d.deliveryPreflight()!.warnings.join('\n'),
      new RegExp(`does not start from ${bad}: its plan was abandoned`)
    );
    await go(x, 'next', [step('S1')]);
    await sendWork(x, 'S1', { 'S1.txt': '1' });
    assert.equal(x.d.deliveryRecord().base, under);
    assert.deepEqual([existsSync(file(x, 'A0.txt')), existsSync(file(x, 'wrong.txt'))], [true, false]);
  }));

test('6: nor from a pull request the owner closed without merging, which is read before the start', () =>
  within(
    async x => {
      await go(x, 'rejected', [step('A1')], {}, PR);
      await doTask(x, 'A1', { 'wrong.txt': 'no' });
      closePr(x.root, prs(x.root).at(-1)!.number);
      await go(x, 'next', [step('S1')], {}, PR);
      await sendWork(x, 'S1', { 'S1.txt': '1' });
      assert.equal(existsSync(file(x, 'wrong.txt')), false);
      await collect(x);
      await sendReview(x, 'S1', true);
      await collect(x);
      assert.equal(prs(x.root).at(-1)!.base, x.d.deliveryRecord().base);
      assert.equal(stages(x)[0], 'mandate');
    },
    { first: good('first', PR) }
  ));

test('6: and when later work stands on what they turned down, only they say where the next one starts', () =>
  within(async x => {
    await go(x, 'one', [step('A1')]);
    await doTask(x, 'A1');
    const first = x.d.deliveryRecord();
    await go(x, 'two', [step('A2')]);
    await doTask(x, 'A2');
    // As a request of the first plan, closed after the second began, is on record.
    x.d.put('delivery', first.root, { ...first, pr: { url: 'https://github.com/a/b/pull/1', state: 'CLOSED' } });
    const h = x.d.setPlan(good('three', { tasks: [step('S1')], delivery: { mode: 'branch', base: 'main' } }));
    assert.throws(() => x.d.approve(h, chat), /stands on .*closed without merging.*--from-base --owner-said/s);
    x.d.approve(h, chat, { fromBase: true });
    await sendWork(x, 'S1', { 'S1.txt': '1' });
    assert.deepEqual([x.d.deliveryRecord().base, x.d.deliveryRecord().on], ['main', undefined]);
    assert.equal(existsSync(file(x, 'A1.txt')), false);
  }));

// ------------------------------------------------------------------ 7, 9, 10, 11
test('7: `accept` on a held task sends to the list, and changes nothing', () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security');
    assert.throws(() => x.d.accept('T1', 'its checks pass'), /list --decide L1 --keep --owner-said/);
    assert.deepEqual([x.d.task('T1').held, x.d.get('review-list', 'L1').decided], [true, undefined]);
  }));

test('9: after the computer slept the manager is reminded first, and the owner is told only when that was in vain', () =>
  within(async x => {
    notifyOn(x);
    await go(x, 'one', [step('S1')]);
    await doTask(x, 'S1');
    await relay(x);
    const h = heard(x).length;
    x.clock.t += 9 * 3600000;
    const nth = () => notices(x, 'manager_idle').map((e: any) => [e.nth, e.last]);
    for (let i = 0; i < 5; i++) {
      await relay(x);
      x.clock.t += 60000;
    }
    assert.deepEqual([nth(), heard(x).length - h], [[[1, false]], 0]);
    for (let i = 0; i < 100; i++) {
      await relay(x);
      x.clock.t += 60000;
    }
    assert.deepEqual(
      [nth(), heard(x).length - h],
      [
        [
          [1, false],
          [2, false],
          [3, true]
        ],
        1
      ]
    );
  }));

test('10: stopped halfway through a clean merge back, the merge is known for what it is', () =>
  within(async x => {
    const lines = () => text(x, 'both.txt');
    put(x, 'both.txt', Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n'));
    commitAll(x, 'both');
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security', n => ({ 'both.txt': lines().replace(/line (2|two \d)\n/, `line two ${n}\n`) }));
    await doTask(x, 'S1', { 'S1.txt': '1', 'both.txt': lines().replace('line 35', 'line thirty-five') });
    x.d.decideEntry('L1', 'keep', 'خذها');
    const source = x.d.source.bind(x.d);
    let boom = true;
    x.d.source = (...a: any[]) => {
      if (boom && x.d.deliveryRecord()?.aside?.T1?.state === 'returning') {
        boom = false;
        (x.d as any).deliveryBlock = () => {};
        throw new Error('killed');
      }
      return source(...a);
    };
    await collect(x).catch(() => {});
    assert.match(status(x), /both\.txt/);
    x.again();
    await collect(x);
    assert.deepEqual([blocked(x), x.d.task('T1').state, status(x)], [null, 'accepted', '']);
    assert.match(lines(), /line two 3\n[\s\S]*line thirty-five/);
  }));

test('11: work kept a second time does not take the ref of the first', () =>
  within(async x => {
    const once = [nodeCheck('AC1', '-e', "process.exit(require('fs').existsSync('S1.txt')?1:0)")];
    await held(x, () => {}, [step('T1', { checks: once }), step('S1')]);
    const a = aside(x);
    await doTask(x, 'S1');
    await keep(x);
    const b = aside(x);
    assert.equal(b.state, 'kept');
    assert.notEqual(a.commit, b.commit);
    assert.deepEqual([G.resolve(x.project, a.ref), G.resolve(x.project, b.ref)], [a.commit, b.commit]);
  }));

// ------------------------------------------------------------------ guards that no test held
test('guards: one finding of security among harmless ones holds; a source that is not the one reviewed is not accepted', async () => {
  const last = async (x: World, risks: string[]) => {
    await go(x, 'one', [step('T1'), step('S1')]);
    for (let n = 1; n < 4; n++) {
      await sendWork(x, 'T1', { 'T1.txt': `${n}` });
      await collect(x);
      const a = await x.d.dispatchReview('T1', 'review', x.adapter),
        c = promptContract(x.d.get('attempt', a.id).prompt);
      x.adapter.finish(x.d.get('attempt', a.id), {
        taskId: 'T1',
        attemptId: a.id,
        status: 'fail',
        sourceHash: c.sourceHash,
        criteria: Object.fromEntries(c.criteria.map((k: string) => [k, false])),
        findings: risks.map(risk => ({ severity: 'blocking', risk, criterion: null, claim: risk, evidence: 'a:1' }))
      });
      if (n < 3) await collect(x);
    }
  };
  await within(async x => {
    await last(x, ['other', 'security']);
    await collect(x);
    assert.deepEqual([x.d.task('T1').held, x.d.get('review-list', 'L1').risk], [true, 'security']);
  });
  await within(async x => {
    await last(x, ['other']);
    // The project moves between the review and the look at it.
    const spent = (x.d as any).repairsSpent.bind(x.d);
    (x.d as any).repairsSpent = (...a: any[]) => {
      put(x, 'T1.txt', 'not what was reviewed');
      return spent(...a);
    };
    await collect(x);
    assert.deepEqual([x.d.task('T1').state, x.d.task('T1').held], ['awaiting_owner', true]);
    assert.equal(text(x, 'T1.txt'), 'not what was reviewed');
  });
});

test('guards: a message whose needs are over before it was sent is not sent', () =>
  within(async x => {
    notifyOn(x);
    await go(x, 'one', [step('T1')]);
    await doTask(x, 'T1');
    x.d.ask({ text: 'colour?', recommend: 'blue' });
    await collect(x);
    x.clock.t += x.d.idleMs + 1;
    await collect(x);
    assert.equal(letters(x).length, 1);
    x.d.answerQuestion('Q1', 'أزرق');
    const h = heard(x).length;
    await relay(x);
    assert.equal(heard(x).length, h);
    assert.ok(!['delivered', 'pending'].includes(letters(x)[0].notification), letters(x)[0].notification);
  }));

test('guards: a plan whose every task the owner took out opens no request, and is not what the next one stands on', () =>
  within(
    async x => {
      await go(x, 'good', [step('A0')], {}, PR);
      await doTask(x, 'A0');
      const under = x.d.deliveryRecord().branch,
        n = prs(x.root).length;
      await go(x, 'empty', [step('T1')], {}, PR);
      await useUp(x, 'T1', 'security');
      x.d.decideEntry('L1', 'fix', 'من جديد');
      await collect(x);
      assert.deepEqual([prs(x.root).length, blocked(x)], [n, null]);
      await go(x, 'next', [step('S1', { answers: ['L1'] })], {}, PR);
      await sendWork(x, 'S1', { 'S1.txt': '1' });
      assert.equal(x.d.deliveryRecord().on.branch, under);
    },
    { first: good('first', PR) }
  ));

test('guards: a fix the owner asked for after the plan was written does not send that plan back', () =>
  within(async x => {
    await go(x, 'one', [step('T1')]);
    await useUp(x, 'T1', 'other');
    const e = x.d.get('review-list', 'L1');
    assert.equal(x.d.task('T1').state, 'accepted');
    await collect(x);
    const p = x.d.setPlan(good('two', { tasks: [step('S1')] }));
    x.clock.t += 1000;
    x.d.decideEntry(e.id, 'fix', 'أصلحها');
    await x.d.decide(x.adapter);
    assert.equal(x.d.standing(p)?.criteria?.as_agreed?.verdict === 'fail', false, JSON.stringify(x.d.standing(p)));
    assert.ok(x.d.decidingRun(), 'the decider is asked');
  }));
