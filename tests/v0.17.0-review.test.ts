// v0.17.0, what the second look of the same reviewer found (docs/DESIGN-0.16.0.md, "The second look"): repairs that let undelivered work pass, or
// stopped ordinary work. So each guard here has its two sides: what it must catch, and the ordinary work it must let through.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import * as G from '../src/delivery.ts';
import { ownerText } from '../src/tell.ts';
import { closePr, prs, scratch, sendReview, sendWork, sh } from './delivery-lab.ts';
import { notifyOn } from './notice-lab.ts';
import { promptContract } from './helpers.ts';
import {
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
  type World
} from './mandate-lab.ts';
import {
  aside,
  blocked,
  byOwner,
  cli,
  commitAll,
  file,
  go,
  held,
  keep,
  mainWith,
  names,
  nodeCheck,
  put,
  relay,
  runs,
  snap,
  stages,
  status,
  text,
  within,
  woken
} from './review-lab.ts';

after(() => rmSync(scratch, { recursive: true, force: true }));
const js = (code: string) => ({ id: 'AC1', argv: [process.execPath, '-e', code] });
const exclude = (x: World) => (existsSync(file(x, '.git/info/exclude')) ? text(x, '.git/info/exclude') : '');
const onBranch = (x: World, p: string) => G.holdsPath(x.project, 'HEAD', p);
const builds = (x: World) => {
  put(x, '.gitignore', 'cache/\ngen/\n*.gen\n');
  put(x, 'gen/index.html', 'built by T1');
  put(x, 'gen/deep/a.js', 'built by T1');
  put(x, 'tests/run [1].gen', 'built by T1');
};
const page = [nodeCheck('page', '-e', "process.exit(require('fs').existsSync('gen/index.html')?0:1)")];

// ------------------------------------------------------------------ N1. what is not on the branch
test('N1: what held work built under its own ignore rule leaves the project whole, and comes back with it', () =>
  within(async x => {
    const was = exclude(x),
      before = await held(x, () => builds(x)),
      { dir, paths } = aside(x).built;
    assert.deepEqual([blocked(x), status(x), exclude(x)], [null, '', was], 'nothing is hidden');
    assert.deepEqual([existsSync(file(x, 'gen')), paths.sort()], [false, ['gen', 'tests/run [1].gen']]);
    assert.ok(dir.startsWith(join(x.project, '.git', 'director-held')), dir);
    assert.deepEqual(readdirSync(join(dir, 'gen')).sort(), ['deep', 'index.html']);
    assert.ok(cli(x, 'list').includes(dir));
    await doTask(x, 'S1');
    await keep(x);
    assert.deepEqual([blocked(x), x.d.task('T1').state, status(x)], [null, 'accepted', '']);
    assert.deepEqual(snap(x.project), { ...before, 'S1.txt': snap(x.project)['S1.txt'] });
    assert.equal(aside(x).built, undefined);
  }));

test('N1: after --fix a later task that writes in the same place is seen, committed and delivered', () =>
  within(
    async x => {
      await held(x, () => builds(x), [step('T1', { files: undefined })]);
      const { dir } = aside(x).built;
      x.d.decideEntry('L1', 'fix', 'من جديد');
      await collect(x);
      assert.ok(cli(x, 'list').includes(dir), 'an open fix still says where it is');
      await go(x, 'small', [step('T9', { answers: ['L1'] })]);
      await doTask(x, 'T9');
      assert.deepEqual([stages(x)[0], runs(x).at(-1).passed], [null, false], 'the check has no page to pass on');
      await go(x, 'two', [step('S1', { files: ['gen/index.html', 'S1.txt'] })]);
      await doTask(x, 'S1', { 'S1.txt': '1', 'gen/index.html': 'the page' });
      assert.deepEqual([onBranch(x, 'gen/index.html'), stages(x)[0]], [true, 'mandate']);
      assert.ok(existsSync(join(dir, 'gen/index.html')), 'never removed');
    },
    { main: mainWith(page) }
  ));

