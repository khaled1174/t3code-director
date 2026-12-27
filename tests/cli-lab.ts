// The scripted `t3` and a manager folder beside a small project: shared by the tests that drive the real command line.
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  chmodSync,
  renameSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const bin = join(dirname(fileURLToPath(import.meta.url)), '../bin/director');
export const FAKE_T3 = `#!/usr/bin/env node
const fs=require('fs'),W=process.env.FAKE_T3_WORLD,w=JSON.parse(fs.readFileSync(W,'utf8')),a=process.argv.slice(2);
const fail=m=>{console.error(m);process.exit(1)},opt=n=>a[a.indexOf(n)+1];
// Written whole or not at all: a test that read the file while the scripted t3 (run by the relay) was rewriting it saw half a file.
const save=w=>{const t=W+'.'+process.pid+'.tmp';fs.writeFileSync(t,JSON.stringify(w));fs.renameSync(t,W)};
if(a[0]!=='thread')fail('unknown command');
if(a[1]==='list'){const p=opt('--project'),l=Object.values(w.threads).filter(t=>t._path===p).map(t=>({threadId:t.threadId,projectId:t.projectId,status:t.status,title:t.title,archived:t.archived,parentThreadId:t.parentThreadId??null,relationshipToParent:t.relationshipToParent??null}));if(!l.length)fail('No T3 Code project matches '+p);console.log(JSON.stringify(l));}
else if(a[1]==='show'){const t=w.threads[a[2]];if(!t)fail('thread not found');const n=Number(opt('--messages')??20);console.log(JSON.stringify({thread:t,messages:n?(w.messages[a[2]]??[]).slice(-n):[],error:null}));}
else if(a[1]==='send'){const t=w.threads[a[2]];if(!t)fail('thread not found');const prompt=fs.readFileSync(0,'utf8');if(process.env.FAKE_T3_REFUSE_SEND)fail('connection reset');t.runCount=(t.runCount??0)+1;const runId='run:thread:'+t.threadId+':ordinal:'+t.runCount;
 (w.messages[a[2]]??=[]).push({role:'user',runId,text:prompt});
 if(process.env.FAKE_T3_DELEGATING){t.latestRunId=t.activeRunId=runId;t.status='running';t.blockedOnThreadWait=true;
  w.threads['mcp:kid']={...t,threadId:'mcp:kid',title:'tests writer',parentThreadId:t.threadId,relationshipToParent:'subagent',link:'t3-thread://v2/env-1/mcp:kid',status:'running',activeRunId:'run:thread:mcp:kid:ordinal:1',latestRunId:'run:thread:mcp:kid:ordinal:1',pendingRequestCount:1,blockedOnThreadWait:false,runCount:1};
  save(w);console.log(JSON.stringify({threadId:t.threadId,runId}));process.exit(0);}
 if(process.env.FAKE_T3_QUESTION){t.latestRunId=t.activeRunId=runId;t.status='running';t.pendingRequestCount=1;save(w);console.log(JSON.stringify({threadId:t.threadId,runId}));process.exit(0);}
 if(process.env.FAKE_T3_STATUS){t.latestRunId=runId;t.activeRunId=process.env.FAKE_T3_ACTIVE?runId:null;t.status=process.env.FAKE_T3_STATUS;save(w);console.log(JSON.stringify({threadId:t.threadId,runId}));process.exit(0);}
 if(process.env.FAKE_T3_COMMIT&&prompt.startsWith('[DIRECTOR:'))require('child_process').execFileSync('git',['-C',t._path,'-c','user.name=executor','-c','user.email=e@example.invalid','-c','commit.gpgsign=false','commit','--allow-empty','-q','-m',process.env.FAKE_T3_COMMIT]);
 if(prompt.startsWith('[DIRECTOR:')){const L=prompt.split('\\n'),c=JSON.parse(L[L.indexOf('<task>')+1]);
  const r=c.kind==='execute'?{taskId:c.taskId,attemptId:c.attemptId,status:'reported_done',summary:'did '+c.taskId+' as directed',...(c.team?{subagents:Object.keys(w.threads).filter(k=>w.threads[k].parentThreadId===t.threadId)}:{}),...(process.env.FAKE_T3_LEARNED?{learned:JSON.parse(process.env.FAKE_T3_LEARNED)}:{})}
   :c.kind==='decide'?{taskId:c.taskId,attemptId:c.attemptId,status:'decided',planHash:c.planHash,criteria:Object.fromEntries(['in_stage','reversible','as_agreed'].map(k=>[k,{verdict:process.env.FAKE_T3_DECIDE_FAIL===k?'fail':'pass',evidence:'read the plan: '+k}]))}
   :process.env.FAKE_T3_REVIEW_FAIL?{taskId:c.taskId,attemptId:c.attemptId,status:'fail',sourceHash:c.sourceHash,criteria:Object.fromEntries(c.criteria.map(k=>[k,false])),findings:[{severity:'blocking',...(process.env.FAKE_T3_REVIEW_RISK?{risk:process.env.FAKE_T3_REVIEW_RISK}:{}),criterion:c.criteria[0],claim:process.env.FAKE_T3_REVIEW_FAIL,evidence:'src/server.js:107'}]}
   :{taskId:c.taskId,attemptId:c.attemptId,status:'pass',sourceHash:c.sourceHash,criteria:Object.fromEntries(c.criteria.map(k=>[k,true])),findings:[]};
  w.messages[a[2]].push({role:'assistant',runId,text:'Finished.\\n'+JSON.stringify(r)});}
 t.latestRunId=runId;t.activeRunId=null;t.status='completed';save(w);if(process.env.FAKE_T3_LOSE_RECEIPT)fail('socket closed before the reply');console.log(JSON.stringify({threadId:t.threadId,runId}));}
else fail('unknown thread command');
`;
export function lab() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'director-mgr-'))),
    project = join(root, 'my-app'),
    mgr = join(root, 'manager-my-app');
  mkdirSync(project);
  writeFileSync(join(project, 'app.txt'), 'the product');
  const t3 = join(root, 't3'),
    world = join(root, 'world.json');
  writeFileSync(t3, FAKE_T3);
  chmodSync(t3, 0o755);
  const thread = (id: string, projectId: string, path: string, model: string, link: string) => ({
    threadId: id,
    projectId,
    title: id,
    link,
    status: 'completed',
    latestRunId: null,
    activeRunId: null,
    model,
    worktreePath: null,
    archived: false,
    pendingRequestCount: 0,
    blockedOnThreadWait: false,
    pendingBackgroundTasks: [],
    _path: path
  });
  writeFileSync(
    world,
    JSON.stringify({
      messages: {},
      threads: {
        M: thread('M', 'p-manager', mgr, 'claude-opus-5-5', 't3-thread://v2/env-1/M'),
        M2: thread('M2', 'p-manager', mgr, 'claude-opus-5-5', 't3-thread://v2/env-1/M2'),
        W: thread('W', 'p-app', project, 'claude-opus-5-5', '[Coordinator](t3-thread://v2/env-1/W)'),
        R: thread('R', 'p-app', project, 'gpt-6.2-sol', 'https://app.example/threads/env-1/R'),
        R2: thread('R2', 'p-app', project, 'claude-opus-5-5', 't3code://threads/env-1/R2'),
        // Ids and hosted links as T3 0.1.13 was seen to produce them: the id has a colon, the link percent-encodes it.
        'mcp:W9': thread('mcp:W9', 'p-app', project, 'claude-opus-5-5', 'https://app.example/threads/env-1/mcp%3AW9'),
        'mcp:E2': thread('mcp:E2', 'p-app', project, 'claude-opus-5-5', 'https://app.example/threads/env-2/mcp%3AE2'),
        X: thread('X', 'p-other', join(root, 'other'), 'gpt-6.2-sol', 't3-thread://v2/env-1/X')
      }
    })
  );
  // The self-starting relay is off for the scripted tests and switched on by the tests that are about it.
  const env: Record<string, any> = {
    ...process.env,
    T3_BIN: t3,
    FAKE_T3_WORLD: world,
    DIRECTOR_NO_RELAY: '1',
    DIRECTOR_LAUNCHCTL: 'off'
  };
  const run = (cmd: string, ...args: string[]) => spawnSync(cmd, args, { encoding: 'utf8', env });
  const write = (change: (w: any) => void) => {
    const w = JSON.parse(readFileSync(world, 'utf8'));
    change(w);
    writeFileSync(world + '.test.tmp', JSON.stringify(w));
    renameSync(world + '.test.tmp', world);
  };
  const live = (...args: string[]) =>
    spawnSync(join(mgr, 'director'), args, {
      encoding: 'utf8',
      env: { ...env, DIRECTOR_NO_RELAY: '', DIRECTOR_RELAY_INTERVAL: '1' }
    });
  return {
    root,
    project,
    mgr,
    world,
    run,
    write,
    live,
    faulty: (fault: Record<string, string>, ...args: string[]) =>
      spawnSync(join(mgr, 'director'), args, { encoding: 'utf8', env: { ...env, ...fault } }),
    director: (...args: string[]) => run(join(mgr, 'director'), ...args),
    read: () => JSON.parse(readFileSync(world, 'utf8')),
    cleanup: () => rmSync(root, { recursive: true, force: true })
  };
}
