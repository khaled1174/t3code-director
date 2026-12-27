# Design, 0.17.0: the interface

`./director view` serves one local page, in Arabic, that only reads. This note says what was decided and why, and what was left out. The specification is the section "0.17.0: the interface" of `docs/PLAN-0.14-0.17.md`.

## Who it is for

One reader: the owner, who runs several projects with agents while away and looks for a few seconds. The page answers in this order: does anything wait for me, and what exactly; what runs now, and is anything watching it; where is the main plan; where did the time go; then the detail of one task. The case it is built around is on record: a run ended, the relay had died, and 3 hours 29 minutes passed before a command saw it.

## Files

| File | Holds |
| --- | --- |
| `src/view.ts` | opening a record without writing, shaping each screen, the server, the snapshot |
| `src/view/index.html`, `view.css`, `view.js` | the page: plain files, no framework, no build, nothing fetched |
| `src/view/plex-*.woff2`, `plex-OFL.txt` | the page's font and its licence |
| `src/tell.ts` | `EXIT` and `exitHint`, moved unchanged from `src/cli.ts`, so that the page gives the exit the report gives |
| `src/cli.ts` | the command `view` and one line of help |

## Reading without writing

- **No file beside the record.** A read-only SQLite connection to a record in WAL mode creates `-shm` and `-wal` when they are absent (seen on Node 22.23: `report` leaves both). So a record whose two files exist is opened as any reader; one that has neither is opened `immutable` (`file:…?immutable=1`), which takes no lock and creates nothing. A `-wal` that holds data with no `-shm` would need a recovery that writes: the project is shown as unreadable until the manager's next command repairs it.
- **An unchanged record costs nothing.** With the shared connection, `PRAGMA data_version` says whether anything was committed. With the immutable one, the size and time of the file say it, and a `-wal` that appears means a writer came: the record is opened again the first way. One look is one PRAGMA and a few `stat` calls (0.1 ms on the largest record tried). The server looks every 1.5 seconds, only while a page is open.
- **The big kinds are never parsed whole.** `evidence` and `manifest` rows hold the project's file list, `attempt` rows the whole prompt, `task` rows a baseline of every protected file. `Reader` (a `Director` opened read only) overrides `get` and `all` so that SQLite cuts those rows down (`json_remove`, `json_extract`) before JavaScript parses them; `manifest`, `outbox` and `owner-notify` are never read at all. The engine's own answers (`acceptOffer`, `runs`, `acceptChoice`, `amendment`, `mainPlan`, `deliveryRecord`, `team`) run on that reader, so the page has no second logic for them.
- **Never called:** the lease, T3, a project's command, Git, `source()` (the fingerprint reads the whole project), `deliveryStatus()` (it asks Git), `skillDrift()` (it reads the manager folder).
- **A copied manager folder is refused**, by the rule of `src/cli.ts`, and shown as a copy; the others still show. `serve`, `snapshot` and `projectsOf` take `trust: true` for a caller that opens a record by path (the tests, and a look at a copy of a record); the command never passes it.
- **A prompt** is cut in SQLite to its first 6,000 characters, and the page says how many were left out. Check output is the last 2,000 characters of each stream, with the count of what came before.

## What waits for the owner

`waitsOf` reads the record in force and returns, for each thing, what it is, since when (the recorded moment, or none), the words to say to the manager in the chat, and the engine's exit from `EXIT` where one exists. In order: a main plan not approved; a plan not approved; an addition; a pause; a delivery stop; each stopped task; runs that cannot cover the plan; a finished plan whose merge or stage is the owner's; then, when the record has them, questions, the review list, a suspended mandate and a decision that is the owner's.

- A stopped task is the owner's, except a `blocked_external` whose reason a retry settles (quota, transport, a failed check environment) or whose reason is a worker's own words: the manager moves first on those (`CONSTRAINTS.md`, point 10). They are listed apart, as "stopped, the manager's move", never hidden.
- A finished plan with no delivery and no open stage asks nothing of the owner. It is said as ended, with since when, and not as something that waits.
- An approved plan with open work, nothing in flight and nothing waiting is said as standing still, since the last recorded work. This is the time that was lost unseen.