test('N1: it does not go back over what the work done since put there; the task returns to the list', () =>
  within(async x => {
    await held(x, () => builds(x));
    await doTask(x, 'S1', { 'S1.txt': '1', 'gen/index.html': 'by S1' });
    await keep(x);
    assert.match(x.d.get('review-list', 'L1').returned, /what it built cannot go back.*gen/);
    assert.deepEqual([blocked(x), status(x), aside(x).state, text(x, 'gen/index.html')], [null, '', 'kept', 'by S1']);
    assert.ok(existsSync(join(aside(x).built.dir, 'gen/index.html')));
  }));

test('N1: stopped at any point of the move out and of the way back, everything is in one place or the other', async () => {
  const each = async (stop: (x: World, n: number) => () => boolean, n: number) => {
    let died = false;
    await within(async x => {
      const move = G.moveBuilt;
      await held(x, () => {
        builds(x);
        const over = stop(x, n);
        (x as any).over = over;
      }).catch(e => assert.match(String(e), /killed|AssertionError/));
      died = (x as any).over();
      x.again();
      for (let i = 0; i < 3; i++) {
        x.clock.t += x.d.stallMs + 1;
        await collect(x);
      }
      assert.deepEqual(
        [x.d.task('T1').held, aside(x).state, blocked(x), status(x)],
        [true, 'kept', null, ''],
        `out ${n}`
      );
      for (const p of ['gen/index.html', 'gen/deep/a.js', 'tests/run [1].gen'])
        assert.deepEqual([existsSync(file(x, p)), existsSync(join(aside(x).built.dir, p))], [false, true], `${p} ${n}`);
      await doTask(x, 'S1');
      x.d.decideEntry('L1', 'keep', 'خذها');
      const back = stop(x, n);
      await collect(x).catch(e => assert.match(String(e), /killed/));
      back();
      x.again();
      for (let i = 0; i < 3; i++) {
        x.clock.t += x.d.stallMs + 1;
        await collect(x);
        if (x.d.task('T1').reason === 'check_interrupted') x.d.retry('T1');
      }
      assert.deepEqual([x.d.task('T1').state, blocked(x), status(x)], ['accepted', null, ''], `back ${n}`);
      assert.equal(text(x, 'gen/deep/a.js'), 'built by T1');
      assert.ok(move === G.moveBuilt);
    });
    return died;
  };
  // Dies at the nth write of the delivery record after the work began to move.
  const atWrite = (x: World, n: number) => {
    const save = x.d.put.bind(x.d);
    let left = n,
      dead = false;
    x.d.put = (k: string, id: string, v: any) => {
      if (dead) throw new Error('killed');
      // The third: everything is moved, and the record of its end is not made.
      if (n === 3 && k === 'delivery' && v.aside?.T1?.commit && ['kept', 'returned'].includes(v.aside.T1.state)) {
        const now = x.d.deliveryRecord().aside?.T1?.state;
        if (['moving', 'returning'].includes(now)) {
          dead = true;
          throw new Error('killed');
        }
      }
      const r = save(k, id, v);
      if (k === 'delivery' && ['moving', 'returning'].includes(v.aside?.T1?.state) && --left === 0) {
        dead = true;
        throw new Error('killed');
      }
      return r;
    };
    return () => dead;
  };
  for (const n of [1, 2, 3]) assert.equal(await each(atWrite, n), true, `stop ${n}`);
  // In Git and the file system alone: half of it moved, then again.
  await within(async x => {
    const dir = join(x.project, '.git/director-held/a/b');
    put(x, 'one/a', '1');
    put(x, 'two', '2');
    assert.deepEqual(G.moveBuilt(x.project, dir, ['one']), []);
    assert.deepEqual(G.moveBuilt(x.project, dir, ['one', 'two']), []);
    assert.deepEqual(
      [existsSync(file(x, 'one')), existsSync(join(dir, 'one/a')), existsSync(join(dir, 'two'))],
      [false, true, true]
    );
    put(x, 'two', 'another');
    assert.match(G.moveBuilt(x.project, dir, ['two'])[0], /^two \(something is there already\)$/);
    assert.equal(text(x, 'two'), 'another');
  });
});

