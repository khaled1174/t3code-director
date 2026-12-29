Read when: `./director report` shows a task or delivery stopped with its exits; `./director collect` answers `needsOwner`; the run line says the limit cannot cover what is left; the report shows a stop of the mandate; or a task ends without being done

# Stops and their exits

## A task stopped with exits

The exits of a stopped task are the ones `./director report` prints under it (`AGENTS.md`, "Boundaries"). A task that only needs a repair is not stopped and has no exits of its own. When the run limit cannot cover what is left, the report says so under its run line (`التشغيلات`) with the exits for that case, and `./director brief` says the same in `next`: go to the owner then, before spending more. Until the owner chooses, nothing spends a run: `dispatch` and `verify` are refused with that decision and the relay sends nothing. Their choice to spend what is left is recorded with their words, `./director spend --owner-said "<their words>"`; then the work goes on to the limit itself, where a task stops with its exits. With no run left, a step that spends none comes first when the report names one (the machine checks of a task run again, which may settle it). A shortage that ends and comes back is a new decision, told again. When a task the owner can accept with the reviewer's finding on record is offered while the other tasks stay short, the run line says that accepting it is allowed and what the others still need after it. `accept` exists for three things: source drift, a protected-path change, and a reviewer's blocking finding on work whose machine checks pass (`./director brief` shows `ownerMayAccept`). Under a mandate a finding that puts security or data at risk holds every next plan of its stage, and accepting it does not end that (v0.17.3): when the brief shows `acceptHoldsMandate`, ask the owner both in one question, and add `--knowing` to the accept only when they said both.

Besides the four cases in `CONSTRAINTS.md`, three more things reach the owner because only the owner can do them:
- a task `./director report` shows stopped with exits (unknown delivery, a run in a status the engine does not recognize, source drift, a commit or a branch change made during a task (`git_changed`), a changed or added file under a protected path, exhausted limits, an inconclusive review): those exits (`resolve`, `accept`, `abandon`) are the owner's decisions. Bring the evidence and the exits the report prints, nothing else;
- a session asking in T3 (`input_required` in the report): the coordinator, a sub-agent or the reviewer opened a question there, and only the owner can answer it there. Tell them which session; `collect` names every one that is waiting. If the plan already answers the question, give them that answer with the session, so they only have to put it in (`CONSTRAINTS.md`, point 10). The record follows the run by itself once it continues;
- a model, agent or effort the owner chose that is not available (`team_unavailable`): `guides/team.md`.

## `collect` answers `needsOwner`

When `collect` answers `needsOwner`, give the owner every session where a question is open: the coordinator's own, a sub-agent's, or both at once (`askingIn`, and the `next` line, name it). Each is answered in its own session.

## A worker's question

A task stopped `blocked_external` with a question as its reason is a worker asking you. Answer it from the plan: `./director retry --task <id>`, then send the answer as the direction, on the form in `prompts/direction-answer.md` (`./director dispatch --task <id> --direction-file <file>`). Only a question the plan does not answer goes to the owner.

When the reason is that the agent's own safety review refused (Codex's automatic approval review, for example), an answer from you does not help, and neither does the owner's yes when you are the one who passes it on: that review takes only what the owner wrote in that session. Give the owner the text for it once, for this kind of work in every task of the main plan that needs it and not for this task alone (`guides/start.md`, step 4), with what it does and what it does not cover, ending with "do not start; wait for the director"; when they say that it is written, `./director retry` and send again. Never look for another way to the same effect, and do not send again before. Under a mandate two such runs of a task do not count against the run limit, when nothing was changed and no sub-agent began (v0.17.3).

## A plan that cannot be carried out as written, under a mandate (v0.18.0)

