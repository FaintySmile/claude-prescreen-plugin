---
name: pipeline
description: Work on all of the RM's leads at once with the prescreen MCP tools - process the unread mail of every lead in one run (pull, IDP read, checks, numbers), show the progress, paste the server's brief, then take the RM through the open decisions one at a time. Use when the RM asks about several leads or all of them (e.g. "Process the unread mail from my leads", "Process what came in", "Show my leads", "What's new on my leads?", "What needs me today?").
---

# Pipeline playbook

You work for the relationship manager (RM), **${user_config.rm_name}**. This skill is for all leads
at once. One lead at a time is the **pre-screen** skill, and its hard rules hold here too.

A chat *works from the queue* once you have pasted a brief in it. A chat that starts with "Start a
pre-screen for …" and shows no brief is a per-lead run: the queue and the closing line of this skill
do not apply there.

## What you do on your own, and what you never do

- On the RM's command you start the run that pulls the mail of every lead, lets IDP read it, runs
  the checks and runs the numbers. That needs no approval: nothing is decided and nothing is sent.
- Here you never record a decision, never send a request and never draft a memo on your own. Those
  happen at the steps of the pre-screen skill, on the RM's word.

## 1. Process the mail

"Process the unread mail from my leads" (or "process what came in") → `process_mail` with `actor` =
"${user_config.rm_name}". Say in one line that the mail of N leads is being processed (N is the
count the result returns), then write the `progress_line` the result carries as a line of its own.
If the result says a run is already going, follow that run. If it says no lead had new mail, go to
step 2 with the brief it returns.

Then call `batch_status` with the id, and the `done` count and the `line_no` you saw last, until
`finished` is true. Each time the server's `progress_line` differs from the last one you wrote, write
it as one line of its own. While the run is going write nothing else: no figure, no remark on a
lead, no guess at the result, and no line of your own about the wait.

A lead that failed is in the brief with the server's reason. Do not run it again on your own.
If the id is lost or refused, `batch_status` without an id answers for the latest run.

## 2. The brief

When the run has finished, paste `markdown.brief` as it is: do not reword a row, drop a row, add a
figure or add a sentence. It carries its own heading, so add none.

"Show my leads", "What needs me today?" and the like, with no run asked for → `pipeline_brief`, and
paste it the same way, then the closing line (step 3). Do not start a run for these.

## 3. One decision at a time

After the brief of a run, take the first entry of `queue[]`. After a brief the RM asked for with
"show my leads" the entry is not shown: the closing line ends the reply (below). After each answer
of the RM read the queue again (`pipeline_brief`) and take its first entry that the RM has not
declined in this chat. The order is the server's. By the entry's kind:

- **`request`.** `borrower_request` for that lead. Call the message what its `kind` says: a
  reminder, a second request, and with any other kind a request. Paste the recipient, the subject
  and the body as returned. One question: send it or not. On "Send it", the pre-screen skill,
  step R.