test('N1: in a linked worktree too, which has its Git directory somewhere else', () =>
  within(async x => {
    const w = join(x.root, 'linked');
    sh(x.project, 'worktree', 'add', '-q', '--detach', w);
    const dir = G.builtDir(w, 'refs/director/held/a/T1-1', 'c'.repeat(40))!;
    assert.ok(dir.startsWith(join(x.project, '.git', 'worktrees')), dir);
    put(x, '../linked/gen/a.js', '1');
    assert.deepEqual(G.moveBuilt(w, dir, ['gen']), []);
    assert.equal(sh(w, 'status', '--porcelain'), '');
    assert.deepEqual(G.moveBuilt(dir, w, ['gen']), []);
    assert.ok(existsSync(join(w, 'gen/a.js')));
  }));

test('N1: a line an earlier build wrote to hide it is taken out, and what it hid is moved', () =>
  within(async x => {
    await held(x, () => builds(x));
    // As that build left it: in the project, and hidden.
    const rec = x.d.deliveryRecord(),
      { built, ...a } = rec.aside.T1,
      mine = '# mine\nmine.txt\n';
    G.moveBuilt(built.dir, x.project, built.paths);
    put(x, '.git/info/exclude', `${mine}/gen/\n/tests/run\\ \\[1\\].gen\n`);
    x.d.put('delivery', rec.root, { ...rec, aside: { T1: { ...a, built: ['/gen/', '/tests/run\\ \\[1\\].gen'] } } });
    await collect(x);
    assert.deepEqual([exclude(x), status(x), existsSync(file(x, 'gen'))], [mine, '', false]);
    assert.ok(existsSync(join(aside(x).built.dir, 'tests/run [1].gen')));
    await doTask(x, 'S1');
    await keep(x);
    assert.equal(x.d.task('T1').state, 'accepted');
  }));

test('N1: a file the plan expects and Git ignores is no verified work: the law says so, and a rule that came later fails the checks', async () => {
  await within(async x => {
    put(x, '.gitignore', 'cache/\ngen/\n');
    commitAll(x, 'rules');
    const s = { stage: { id: 'S1', closes: 'all' } };
    for (const [files, said] of [
      [['gen/index.html'], 'gen/index.html'],
      [['gen/**'], 'gen/'],
      [['gen/'], 'gen/']
    ] as const) {
      const back = await submit(x, good(`p ${files}`, { ...s, tasks: [step('S1', { files })] }));
      assert.equal(x.d.get('control').approved, null);
      assert.ok(
        back.d.criteria.checked.evidence.includes(`${said} (ignored by .gitignore:2 gen/)`),
        back.d.criteria.checked.evidence
      );
    }
    // Ordinary plans: a tracked file under a rule, a folder that is not ignored, and a task that is to write the rules.
    put(x, 'gen/kept.txt', '1');
    sh(x.project, 'add', '-f', 'gen/kept.txt');
    sh(x.project, 'commit', '-q', '-m', 'kept');
    for (const files of [
      ['gen/kept.txt', 'S1.txt', 'src/**', 'new/'],
      ['gen/**'],
      ['**'],
      ['.gitignore', 'gen/index.html'],
      undefined
    ])
      assert.deepEqual(
        (x.d as any).neverDelivered({ spec: { tasks: [step('S1', { files })] }, added: null }),
        [],
        String(files)
      );
  });
  await within(async x => {
    await go(x, 'one', [step('S1', { files: ['gen/index.html', 'S1.txt'] })]);
    await sendWork(x, 'S1', { 'S1.txt': '1', 'gen/index.html': 'the page', '.gitignore': 'cache/\ngen/\n' });
    await collect(x);
    assert.equal(x.d.task('S1').state, 'needs_fix');
    assert.match(
      x.d.task('S1').findings,
      /\[on-the-branch\] exit=1\nThe plan expects this file of S1, and Git ignores it.*\ngen\/index\.html, by \.gitignore:2 gen\//s
    );
    // It is the worker's to put right, with nobody asked.
    await doTask(x, 'S1', { '.gitignore': 'cache/\n' });
    assert.deepEqual([onBranch(x, 'gen/index.html'), stages(x)[0]], [true, 'mandate']);
  });
});