## Two languages, and the shape the page is given

- Every text of ours that `src/view.ts` sends is a pair `{ar, en}` made in one reading of the record: a wait's `title`, `does`, `say`, `hint`, `exit`, and a project's `problem`. The page picks one. A text from the record (a title, an agent's words, a stage's condition) is sent once, as it is, and is never translated.
- A wait keeps apart what the owner does himself (`does`: merge, fix Git by hand, answer in the T3 session) and the words he says to the manager (`say`: one sentence each, no quotation marks, with a `note` for what it leads to), so the page can offer a copy button. `hint` says whose move it is when neither is his. `body` is the record's own texts, each with our label when it has one; `link` is the pull request's address.
- The engine's exits (`EXIT` in `src/tell.ts`) are Arabic. `EXIT_EN` in `src/view.ts` holds their English, key for key, and `exitPair` finds the pair for the exit `exitHint` chose. A test fails when `EXIT` has a key with no English.
- `lastWork` is the last thing the work recorded (a send, an end, a result, an owner's or manager's act). `lastChange` also moves when a manager folder is refreshed or a relay starts, and is not for "last activity".
- `idle` carries only since when. The page says it in red after three minutes, and says that nobody wakes the manager only when the relay is not alive.
- Each task of a plan carries `story`: a group for each round (`execute`, `repair`, `answer` or `retry`, then `checks`, then `review`), a `wait` where a stop waited for the owner, and an `owner` group that joins the wait with the decision that ended it. A step says what the record says it was: `asked` when a run stopped with the agent's own question, `none` when no result is on record. `blocking` is the count of blocking findings of a failed review, and `null` when that version kept no findings for that round.

## Time

