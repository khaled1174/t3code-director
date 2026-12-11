# Changes to earlier tests (v0.13.3)

Every change to a test written before this version, with its reason. No assertion was weakened to let a change pass; each one follows a
change the plan asks for, or the release.

| File | What changed | Why |
|---|---|---|
| `tests/properties.test.ts` (the engine's property) | Its copy of the relay's notify pass (`tellOwner`, which asserted on the record) is replaced by the real pass (`src/tell.ts`) with a notify program per sequence, preceded by a relay step under the engine's lead (as `watch` runs a cycle). Notifying is on from the start in some sequences and switched on late (a new op, `notifyOn`) in others; the shortage beat no longer turns it on. The test's own model of each shortage (the runs held, by plan) is updated after every step; a shortage message received while the model says none stands fails at once; at the end of each sequence every shortage that stood at a hand-over was received at least once and none twice. Two figures are required at 100 sequences or more: a late switch-on, and a shortage handed over | A.7: the receiver is the oracle |
| `tests/properties.test.ts` (the gate property) | Two ops (`notifyOn`, `tell`); notifying on from the start or late; after every `tick` the notify pass (a relay cycle); the test's own account of each delivery stop's occurrence (from the stop on record after each op), and what the notify program received: no "delivery stopped" while none stands, no two identical messages for one occurrence with the same facts, every occurrence that stood at a hand-over told. Three figures are required: a late switch-on, a stop handed over, a message received | A.7 |
| `tests/news-radar.test.ts` (item 28 and item 27) | The report's run line says «لا يوجد accept بملاحظة المراجع لهذه الحالة» (was «لا يوجد accept لهذه الحالة»); `help` says v0.13.3 | B.2 (sentences.md row 3); the release |
| `tests/phase3.test.ts`, `tests/v0.10.0.test.ts` | `help` says v0.13.3 | the release |
| `tests/v0.11.0.test.ts` (release) | 0.13.3 in package.json, `help` and the install script; `install-0.13.2.sh` replaced, not kept | the release |
| `tests/publish-clean.test.ts`, `tests/review-0.7.0.test.ts` | the install script is `install-0.13.3.sh`, TARGET 0.13.3 | the release |
| `tests/v0.11.3.test.ts` (F1), `tests/v0.13.1.test.ts` (F) | The script's step "the relays stopped" is found at the call of `stop_watch` (was the folder's `./director watch --stop`); TARGET 0.13.3; `install-0.13.2.sh` replaced | C.2: the install stops a watch through the package's own cli, by path, and reads whether it is gone |

**The lead's second verification** changed no earlier test. It added nine tests to `tests/v0.13.3.test.ts`, each named "(lead)": four
that hold his changes to `src/` (red without them), four for his mutants that survived (`mutation.md`), and one that no file of
the package is binary; and it changed how the A6 tests open a fixture (base64 text decoded before `tar`: the design note says why).

