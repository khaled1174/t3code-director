# Project Director

Build a guarded director for exactly one target T3 project and a changing roster of its sessions. The owner approved implementation on 2026-12-01. Keep independent verification, durable delivery/recovery, project routing checks, pause, quotas and reports. Guarded does not mean OS-level isolation from agents running as the same user.

- Read docs/DESIGN.md and docs/IMPLEMENTATION_PLAN.md. Track progress in docs/EXECUTION_LOG.md.
- No writes to Doug, the course repository, user projects or global T3 settings. No deployment, Git mutation, spending or SSSF.
- Use an existing or newly owner-authorized session only after live project/environment/workspace validation. Never route by a project name alone. Do not infer a canceled run has stopped its descendants.
- Use `npm test` for the complete local suite; it includes a short randomized property run. `npm run test:property` searches 300 fault sequences and prints a seed on failure. A property failure is a real engine bug: fix the engine, never the generator.
- Every state the engine can reach must have a documented owner exit in `EXIT` (src/tell.ts) and in the property test's owner policy. Adding a blocking reason without both is a defect.
- The manager leads: no code path may start a run from `collect` or from manager-lead `watch`. The property test asserts it. `--lead engine` is the only automatic sequencer.
- The reviewer and repair protocols are prompt text in src/director.ts and long form in skills/director-review. Change them together, and keep the marker on the first line of every dispatch and the contract JSON alone on the line after `<task>` (renderPrompt, since 0.11.0).
- Test actual SQLite and protocol/process boundaries. Live T3 tests require explicit disposable bindings and are never part of the default tests.
- Keep the package small. Production source is TypeScript running on Node 22 with type stripping. No required third-party runtime dependencies. No secrets in the repository, prompts or reports.
- A worker report is unverified. Only independently captured check evidence on the resulting source and a separate verifier session can complete a task.
- Run glen commands on their own, not piped or chained.
- Run `npm run format` before a change is handed over (Prettier, pinned in package.json; `npm run format:check` names a file that is not formatted). No test may need Prettier.
