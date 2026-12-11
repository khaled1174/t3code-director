# Tests changed for 0.11.2

The diff of every test file against 0.11.1 is kept outside the package (`/home/claude/scratch/logs/v0112/03-existing-tests.diff`), because its 0.11.1 side carries the paths this version removes. No test was deleted, skipped or weakened.

## 1. The version number (three files, one assertion each)

| File | Old | New |
|---|---|---|
| `tests/news-radar.test.ts` | `assert.match(l.director('help').stdout, /v0\.11\.1/)` | `/v0\.11\.2/` |
| `tests/phase3.test.ts` | the same | `/v0\.11\.2/` |
| `tests/v0.10.0.test.ts` | the same | `/v0\.11\.2/` |

Why: the help line prints the new version.

## 2. The release test, `tests/v0.11.0.test.ts`

| Old | New |
|---|---|
| test name `release: 0.11.1 is printed and installed` | `release: 0.11.2 is printed and installed` |
| `package.json` version `'0.11.1'`; help starts `Project Director v0\.11\.1 ` | `'0.11.2'`; `Project Director v0\.11\.2 ` |
| reads `docs/install/install-0.11.1.sh`; `TARGET="0.11.1"`; the patch folder's default ends in `/v0.11.1}"` | reads `docs/install/install-0.11.2.sh`; `TARGET="0.11.2"`; the script's usage line is `bash install-0.11.2.sh PACKAGE_FOLDER [MANAGER_FOLDER ...]` |
| `install-0.10.2.sh` is not kept beside it | neither `install-0.10.2.sh` nor `install-0.11.1.sh` is kept beside it |

Why: the script no longer has a default patch folder (it is the script's own folder), so the assertion on that default was replaced by one on the usage line that the new form requires.

## 3. The install script test, `tests/review-0.7.0.test.ts` (D2)

| Old | New |
|---|---|
| reads `install-0.11.1.sh`; `TARGET="0.11.1"`; default ending `/v0.11.1}"` | reads `install-0.11.2.sh`; `TARGET="0.11.2"`; `HERE="${PD_HERE:-` |
| order of `== 2. Both managers, read only`, `== 4. Both managers again`, `== 6. Refresh both managers` | `== 2. The managers, read only`, `== 4. The managers again`, `== 6. Refresh the managers` |

Why: the script takes any number of manager folders, so its step titles no longer say "both"; `PD_HERE` still overrides the patch folder. The comparison of `skills` after install and the rest of D2 (the pre-install check against a held lease and an unreadable row) are unchanged.

## 4. Recorded fixtures (substituted, not tests)

Seven files in `tests/fixtures/t3-0.1.13/` and `tests/fixtures/news-radar/record-at-t5-stop.json` had machine paths replaced (see `docs/evidence/README.md`). No test reads their length or hash; every test that reads them passes unchanged.

## 5. New: `tests/publish-clean.test.ts` (4 tests)

1. The scanner finds an invented home folder (plain and encoded), volume, topic and address, and passes the neutral ones; a finding is reported as file, line and rule, not the text.
2. No text file outside `node_modules` and `.git` names a home folder, volume, notification topic or address outside the neutral ones.
3. `LICENSE` exists, and `package.json` names the same licence.
4. The install script has no default folders (`PD_PKG`, `PD_M1`, `PD_M2` and machine paths are absent), prints its usage with no arguments (exit 2), refuses a folder with no package and a package that is not Project Director (exit 1, nothing after step 1).

Red first on an untouched 0.11.1: tests 2, 3 and 4 fail, test 1 passes (`01-guard-red-on-0.11.1.log`). Mutants: `mutation.md`.