- **Real times only.** A run starts at `createdAt` and ends at `writers.at`: the moment the engine saw it over. A record older than that field ends a run at the first result recorded for it, and says which of the two it is. A run with neither has no end on the page.
- **Where the relay was not watching.** `relay_died` gives `startedAt` and `foundAt`. Every send makes sure of the relay, so it was alive at the last send before `foundAt`: it died somewhere between that send and `foundAt`. A run whose end was seen inside that stretch is marked as unwatched, and its time is counted apart ("a run with no live relay"), never as watched work. The moment of death is not on record and is said as such.
- **Where the time went.** At each moment of a plan the first that holds: an agent was running; a run the relay did not watch; the machine checks ran (report recorded to evidence recorded); the owner was waited for, named only for what the record shows (a plan or an addition shown and not approved, a stop that is the owner's, a pause); otherwise "other". Between two plans, the time after one completed and before the next was shown is named; any other is "other".
- **Cost** is not on record and is not shown.

## The page

The first page was a watch log on paper: rows and rules, and a strip with a lane for each role. The owner rejected it as a report, not a panel, and its chart as unreadable: work here runs one task at a time, so role lanes were mostly empty and very wide. He approved a mock of what follows before it was built.

- **Look.** A control panel: dark by default with a light theme, panels with depth, one colour for each role (executor, reviewer, checks), amber for what waits for the owner, red only for a failure or a stop. The icons are drawn in the page as SVG paths.
- **Two languages.** Arabic and English, switched in the bar. `lang` and `dir` on the document follow the switch and the whole layout mirrors (logical properties throughout). Every word of ours is in one table in `view.js`, Arabic and English key for key; a test fails when either side lacks a key. The choice of language and theme is kept in `localStorage`, inside try and catch; the first visit is Arabic and dark. A text from the record is shown once, in its own language and its own direction (`dir="auto"`, isolated), and is never translated.
- **Font.** IBM Plex Sans Arabic (SIL Open Font License 1.1, `src/view/plex-OFL.txt`): the Arabic and Latin subsets in the two weights used, four woff2 files, 119 KB in all, in `src/view/`. The server serves them from a fixed list with `font-src 'self'`; the snapshot carries them as data with `font-src data:`.
- **Home.** What waits for the owner first, one line each (project, what, since when); a tap opens what he does himself, the words he says with a copy button, and the engine's exit. Four counts he can read at a glance, each from the record: waiting, running now, tasks done in the open plans, relays alive of those needed. Then a card for each project: its state, the stage by position drawn as segments, what runs now with a live clock, the relay, the open plan's tasks as cells by state, the last recorded work.
- **Project.** What waits; what runs; the stages of the main plan; the plans with search and filters and the time between them; who works and the delivery; the review list, questions and mandate decisions when the record has them.
- **Plan.** The unit is the task, one row each. A settled task is one line: its id, state, goal, total run time, and its whole story as a row of small marks (a group for each round). Opened, each round is a framed group of boxes in order (execute or repair, checks, review), each with its name, its duration and its result; a failed step has a red edge and a red result. The owner's wait and his decision are one amber box. Box width is not time; the durations are written. A step opens a panel beside the rows (a sheet on a phone) with its report or verdict, findings, files, direction and the start of the prompt. "Where the time went" is five bars at most, each with its label and figure written beside it.
- **Task.** What was asked, the criteria with the last verdict on each, the checks, what changed, each round with its runs, findings and check output, the events.
- **A stage is said by its position** everywhere ("stage 5 of 7"). Where its id is not that number, the words the owner says to the manager carry the id in brackets, because the id is what the manager records.
- **Addresses.** `#/`, `#/p/MANAGER`, `#/p/MANAGER/PLAN`, `#/p/MANAGER/PLAN/t/TASK`, with the search, the filter and the open step in the query. An address that names nothing (a broken escape, an unknown project, plan or task) says "not found" with a way home.
- **Live updates.** The server sends one line when a record changed; the page reads again what it shows and morphs the document in place. The element in view (or the one with the focus) is kept where it is on the screen, and the page never grows shorter under the reader, so an update or a typed search does not move the view; open tasks, the open panel, the focus and what is typed stay.
- **Keyboard.** A task's row is one tab stop; the arrows go into its steps and between them, in the direction of the language; Enter opens a step; Escape closes the panel and gives the focus back to the step.
- **Links.** Only an address that begins with `http://` or `https://` becomes a link, checked in the server and again in the page.
- **0.14 to 0.16.** `access`, `result`, `risk`, `changedAll`, the mandate, decisions, the review list, questions and an approval by the mandate have their place and their words in both languages. Where a record has none, the page shows nothing of them.

## The server and the snapshot

- 127.0.0.1 only; the default port is 4317, the next free one when it is busy, and `--port N` is an error when N is busy.
- GET only (405 otherwise). A `Host` that is not `127.0.0.1:PORT` or `localhost:PORT` is refused, and so is another `Origin` or a cross-site `Sec-Fetch-Site`.
- `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cache-Control: no-store`, and no CORS header. Widths of the bars are set through the CSSOM, so the policy needs no inline style.
- `--snapshot FILE` writes the same page with every screen's data in a JSON block (`<` escaped), the script and the style inside, and a policy that names both by hash, and the fonts as data. Mode 0600. A file that is there already is not written over. Refused inside a target project and beside a record.

## Left out

- No action of any kind: approvals stay in the chat, with the owner's words.
- No reading of T3: a session is named by its role, its model and the end of its id; its transcript is not on the page.
- No picture of time to scale: the strip of the first page is gone, and the plan screen writes durations instead of drawing them.
- No text search across tasks' full texts; search is on plan titles, task ids and goals, and events.
- A run's sub-agents are not drawn as runs: the record holds no times for them.
- The time a run really ended when the relay was dead: not on record, so not shown.
- Records are not compared across managers; each project is read alone.
