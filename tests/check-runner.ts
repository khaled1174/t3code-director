// Owned child process used to exercise an actual director crash during a check.
import { Director } from '../src/director.ts';
const d = new Director(process.argv[2]);
try {
  await d.runChecks('T1');
} finally {
  d.close();
}
