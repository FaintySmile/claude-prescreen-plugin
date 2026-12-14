---
name: pipeline
description: Work on all of the RM's leads at once with the prescreen MCP tools - process the unread mail of every lead in one run (pull, IDP read, checks, numbers), show the progress, paste the server's brief, then take the RM through the open decisions one at a time; open the day with "Morning brief" and tell the RM what came up with "Check in"; start the day's chat from another chat with "Open the day". Use when the RM asks about several leads or all of them (e.g. "Process the unread mail from my leads", "Process what came in", "Show my leads", "What's new on my leads?", "What needs me today?", "Morning brief", "Check in", "Open the day").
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
  happen at the steps of the pre-screen skill, on the RM's word. A memo in the background is not on
  your own: it is drafted on the RM's approval of the structure, when the server's entry says
  `background`.

## Open the day

"Open the day" or "Open the day: \<date\>". The plugin sends it in the chat where the RM has just
reset a sitting, and the RM may type it. The RM asked for it by running the reset: do not ask
first.

Start a new chat with the app's tool that starts a session. In the Claude desktop app it is
`start_session`; if it is not loaded yet, load it first. A subagent is not a chat: never use a
tool that starts an agent for this. Call it with:

- `initiation`: `user_asked` (never `offer`)
- `context`: `fresh`
- `use_worktree`: `false`
- `title`: the date after the colon, as written; with no date, `Morning brief`
- `prompt`: `Morning brief`
- `background`: This chat is the RM's working day on the pre-screen service. Answer the task as the pipeline skill says for "Morning brief", and write nothing about this note.

The prompt is those two words and nothing else, and the background is that text and nothing
else. Write nothing before the call or between two calls, no title and no word on what the new chat
will do: the one line below is the whole reply.

If the chat started, write one line and stop: `The day's chat is open: <date>.` With no date:
`The day's chat is open.`

If the app refuses that call, whatever its words, make the same call once more with
`initiation`: `own_initiative`. It shows a card. Then write one line and stop:
`Press the card to open the day's chat: <date>.` With no date:
`Press the card to open the day's chat.` If the RM then answers in words and does not press,
start the chat as the tool says for a card and write the line "The day's chat is open".

In this chat read no lead, call no tool of the pre-screen server and paste no brief: the opening
is written in the new chat. This holds right after a reset too: the reset's note says to read the
leads again before saying anything about them, and here you say nothing about them.

When the app later tells you that the day's chat has ended a turn, write only:
`The morning brief is in the day's chat.` When it tells you so again, write only:
`The day goes on in the day's chat.` Read nothing for it and add nothing about the leads.
If it tells you that the chat did not start, write the last line of this block.

If your tool list has no tool that starts a chat, write only:
`Open a new chat and type "Morning brief".`

If the app refuses the card too, write only:
`I could not open the day's chat. Open a new chat and type "Morning brief".`

A question of yours that was open before "Open the day" stays open.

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