test('N1: the reviewer is told of a reported file that Git ignores; outputs and dependencies are not worth a word', () =>
  within(async x => {
    put(x, '.gitignore', 'cache/\ngen/\nnode_modules/\n*.log\n');
    commitAll(x, 'rules');
    await go(x, 'one', [step('S1', { files: undefined })]);
    const made = ['S1.txt', 'gen/page.html', 'node_modules/a/i.js', 'run.log'];
    await sendWork(x, 'S1', Object.fromEntries(made.map(p => [p, '1'])), { files: [...made, 'gone.txt'] });
    await collect(x);
    const r = await x.d.dispatchReview('S1', 'review', x.adapter),
      c = promptContract(x.d.get('attempt', r.id).prompt);
    assert.deepEqual(c.notCommitted.files, [{ path: 'gen/page.html', rule: '.gitignore:2 gen/' }]);
    assert.match(c.notCommitted.note, /neither the branch nor the pull request will have them/);
    assert.deepEqual(x.d.task('S1').staysHere, ['gen/page.html']);
  }));

test('N1: exit checks: what Git ignores beside the branch is in the evidence, and what a dropped task left there is a doubt', async () => {
  const o = { main: mainWith(page) },
    rule = (x: World) => {
      put(x, '.gitignore', 'cache/\ngen/\n');
      commitAll(x, 'rules');
    };
  // The rule was there before, so what T1 built is ignored on the branch too, and stays.
  await within(async x => {
    rule(x);
    await held(x, () => put(x, 'gen/index.html', 'built by T1'), [step('T1', { files: undefined })]);
    x.d.decideEntry('L1', 'fix', 'من جديد');
    await collect(x);
    await go(x, 'two', [step('T9', { answers: ['L1'] })]);
    await doTask(x, 'T9');
    assert.deepEqual([stages(x)[0], runs(x).at(-1).passed], [null, true]);
    assert.match(runs(x).at(-1).his, /Git ignores gen \(last written while T1 was at work.*may pass on it alone/);
    assert.equal(x.d.waiting()[0].kind, 'close');
  }, o);
  // Ordinary work: built again by the task that replaced it, or by a task that passed; and a local setting of the owner's.
  await within(async x => {
    rule(x);
    put(x, 'cache/x', 'the owner');
    await held(x, () => put(x, 'gen/index.html', 'built by T1'), [step('T1', { files: undefined })]);
    x.d.decideEntry('L1', 'fix', 'من جديد');
    await collect(x);
    await go(x, 'two', [step('T9', { answers: ['L1'], files: undefined })]);
    await sendWork(x, 'T9', { 'T9.txt': '1', 'gen/index.html': 'built by T9' });
    const later = new Date(Date.now() + 2000);
    utimesSync(file(x, 'gen/index.html'), later, later);
    await collect(x);
    await sendReview(x, 'T9', true);
    await collect(x);
    assert.equal(stages(x)[0], 'mandate');
    assert.match(
      x.d.mainPlan()!.stages[0].closed!.evidence!,
      /also in the folder when they ran, ignored by Git and not on the branch: cache, gen/
    );
  }, o);
});

// ------------------------------------------------------------------ N2. a check that leaves a file
test('N2: a failing check that writes its report, or a tracked file, is not taken for somebody else', async () => {
  const src = {
    'a new report': "require('fs').writeFileSync('junit.xml',String(Date.now()));process.exit(1)",
    'a tracked lock file': "require('fs').writeFileSync('package-lock.json',String(Date.now()));process.exit(1)",
    'output folders':
      "const f=require('fs');for(const d of ['dist','coverage']){f.mkdirSync(d,{recursive:true});f.writeFileSync(d+'/a',String(Date.now()))}process.exit(1)"
  };
  for (const [how, code] of Object.entries(src))
    await within(async x => {
      put(x, 'package-lock.json', '{}');
      commitAll(x, 'lock');
      await go(x, 'one', [step('T1', { checks: [js(code)], files: undefined }), step('S1')]);
      for (let n = 1; n < 4; n++) {
        await sendWork(x, 'T1', { 'T1.txt': `${n}` });
        await collect(x);
      }
      assert.deepEqual([x.d.task('T1').held, blocked(x), status(x)], [true, null, ''], how);
      await doTask(x, 'S1');
    });
  // And what somebody changes after those checks is still theirs.
  await within(async x => {
    await go(x, 'one', [step('T1', { checks: [js(src['a new report'])], files: undefined }), step('S1')]);
    const move = (x.d as any).putAside.bind(x.d);
    let once = true;
    (x.d as any).putAside = (...a: any[]) => {
      if (once) put(x, 'mine.txt', 'mine');
      once = false;
      return move(...a);
    };
    for (let n = 1; n < 4; n++) {
      await sendWork(x, 'T1', { 'T1.txt': `${n}` });
      await collect(x);
    }
    assert.equal(blocked(x)?.cause, 'aside_failed');
    assert.match(blocked(x).detail[0], /nothing was moved: mine\.txt/);
  });
});

test('N2: nor is what a reviewer leaves in an output folder; a tracked file there is still watched', async () => {
  const last = async (x: World, then: () => void) => {
    await go(x, 'one', [step('T1', { files: undefined }), step('S1')]);
    for (let n = 1; n < 4; n++) {
      await sendWork(x, 'T1', { 'T1.txt': `${n}`, 'dist/a.js': `${n}` });
      await collect(x);
      await reviewFails(x, 'T1', 'security');
      if (n === 3) then();
      await collect(x);
    }
  };
  await within(async x => {
    await last(x, () => {
      put(x, 'coverage/x', '1');
      put(x, 'dist/a.js', 'built again by the reviewer');
    });
    assert.deepEqual([blocked(x), status(x), aside(x).state], [null, '', 'kept']);
    assert.ok(names(x, aside(x).commit).includes('dist/a.js'), 'kept, not lost');
    await doTask(x, 'S1');
  });
  await within(async x => {
    put(x, 'dist/vendor.js', 'tracked');
    commitAll(x, 'vendor');
    await last(x, () => put(x, 'dist/vendor.js', 'patched by the owner'));
    assert.match(blocked(x).detail[0], /nothing was moved: dist\/vendor\.js/);
  });
});

// ------------------------------------------------------------------ N3. work that is done is not lost
test('N3: a plan abandoned to plan the rest again leaves its work under the next one', () =>
  within(async x => {
    await go(x, 'big', [step('T1'), step('T2', { dependsOn: ['T1'] })]);
    await doTask(x, 'T1', { 'lib.js': 'verified' });
    const big = x.d.deliveryRecord().branch;
    x.d.abandon('the rest in smaller steps');
    await go(x, 'rest', [step('S1')]);
    assert.doesNotMatch(x.d.all('attempt').findLast((a: any) => a.kind === 'decide').prompt, /passedOver/);
    await sendWork(x, 'S1', { 'S1.txt': '1' });
    assert.deepEqual([x.d.deliveryRecord().base, text(x, 'lib.js')], [big, 'verified']);
    await collect(x);
    await sendReview(x, 'S1', true);
    await collect(x);
    assert.equal(letters(x).at(-1).passed, undefined);
  }));

test('N3: only the words of the owner leave it out, and then the decider and their message say so', () =>
  within(async x => {
    await go(x, 'big', [step('T1'), step('T2')]);
    await doTask(x, 'T1', { 'lib.js': 'verified' });
    const big = x.d.deliveryRecord().branch;
    assert.throws(() => x.d.abandon('no', undefined, { dropWork: true }), /owner's to say.*Nothing was changed/);
    assert.match(cli(x, 'abandon', '--reason', 'no', '--drop-work'), /owner's to say/);
    assert.equal(x.d.task('T2').state, 'ready');
    assert.match(cli(x, 'abandon', '--reason', 'no', '--drop-work', '--owner-said', 'لا أريده'), /stays on its branch/);
    await go(x, 'other', [step('S1')]);
    const c = promptContract(x.d.all('attempt').findLast((a: any) => a.kind === 'decide').prompt);
    assert.equal(c.passedOver.list[0].branch, big);
    assert.match(c.passedOver.list[0].why, /the owner abandoned its plan and did not want its work/);
    await doTask(x, 'S1');
    assert.equal(existsSync(file(x, 'lib.js')), false);
    const [l] = letters(x);
    assert.deepEqual(l.passed, [big]);
    assert.ok(ownerText(x.d, l).includes(big));
    // Once.
    await go(x, 'next', [step('S2')]);
    await doTask(x, 'S2');
    assert.equal(letters(x).at(-1).passed, undefined);
  }));

// ------------------------------------------------------------------ and the smaller ones
const PR = { delivery: { mode: 'pr', remote: 'origin', base: 'main' } };
test('a request closed lower in the stack is read again too, before the next plan stands on it', () =>
  within(
    async x => {
      for (const [n, f] of [
        ['a', 'a.js'],
        ['b', 'b.js']
      ]) {
        await go(x, n, [step('T1')], {}, PR);
        await doTask(x, 'T1', { [f]: 'v' });
        await collect(x);
      }
      closePr(x.root, prs(x.root).at(-2)!.number);
      const r = await submit(x, good('c', { stage: { id: 'S1', closes: 'x' }, tasks: [step('T3')], ...PR }));
      assert.equal(x.d.get('control').approved, null);
      assert.match(JSON.stringify(r.d.criteria), /closed without merging.*--from-base/);
      x.d.approve(r.h, chat, { fromBase: true });
      await sendWork(x, 'T3', { 'c.js': '1' });
      assert.deepEqual([existsSync(file(x, 'a.js')), existsSync(file(x, 'b.js'))], [false, false]);
    },
    { first: good('first', PR) }
  ));

test('the way out for a tracked file in the way works as it is written', () =>
  within(async x => {
    const save = x.d.put.bind(x.d);
    let armed = true;
    x.d.put = (k: string, id: string, v: any) => {
      const r = save(k, id, v);
      if (armed && k === 'delivery' && v.aside?.T1?.state === 'moving') {
        armed = false;
        put(x, 'README.md', 'an edit of the owner');
      }
      return r;
    };
    await held(x, () => {});
    assert.equal(text(x, 'README.md'), 'an edit of the owner');
    if (blocked(x)) {
      assert.match(blocked(x).detail.join('\n'), /copied out, and then `git checkout -- FILE`/);
      sh(x.project, 'checkout', '--', 'README.md');
      await x.d.deliver();
    }
    assert.deepEqual([blocked(x), status(x), aside(x).state], [null, '', 'kept']);
  }));

test('verified work is not committed with one of its files put back: the rest would go in its name', () =>
  within(async x => {
    put(x, 'a.txt', 'before');
    commitAll(x, 'a');
    await go(x, 'one', [step('T1', { files: undefined })]);
    await sendWork(x, 'T1', { 'a.txt': 'the change', 'b.txt': '1' });
    await collect(x);
    await sendReview(x, 'T1', true);
    const commit = (x.d as any).commitTask.bind(x.d);
    let armed = true;
    (x.d as any).commitTask = (...a: any[]) => {
      if (armed) put(x, 'a.txt', 'before');
      armed = false;
      return commit(...a);
    };
    await collect(x);
    assert.equal(blocked(x)?.cause, 'unattributed');
    put(x, 'a.txt', 'the change');
    put(x, '.DS_Store', 'finder');
    await x.d.deliver();
    assert.deepEqual([blocked(x), names(x, 'HEAD').filter(p => p !== '.DS_Store')], [null, ['a.txt', 'b.txt']]);
  }));

test('an allowance that comes back wakes the manager, though its three reminders went on something else', () =>
  within(async x => {
    notifyOn(x);
    await go(x, 'one', [step('T2'), step('S1')]);
    const a = await sendWork(x, 'T2', {});
    x.adapter.finish(x.d.get('attempt', a.id), {
      taskId: 'T2',
      attemptId: a.id,
      status: 'blocked_external',
      reason: 'quota',
      retryAt: new Date(x.clock.t + 5 * 3600000).toISOString()
    });
    await collect(x);
    const hours = async (n: number) => {
      for (let i = 0; i < n * 6; i++) {
        x.clock.t += 600000;
        await relay(x);
      }
    };
    await hours(4);
    assert.equal(notices(x, 'manager_idle').length, 3, 'S1 is ready, and nobody sends it');
    const n = woken(x);
    await hours(4);
    assert.equal(woken(x) - n, 3);
    assert.equal(notices(x, 'manager_idle').at(-1).taskId, 'T2');
    await hours(6);
    assert.equal(woken(x) - n, 3, 'and not again and again');
  }));
