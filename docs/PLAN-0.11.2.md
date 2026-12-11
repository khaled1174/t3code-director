# Plan for v0.11.2 — the package can be published as it is

**The owner's request (7 December 2026):** «نعم وكل اوبس» [yes, and assign Opus], in answer to the lead's offer to prepare the package for publication after the translation (v0.11.1).

**Written by the lead. Built by Opus. Verified a second time by the lead, who also packages and rehearses the install.**

## The result

Anyone can be handed this folder. No file in it names the owner's machine, account, folders or notification topic; it has a licence; its install script names no machine; and a test fails the day any of that comes back.

## What v0.11.1 still carries (measured by the lead on the 0.11.1 package)

30 files, 68 lines, with the owner's home folder, his user name, or his shared volume:

- documents: `README.md` (2 lines), `docs/DESIGN.md`, `docs/DESIGN-original.md`, `docs/EXECUTION_LOG.md` (2), `docs/IMPLEMENTATION_PLAN-original.md` (2), `docs/PLAN-setup.md`, `docs/REPORT.md`, `docs/notify-channels.md` (2), `prompts/start.txt`;
- the Arabic originals of the same, under `docs/ar/` (9 files);
- evidence logs: `docs/evidence/review-fixes/install-0.8.1-mac-npm-test.log` (15), `docs/evidence/tests-hardening-red.log` (8);
- recorded T3 output: seven files in `tests/fixtures/t3-0.1.13/`, and `tests/fixtures/news-radar/record-at-t5-stop.json`;
- `examples/live-driver.ts`;
- `docs/install/install-0.11.1.sh` (5), which is written for the owner's Mac.

There is no `LICENSE`. No test file (`tests/*.ts`) names these paths. The notification topic was already removed in v0.11.1. Every email address in the package is an invented one (`example.invalid`, `example.org`, a `noreply` with `owner`).

## Tasks

### P1 — neutral paths, by substitution

Replace, longest first, everywhere they occur (the lead gives the exact strings in the work order; they are not written in this file on purpose):

| What | Becomes |
|---|---|
| the owner's deliveries folder (a long path under his home folder, ending in `project-director-live-0.2.2-2026-12-02`) | `/Users/owner/project-director-deliveries` |
| the owner's home folder | `/Users/owner` |
| the owner's user name, wherever it is left after that | `owner` |
| the owner's shared volume | `/Volumes/work` |

- The substitution is mechanical and the same in every file, so that a path in a fixture still equals the same path in a document.
- The tests must pass afterwards. If a test depends on the length or the hash of a fixture, change the test, and list the change with the old and the new.
- Where a document tells the reader what to type (the guide's Requirements and Getting started, the manager folder's guide, `docs/notify-channels.md`), the path must read as an example the reader replaces, and the sentence around it must say so once. Historical sections are only substituted.
- `prompts/start.txt` is pasted as it is into a T3 session. Its published form names two places the reader fills in (where the package is, and where manager folders are kept) and says so in its first line. The owner's own copy, with his paths written in full, is delivered outside the package by the lead.
- Other volume names that are not the owner's and identify nothing (`/Volumes/...`, an external course disk named in the original design) stay.

### P2 — an install script that names no machine

`docs/install/install-0.11.2.sh`:

- `bash install-0.11.2.sh PACKAGE_FOLDER [MANAGER_FOLDER ...]`. No default for either. With no package folder it prints its usage and stops.
- The folder that holds the patches is the folder the script is in; `PD_HERE` still overrides it (the rehearsals use it). `PD_PKG`, `PD_M1` and `PD_M2` go away.
- Any number of manager folders, including none. With none, the steps that read, stop and refresh managers say that there is nothing to do and the rest runs.
- The order and every guard stay as they are: managers read-only first, patch a copy, `npm test` on the copy, managers again, stop idle relays, back up, patch the installed package, compare `src`, `templates`, `bin` and `skills` with the tested copy, take the patch back out if they differ, refresh.
- Tests that read the script (`tests/review-0.7.0.test.ts`, `tests/v0.11.0.test.ts`) are moved to the new form and listed. Add a test that runs the script with no arguments and with a folder that is not a package, and reads the refusal.

### P3 — a licence

`LICENSE`: the MIT licence, `Copyright (c) 2026 khaled1174` (the owner's choice of name is his to change before publishing). `"license": "MIT"` in `package.json`. `"private": true` stays: it only stops an accidental `npm publish`. One line at the end of the guide.

### P4 — a test that keeps it so

`tests/publish-clean.test.ts` reads every text file of the package (not `node_modules`, not `.git`) and fails, naming file and line, on:

- a home folder `/Users/NAME` or `/home/NAME` whose name is not on a short list of neutral names found in the package today (`owner`, `you`, `claude`, and any other the review shows to be neutral);
- a volume `/Volumes/NAME` that is not on the list of neutral ones;
- `ntfy.sh/` followed by anything but a placeholder;
- an email address outside the invented ones;
- a missing `LICENSE`, or a `license` in `package.json` that does not match it.

The test names no real person, machine or topic in its own text. **Red first:** the test is copied into an untouched 0.11.1 and must fail there on the 30 files; the log is kept. **Mutants, on a separate copy:** one per rule (a real-looking home folder in a document, in a fixture, in the install script; a volume; a topic; an address; the licence removed), each caught.

### P5 — the record

- `docs/ar/ABOUT.md`: the originals now differ from what the owner wrote in the paths too; say so.
- `docs/evidence/README.md` (new, short): the logs and the T3 recordings are as recorded except that machine paths were replaced by neutral ones.
- The guide gets a v0.11.2 section; `docs/EXECUTION_LOG.md` gets its entry; the version becomes 0.11.2 in `package.json`, `package-lock.json` (two places), the help text in `src/cli.ts`, and the tests that read it.
- The guide's title says "for T3 Code" and carries the not-affiliated line; the public repository's name (`t3code-director`) is chosen by the owner when he creates it.
- Everything new is written in English. The owner's words are quoted in Arabic between « » with their meaning after them between [ ].

## Not in this version, and reported to the owner instead

- The T3 thread and project identifiers inside the recordings (local to one machine; the tests read them).
- The content of the news-radar plan in `tests/fixtures/news-radar/`.
- The language of what the engine prints for the owner.

## Acceptance

1. A search of the package for the four strings of P1 finds nothing.
2. `npm test` and `npm run typecheck` pass; the count of tests and of skipped tests is stated.
3. `diff -r` of `src` against 0.11.1: the version line only. `templates`, `bin` and `skills`: no difference.
4. The red-first log and the mutant table exist under `docs/evidence/v0.11.2/`.
5. The list of changed tests, old and new, is in `docs/evidence/v0.11.2/test-changes.md`.
6. Not verified by Opus, and left to the lead: the patches, the package, and the install rehearsals with the new script.