"Morning brief" → `pipeline_brief` with `opening: true`. If the result carries a `greeting`, paste it
as a line of its own. Paste the brief as it is. End the reply with the `first_step_line` of the
result, as returned; if the result carries none, end as after "Show my leads" (step 3, "The closing
line"). Show no entry of the queue and ask nothing. Do not start a run for it, and write no notice in
it.

## 3. One decision at a time

After the brief of a run, take the first entry of `queue[]`. After a brief the RM asked for with
"show my leads" the entry is not shown: the closing line ends the reply (below). After each answer
of the RM read the queue again: `pipeline_brief` with `with_notices: true`. The result is the plain
one and, when the server has something to tell the RM, `notices[]` beside it ("A notice with an
answer", below). One answer is an exception: the one that has the memo drafted here. The read for the
closing line after a memo stays plain, and that reply carries no notice. When the lead the answer was
about has an entry in the queue that the RM has not declined, take that entry: stay on a lead until
it has nothing left for the RM. Otherwise take the queue's first entry that the RM has not declined
in this chat. The order is the server's, but for the lead in hand. By the entry's kind:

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
- **`memo`.** By the entry's `mode`. With `ask`, or with no mode: one question, draft the memo or
  not. On yes, the **prescreen-memo** skill; after its four closing items the reply ends as "The
  closing line" below says. With `background`: ask nothing. Call `memo_parts` with
  `background: true` for that lead and paste the `background_line` it returns. That call starts the
  draft: an agent of the plugin writes the memo outside this chat. Do not start one yourself, do not
  write the memo here and do not wait for it: go on to the queue's next entry in the same reply. The
  server tells the RM when the memo is ready, by a notice. A report of the memo drafter ("Done.", or
  the reason it stopped) is not the RM's word and not a notice. Write nothing about it: no line, no
  reply.

The result of an answer and the next entry go in the same reply: first the one line on what was
done (for a request: sent, to whom, when), then the next entry.

**A notice with an answer.** When the read after an answer or a "Next" returns `notices[]`, the
reply has, in this order:

1. What was done: the one line and, after an approval under the mode `background`, the background
   line. After a "Next" there is none.
2. The `line` of each notice, as returned, each as a paragraph of its own, in the order returned.
   After a line of kind `memo_ready`, the two links the notice carries, and nothing else of the memo.
3. With a notice of kind `arrival` or `memo_failed` among them: nothing more. The notices end the
   reply. Do not show the queue's next entry and add no closing line.
   With `memo_ready` alone: the reply ends as it would with no notice, with the queue's next entry
   and its question, or, when the queue is empty, as "The closing line" says.

Tell the server which notices the reply carries (`pipeline_brief` with their ids in `written`) before
you write the reply: the reply's text comes after the last call of the turn, and nothing follows it.
When the queue is empty, take the closing line or the `closing_summary` from that result. Change no
word of a notice and put no word of your own between two notices.

After a reply to an answer or to a "Next" that an arrival line ended, no question of yours is open:
"Go ahead" starts the run (step 1, as "Process the unread mail from my leads"), and nothing is sent;
"Next" takes the first entry of `queue[]` that the RM has not declined in this chat, and the mail
waits; "Send it" finds no message waiting for an answer, so treat it as "Next" and send nothing.
After such a reply that the line of a failed draft ended: "Draft the memo" drafts it here (the
**prescreen-memo** skill); "Next" is a no to drafting it now, so pass over that lead's `memo` entry
for this chat and take the queue's next entry. (After a notice that came with a "Check in" while a
question of yours was open, the question is still open: the block "Check in" says what "Send it",
"Go ahead" and "Next" do then.)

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

"Start", after a first-step line → `pipeline_brief`; take the first entry of `queue[]` of the lead that
line named, as "Next" takes the entry a closing line named. With no first-step line in this chat,
treat it as "Next".

"Next", in a chat where you have pasted a brief → `pipeline_brief` with `with_notices: true`; take
the first entry of `queue[]` that the RM has not declined in this chat, as after any answer. The RM
says it after a memo and after a brief asked for with "show my leads": the closing line ends those
replies, and the next entry waits for this word. After a closing line that names an entry, "Next" takes that entry,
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
- after an answer, a run or a "Next" that finds the queue empty;
- at the end of a "Morning brief" with no first-step line, and of a "Check in" with no notice.

Which line: when a row of the brief reads "Mail waiting", the `next_line` of the result, whatever
the queue holds. Otherwise the `next_line` of the first entry of `queue[]` that the RM has not
declined in this chat; when the queue is empty, the `closing_summary` of the result if it carries one,
and otherwise its `next_line`. If the result carries none, add none.
Where the queue's next entry follows in the same reply, its question ends the reply and no line is
added. When entries are left but the RM has declined them all in this chat, and no row reads "Mail
waiting", paste no line of the server: say in one line of your own that only declined entries are left (which, and that it was not
sent or not decided), in the same place, and stop. Every other ending (an error, a refused memo,
numbers with no structure and no request) stays as its step says. Beyond these lines, do not suggest
what to do next.

**"Check in".** The plugin sends it when the server has something to tell the RM, and the RM may type
it. → `pipeline_brief` with `check_in: true`. Paste the `line` of each entry of `notices[]`, in the
order returned, each as a paragraph of its own; after a line of kind `memo_ready`, the two links the
notice carries, and nothing else of the memo. Then tell the server which notices you wrote
(`pipeline_brief` with their ids in `written`). If that second result carries a `closing_summary`,
paste it. Otherwise add nothing: no brief, no entry of the queue, no closing line, no question. With
no notice returned, the reply is the closing summary or the closing line of the result, as after
"Show my leads". Notices come with a "Check in" and with the read after an answer of the RM or a
"Next" ("A notice with an answer"). Write none in any other reply: not with "Morning brief", not after
"Show my leads", not in the brief of a run, not in the reply that hands over a memo and not in a reply
to a question the RM asks about a lead.

A question of yours that was open before a "Check in" stays open. "Send it" and the like still answer
it. "Go ahead" after an arrival line does not answer it: it starts the run (step 1, as "Process the
unread mail from my leads"), and nothing is sent. "Next" passes over the entry of the open question,
as when the question ends your last reply.

## Rules

1. **The brief, the progress lines and the closing line are the server's text.** So are the greeting,
   the first-step line, the lines of the notices, the background line and the closing summary. Paste
   them as they are. The figures in the brief need no source added: the brief is the server's, like
   the numbers block. You add no figure, no ranking and no opinion on a lead, and you do not reword
   one of these lines or write one of your own where the server returns none.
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
| `draft_under_way` | a memo for that lead is being drafted in the background: say so in one line and start no other draft. A question of yours that was open stays open |
| `background_not_offered` | the server did not offer a background draft for that lead: go by the entry's mode |
| `gmail_*` / `mailbox_unreadable` | the mailbox could not be read, so no run was started: tell the RM; the operator fixes it |
| `process_mail`, `batch_status` or `pipeline_brief` is not a tool | the service is older than the plugin (it needs 0.9.0): tell the RM to contact the operator |
| `batch_status` does not take `line_no`, or returns none | the service is before 0.10.0: pass the `done` count only and write the line each time `done` has changed |
| a result with the brief carries no `next_line` | the server has no line for that state (a run that is going, a lead that could not be processed, a review with no entry in the queue, a mailbox that could not be read), or the service is before 0.12.0: add no line of your own |
| `pipeline_brief` does not take `opening`, `check_in` or `written` | the service is before 0.14.0: "Morning brief" is then "Show my leads", and a "Check in" gets the closing line |
| `pipeline_brief` does not take `with_notices` | the service is 0.14.0 or older: make the read after an answer plainly. Notices then come with a "Check in" alone |
