// v0.10.1 (C4): one `deliver` in a process of its own, killed for real. Arguments: the record, then "git" or "write" and the point's name
// (as tests/delivery-lab.ts `record` names it, e.g. "git commit #1"): the process sends itself SIGKILL just before that point. Without a
// point it runs to the end and prints, as its last line, every point it reached.
import { Director } from '../src/director.ts';
import { record } from './delivery-lab.ts';

const [file, kind, id] = process.argv.slice(2);
const d = new Director(file);
const r = record(d, kind ? { kind: kind as any, id } : null, () => {
  process.kill(process.pid, 'SIGKILL');
  for (;;) {
    /* the signal is on its way */
  }
});
await d.deliver();
d.close();
console.log(JSON.stringify(r.seen));
