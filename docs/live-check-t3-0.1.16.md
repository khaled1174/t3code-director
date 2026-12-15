# Live check: T3 Code 0.1.16 as Project Director 0.13.6 reads it

For the owner, on the Mac where T3 Code was updated. Two commands, both **read only**: none sends a message, starts, stops or changes a
thread. Run them in Terminal. Replace `<coordinator id>` with the thread id of the session `./director dispatch` refused (the executor
the manager registered; `./director report` names it).

If your `t3` is not on the PATH, use the one the engine uses: `~/.t3/bin/t3` (or the path in `T3_BIN` if you set one).

## 1. The version

```sh
t3 --version
```

**Should show** one line: `t3 v0.1.16` (a nightly shows `t3 v0.1.16-nightly.20261212.6106`; the colours of a terminal do not matter).

## 2. The coordinator, reduced to its key names (idle, before anything is sent)

```sh
t3 thread show <coordinator id> --messages 0 --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const x=JSON.parse(s),t=x.thread;console.log(JSON.stringify({keys:Object.keys(t),status:t.status,activeRunId:t.activeRunId,runCount:t.runCount,pendingRequestCount:t.pendingRequestCount,pendingBackgroundTasks:t.pendingBackgroundTasks??"(absent)",blockedOnThreadWait:t.blockedOnThreadWait??"(absent)",top:Object.keys(x)},null,1))})'
```

It prints only key names and six state values: no message text, no paths.

**Should show**, for an idle coordinator: `status` `idle` (never run) or `completed`; `activeRunId` `null`; `pendingRequestCount` `0`;
`pendingBackgroundTasks` and `blockedOnThreadWait` both `(absent)`; `top` is `["thread","messages","error"]`; and `keys` include
`threadId`, `projectId`, `link`, `status`, `latestRunId`, `activeRunId`, `model`, `worktreePath`, `runCount`, `itemCount`,
`pendingRequestCount`, `archived`, and do **not** include `pendingBackgroundTasks` or `blockedOnThreadWait`.

## What to send back if it does not match

Copy and send the output of 1 and 2 as they are (they hold no message text and no paths), and say which line differs:

- step 1 prints anything other than `t3 v0.1.16…` (for example `t3 v0.1.15`, or an error): the engine will refuse every dispatch with
  the sentence that the T3 version is not one it was verified with, or could not be read; that is correct, and the version line is what
  the lead needs;
- step 2 shows `pendingBackgroundTasks` or `blockedOnThreadWait` present on an idle coordinator, `top` other than the three names, or a
  key from the list missing;
- the coordinator is not idle (`status` other than `idle` or `completed`, or `activeRunId` set): wait for it, then run 2 again.

Do not wrap `t3`, do not send the task another way, and do not edit the record: an unverified T3 is a stop until Project Director is
updated or a verified T3 is in use.
