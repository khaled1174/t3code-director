import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Director } from '../src/director.ts';

// The intended gap: state and destination checks must survive a new Director process.
test('one project accepts replacement sessions and persists the authoritative roster', () => {
  const root = mkdtempSync(join(tmpdir(), 'director-'));
  try {
    let d = new Director(join(root, 'state.sqlite'));
    d.bind({
      environmentId: 'env',
      projectId: 'project-1',
      root,
      manager: { threadId: 'manager', projectId: 'management', workspace: root },
      sessions: [
        { threadId: 'old', projectId: 'project-1', workspace: root, role: 'executor' },
        { threadId: 'review', projectId: 'project-1', workspace: root, role: 'reviewer' }
      ]
    });
    assert.throws(
      () => d.registerSession({ threadId: 'foreign', projectId: 'project-2', workspace: root, role: 'executor' }),
      /project/
    );
    d.retireSession('old');
    d.registerSession({ threadId: 'new', projectId: 'project-1', workspace: root, role: 'executor' });
    d.close();
    d = new Director(join(root, 'state.sqlite'));
    assert.equal(d.status().sessions.find(s => s.threadId === 'old')?.active, false);
    assert.equal(d.status().sessions.find(s => s.threadId === 'new')?.active, true);
    d.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