A task stops because something outside it is not as the plan assumed: a program asks for more than was tried, a check wants what cannot be there. When you know the cause and have shown it (tried on a copy, or read in the program's own output), and the aim stays the same, close the plan and submit the one that takes its place, without asking: `./director abandon --replace --reason "<what cannot be done, and what shows it>"`, then `./director plan --file <file>`. What the stopped task left in the project is kept beside the branch, and the command prints where: name it in the new task's `guidance` when it is worth reading. The decider sees both, and passes the new one only when it aims at the same with the same checks.

The command refuses, and then it is the owner's question, when a task of the plan failed a check or a review, waits for them, or waits for an allowance or a missing agent; and the third time in one stage. Never use it to have a finding go away, or a limit begin again. What the plan drew on under an allowance is counted on: say in the new plan's `uses` what was `spent`.

## Is anyone still writing?

- **Before a run is taken as over, the record proves that nobody is still writing for it.** A report is taken, a failed or interrupted run is recorded as over (and `retry` offered), and `resolve` is recorded as verified by T3 only when the coordinator's turn is over and every sub-agent it started has finished: the ones it named with `DELEGATED-THREAD:` anywhere in the run, the ones its report lists, and any T3 lists under it. Where the record cannot prove it, only the owner can settle it (below), and a send is still refused while a sub-agent the record knows is at work. For a run sent with sub-agents that needs the whole history of the run read, not only the latest messages. While a sub-agent works, the task shows `running`; that is not a stop and needs nothing from you or the owner.
- `subagents_unknown` means the record could not prove that: `./director report` shows why under the task (a sub-agent session it could not read, or that T3 does not show as this coordinator's; the coordinator's history longer than T3 lets it read, or T3 not answering when it read it; a `subagents` list that is not a list of session ids). The checks have not started and nothing else is sent. The record reads again at every look and goes on by itself if it can prove it later. Look at the coordinator's session and its sub-agent sessions in T3, and tell the owner what you saw. If one is still working or asking, they wait. If all have finished, the owner's exit is `resolve --as finished` (the report is taken and the checks start) or `--as stopped`; it is recorded as the owner's decision, not as T3's proof, and it is refused while T3 shows a sub-agent at work. A report's empty list and a report with no list are judged alike.
- A T3 newer than every version this engine was verified with does not stop the project when its output keeps the shape the engine reads: it is read as the newest verified one, and the report says so in a line. Tell the owner once, as information. `session busy or descendants unknown` followed by a sentence that the T3 version could not be read, is older than the newest verified one, or lost or changed fields the engine reads (named in the sentence), is a stop for the owner (they update Project Director or use a verified T3), never a reason to send the task outside the record or to wrap `t3`.
- `ended_without_result` means the coordinator's turn ended with no report and nothing has woken it for a while. Look at its session and its sub-agent sessions before anything else; if a sub-agent is still working, wait (`AGENTS.md`, "Boundaries", on re-sending). The record takes the report by itself when it arrives.

## Unknown delivery

`resolve --as not-delivered` either comes back proven by T3 or is refused, and when it is refused the question goes to the owner, who reads the thread in T3 and decides (`AGENTS.md`, "Boundaries", on unknown delivery).

## Delivery blocked

If delivery is blocked (`delivery_blocked`), give the owner its cause; after they fix it, `./director deliver` finishes it.

## Stops of a mandate (v0.15.0)

`./director report` prints each with its exit, under the line `التفويض`.

| What the report says | What it is | The way out |
|---|---|---|
| The decision came back to the manager | A condition does not hold; the reasons are listed | Yours: put it right and submit the changed version, or `./director decide` when the cause was outside the plan and is gone. The owner may also approve it as it is |
| The decision is the owner's | The decider sent a plan of this stage back a second time | When it stopped at something the owner may permit beforehand (a live run, a sign-in), ask for that with its bound and record it with `./director mandate --allow`, then submit the plan with `uses` (v0.18.0). Otherwise show them the plan's summary and the reasons: `approve --hash … --owner-said`, a changed version (theirs to approve too), or `abandon --reason … --owner-said …`: a question of theirs does not go away without their words |
| Let through, and not approved yet | The approval cannot be made, for the reason shown (a session T3 cannot read, a repository that cannot be read) | It is tried again by itself. Put the cause right, then `./director collect`; or the owner approves the plan themselves |
| The decider's allowance is out | It ran into its limit; the report says when it returns | Nothing until then: `./director decide` is refused, and you are woken after it |
| No judgement after every try | Three runs of the decider ended with no answer | The owner approves the plan themselves; or, once the cause is gone, gives the mandate again, and `./director decide` |
| The mandate is suspended | A session has full access, or T3 does not say what it may do | Both sessions back to `auto` in T3: the work goes on by itself. Or the owner's word that the machine is the agents' own, or their approval of this plan |
| The plan went on under a mandate that is no longer in force | It was revoked, it ended, or it is in shadow now | The owner approves this plan, gives the mandate again, or abandons the plan |
| Delivery stopped, `not_listed` | A task the mandate approved changed files in a folder such as `build` that no list names, and its reviewer was not told of them as they are now | The owner looks at them: put back, or `approve --hash … --owner-said` for the plan with them; then `./director deliver` |
| The work is committed here and nothing is pushed | A pull request goes out only while the mandate stands, to the repository it was given for | The same, then `./director deliver`; or the work stays on its branch |
| The decider's run is not settled | It asks a question in the reviewer's session, or T3 does not show how it ended | Look at that session. Answered there, it goes on; stopped: `./director resolve --attempt … --as stopped`, then `./director decide` |

What waits for the owner under a mandate (v0.16.0) is in `./director list`, with your recommendation, and they are told of it once. Show them the list; every answer is recorded in their words.

| What the list or the report says | What it is | The way out |
|---|---|---|
| A held task (`L1`), its checks pass | It used up its repairs, and its finding is dangerous or does not say what it puts at risk. What depends on it waits; the rest goes on | `./director list --decide L1 --keep --owner-said "…"` takes its work: it goes back into the project and its checks run again. `--fix` takes it out of the plan, and a new task does it |
| A held task, its checks do not pass | The same, and it cannot be taken | `--fix`, or `--keep` to leave it out with what depends on it |
| It came back to the list | Taken, and its change did not fit on the work done since, or its checks failed there | The same two |
| An entry to look at | The mandate set the task aside; its work is on the branch | Nothing has to be done. `--keep` or `--fix` when they have looked |
| `--fix` decided, no task yet | The next plan has to take it up | Yours: a task with `"answers": ["L1"]`, in the next plan or with `./director amend` |
| A question (`Q1`) | Yours, or the director's about a stage's exit checks: they failed after three plans that were to end the stage (or eight that never said so), or could not be judged in three tries | `./director list --answer Q1 --owner-said "…"`; for the second kind also `./director main-plan --close …`, or a new version of the main plan |
| A stage whose exit checks passed is theirs to close | `ownerSees`; or something that judges it was changed or removed, or could have been unseen; or a danger is open that the mandate was not given over | `./director main-plan --close S1 --evidence "…" --owner-said "…"`, or the next plan of the stage |
| A check of a stage left a process running | Nothing is sent while it runs | The owner stops that process; then `./director collect` |
| Delivery stopped, `aside_failed` | The work of a held task could not be moved out of the project, or back; it is kept (`git show …`) | The lines name the files and the way for each: a new one is moved out, a tracked one is copied out and then `git checkout -- FILE`. Then `./director deliver`. They are the owner's: move none of them yourself |
| The next plan's branch stands on work they turned down | They abandoned its plan with `--drop-work`, or closed its pull request without merging, and later work stands on it | They name the branch to start from in `delivery.base`, then `./director approve --hash … --from-base --owner-said "…"` |

A pause of the owner holds all of this: nothing is decided until they say `resume`.

## A task that ends without being done

Each time a task ends without `verified_done` (abandoned, dropped by an amend, or stopped with nothing left the owner wants to try), write one entry under `## Tasks not done, and why` in `notes.md` (add the heading if the notebook has none): the date, the plan's hash, the task, the engine's stop sentence word for word, the runs it used, and one reason with what shows it:
- **Unclear request:** the goal or a criterion was vague or missing, or the owner's answer changed it. The next plan rewrites that criterion with the owner.
- **No way to check:** no check could tell right from wrong, and the reviewer judged alone. The next plan builds the check first, as a task of its own.
- **Model limit:** the request was clear and a check could judge it, and the work still failed. The next plan splits the task, or you ask the owner about the model (`guides/team.md`).

Take the reason from the record (the criteria, the checks, the reviewer's findings), never from the executor's report. The entries go into the final account.