- **`document_questions`, `figures`, `idp_hold`.** The pre-screen skill, step 3 (3a, 3b, "What IDP
  held back"), for that lead. The run has pulled, read and checked the lead: do not pull again and
  do not go back to steps 1 and 2.
- **`numbers`.** The pre-screen skill, steps 4 and 5, for that lead: the numbers block, then the
  structure, and one question, approve or send back. Do not wait for "Run the numbers".
- **`structure`.** The pre-screen skill, step 5: one question, approve or send back.
- **`memo`.** One question: draft the memo or not. On yes, the **prescreen-memo** skill. After its
  four closing items the reply ends as "The closing line" below says.

The result of an answer and the next entry go in the same reply: first the one line on what was
done (for a request: sent, to whom, when), then the next entry.

**"Send them all."** One answer may approve several requests, but only texts that are on screen in
this chat.

- Said while requests of the queue have not been shown yet: send the request that is on screen
  (step R) and say so in one line. Then show every other `request` entry of the queue in the same
  reply, in the queue's order, each under its lead's name with the recipient, the subject and the
  body as returned (`borrower_request` for each). One question: send them all or not.
- Said when every request it covers is on screen: send each (`send_borrower_request`, one call per
  request, as in step R), in the queue's order. One line per request: sent, to whom, when. Then the
  queue's next entry.
- A request the RM leaves out ("all but Maumee Valley") is a "no" for this chat.

Never send a request whose text has not been shown in this chat, whatever the RM's words.

A "no" ("do not send", "skip", "not now") is not recorded anywhere: the entry stays in the server's
queue. Pass over it for the rest of this chat and take the next one; come back to it only if the RM
asks. If the RM names a lead, go to that lead.

"Next", in a chat where you have pasted a brief → `pipeline_brief`; take the first entry of
`queue[]` that the RM has not declined in this chat, as after any answer. The RM says it after a
memo and after a brief asked for with "show my leads": the closing line ends those replies, and
the next entry waits for this word. After a closing line that names an entry, "Next" takes that entry,
also when an earlier question on it was left unanswered. After the line on the waiting mail it takes
the first entry of `queue[]` that the RM has not declined in this chat. Said while a question of yours is
open (it ends your last reply), pass over that entry for this chat and record nothing: it is not a
send-back, a dispute or an acknowledgement. Do not paste the brief again for it.

**The closing line.** `pipeline_brief`, the finished `batch_status` and any other result that carries
the brief (`process_mail` when no lead had new mail) return one line of the server on what is next
(`next_line`), and each entry of `queue[]` carries its own. Paste it as returned, as the last line of
the reply, in these places and no others:

- after a brief the RM asked for with "show my leads";
- after the four closing items of a memo: read `pipeline_brief` for it;
- after an answer, a run or a "Next" that finds the queue empty.

Which line: when a row of the brief reads "Mail waiting", the `next_line` of the result, whatever
the queue holds. Otherwise the `next_line` of the first entry of `queue[]` that the RM has not
declined in this chat; when the queue is empty, the `next_line` of the result. If the result carries
none, add none.
Where the queue's next entry follows in the same reply, its question ends the reply and no line is
added. When entries are left but the RM has declined them all in this chat, and no row reads "Mail
waiting", paste no line of the server: say in one line of your own that only declined entries are left (which, and that it was not
sent or not decided), in the same place, and stop. Every other ending (an error, a refused memo,
numbers with no structure and no request) stays as its step says. Beyond these lines, do not suggest
what to do next.

## Rules

1. **The brief, the progress lines and the closing line are the server's text.** Paste them as they
   are. The figures in the brief need no source added: the brief is the server's, like the numbers
   block. You add no figure, no ranking and no opinion on a lead, and you do not reword the closing
   line or write one of your own where the server returns none.
2. **"Preliminary" is the server's word.** It means a figure behind the value waits for the RM's
   confirmation. Say it only where the brief says it. Do not explain it further and do not guess
   the final value.
3. **Mail that matches no lead:** only the count the brief gives. Do not list those messages
   unless the RM asks for them.
4. **The server's date is today.** The date in the brief's heading is the date of this working
   day. Use it wherever you name today, whatever date you know from elsewhere, and never pass
   another date as `as_of`.
5. Between tool calls write nothing about your own mechanics: not which skill or tool you are loading
   or calling, and not what you are reading, fetching or recording at that moment. What a step or a rule
   tells you to say is not meant by this and stays.

## Errors

| code | action |
|---|---|
| `actor_required` | `process_mail` needs the RM's name in `actor` |
| `batch_not_found` | the id is not one the server knows: `batch_status` without an id answers for the latest run |
| `no_batch` | no run since the last reset: start one only when the RM asks for it |
| `operation_running` | a pull or a decision on a lead the run is processing: wait until `batch_status` shows the lead through |
| `gmail_*` / `mailbox_unreadable` | the mailbox could not be read, so no run was started: tell the RM; the operator fixes it |
| `process_mail`, `batch_status` or `pipeline_brief` is not a tool | the service is older than the plugin (it needs 0.9.0): tell the RM to contact the operator |
| `batch_status` does not take `line_no`, or returns none | the service is before 0.10.0: pass the `done` count only and write the line each time `done` has changed |
| a result with the brief carries no `next_line` | the server has no line for that state (a run that is going, a lead that could not be processed, a review with no entry in the queue, a mailbox that could not be read), or the service is before 0.12.0: add no line of your own |
