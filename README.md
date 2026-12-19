# prescreen: Claude Code plugin for the pre-screen service

The RM's side of the lean demo. Claude talks to the pre-screen microservice (`../microservice`) through its
MCP endpoint (`<service>/mcp`, streamable HTTP, bearer token). The service reads the deal mailbox, builds the
dossier, has IDP read the documents, runs the cross-checks, computes the quick spread and the policy fit, and
renders the memo. **The chat carries the run**: there is no side pane (removed in 0.4.0). Where the RM must
see a figure on its page, Claude gives the service's review link. The plugin carries the playbook as skills
and a guard on decisions. No server code lives here. **Only what the RM approved has been sent**: a request
to the borrower is the service's text, shown as returned and recorded as sent only after the RM approves it
in the chat (in this stage nothing leaves the service); nothing is sent to credit.

| Part | What it is |
|---|---|
| `.claude-plugin/plugin.json` | Name, version and the three settings: service URL, service token, RM name |
| `.mcp.json` | The `prescreen` MCP server: `${user_config.service_url}/mcp` with `Authorization: Bearer ${user_config.api_token}` |
| `hooks/prescreen.tsx` | The guard on the model's calls: a decision only on a target the server is asking about, a confirmed figure equal to the one on record, the RM's name as the actor, no `force_new`; a request to the borrower recorded as sent only if it is the one the server offers now, its text unchanged, to the borrower on record. Also the `/reset-opportunities` command (0.7.0). Code, not a prompt; it draws nothing |
| `skills/pre-screen` | The six steps in the chat and step R (the request to the borrower), one question at a time (the document questions with the review link to see the documents, then the figures with the review link, then the structure), and the rules (no figure without a source, decisions only on the RM's word, nothing recorded twice, nothing said beyond what the step calls for, a request only as the server words it) |
| `skills/policy-fit` | Steps 4 and 5 as the server computes them: the numbers block pasted as returned (cash flow with sources, global cash flow, the policy table, the verdict, the method notes), then the structure line quoted as returned |
| `skills/pipeline` | All leads at once (0.9.0): "Process the unread mail from my leads" starts the server's bulk run (`process_mail`), the server's progress line each time it has changed (0.10.0: also between two finished leads), its brief pasted as returned, then the queue of open decisions, one at a time, each handed to its step of the pre-screen skill; "Show my leads" reads the brief again (`pipeline_brief`). "Send them all" sends only texts that are on screen. A message is called what its kind says: a request, a reminder, a second request (0.13.0). Since 0.12.0 a reply that would end with no question ends with the server's closing line (`next_line`): after a brief the RM asked for, after a memo, and when the queue is empty |
| `agents/memo-drafter.md` | The drafter of a background memo (0.14.0): it has the memo skill and eight tools, none of which records a decision or sends anything. The hook starts it when the server has started a draft; nobody else does |
| `skills/prescreen-memo` | The nine-section memo, written from the short form of the fields (`get_operation` with `fields: "compact"`, 0.10.0; no shell command): fixed wording (including the RM's decisions and the ask), the closed lists of sections 7 and 8, the only two reasons to stop before drafting, `draft_memo` to Word and PDF, a four-item close (followed, in a chat that works from the queue, by the server's closing line) |
| `tests/prescreen.test.tsx` | The guard's and `/reset-opportunities`' tests against a stand-in server (`claude plugin test`) |

Tools on the server: `list_opportunities`, `start_prescreen`, `update_opportunity`, `opportunity_status`,
`mailbox_overview`, `collect_documents`, `get_operation`, `record_decision`, `suggest_decision`,
`run_checks`, `quick_spread`, `policy_fit`, `memo_parts`, `review_link`, `credit_policy`, `draft_memo`,
`borrower_request` and `send_borrower_request` (since 0.6.0), `process_mail`, `batch_status` and
`pipeline_brief` (since 0.9.0, service 0.9.0; since 0.21.0 `next_day` takes `chat`, the opening carries `since_sent[]` and a reminder may be that of a promise, service 0.20.0; since 0.19.0 `next_day`, `stop_opportunity` and `record_call_outcome`, queue entries of kind `stop` and `call_followup`, a message of kind `stop_message`, `since_line` and `day`, service 0.18.0; since 0.18.0 `approved_line`, `lead_line`, `context_line` and `hint_line` in their results, service 0.17.0; since 0.17.0 `record_call` and `reminder_rule`, a `call_proposal` beside a second request and a queue entry of kind `rule`, service 0.16.0; since 0.15.0 `pipeline_brief` takes `with_notices`, service 0.15.0; since 0.14.0 `pipeline_brief` takes `opening`, `check_in` and `written`, `memo_parts` takes `background` and `draft_id`, `draft_memo` takes `draft_id`, and there is `memo_draft_failed`, service 0.14.0; since 0.10.0 `batch_status` takes `line_no` and `get_operation` takes `fields: "compact"`, service 0.10.0; since 0.12.0 every result with the brief carries `next_line`, service 0.12.0),
`workbench_view` (with `compact: true`: the steps, the stage and what waits), and for the review page and
in-chat views `evidence_image` and `document_image`. Their shapes: `../microservice/docs/PLUGIN_CONTRACT.md`.

## The run in the chat

| Step | The RM types | Claude answers with | The RM's answer |
|---|---|---|---|
| 1 | "Start a pre-screen for Riverbend Roofing." | The borrower and the request, in two lines | none needed |
| 2 | "Pull in what they sent." | Who sent what, the counts, "10 pass", what waits for the RM | none needed |
| 3a | | The document questions, each with its reason and the suggested answer, then the review link where the documents can be seen (0.12.0) | "Accept the PFS, leave out the K-1." |
| 3b | | The figures with their values and the review link to see them on the page | "All six match." |
| 4, 5 | "Run the numbers." | The server's numbers block as returned (cash flow, global cash flow, the policy table, the verdict, the method notes), then the structure in one line | "Approve the structure." |
| 6 | "Draft the memo." | The memo and a four-line close | none |
| R | "What is Great Lakes waiting for?" / "Show me the request." | The open item and that a request is ready; then the server's request (recipient, subject, body) as returned | "Send it." |

Since 0.6.0 (change request of Dec 1, 2026) the service holds three leads: Riverbend (the run above,
unchanged), Great Lakes Print & Packaging (two owners, both guarantors; one document open) and Falls City
Catering (the first numbers do not meet rules 5.1 and 5.3). While a rule is not met there is no structure
and no memo; for an open item or rule 5.1/5.3 the server offers a request to the borrower (step R). After the
reply, "Pull in what they sent" collects only what is new; a later debt schedule replaces the earlier one.

### Day 1 of the three-day story: all leads at once (0.9.0)

A second storyline (change request of Dec 6, 2026). `/reset-opportunities day-1 confirm` sets up the sitting:
five leads (the three above, Maumee Valley Machine Works and Allegheny Sign & Lighting), each with its first
mail waiting, and Monday, November 30, 2026 as the service's today; a request recorded as sent places no reply.

| Step | The RM types | Claude answers with |
|---|---|---|
| 1 | "Process the unread mail from my leads." | One line that the mail of 5 leads is being processed, then the server's progress line each time it has changed: what is being done on the leads that are not through ("0 of 5 leads processed. Being read by IDP: 5 (31 documents)."), from the first full minute how long the run has been going ("… Running for 2 min.", a new line about once a minute while IDP reads) and each lead as it comes through ("3 of 5 leads processed: …") |
| 2 | | The server's brief as returned (one row per lead: documents, DSCR and global DSCR, next step), then the first entry of the queue: Allegheny Sign's request |
| 3 | "Send it." (four times, or "Send them all.") | One line per request (sent, to whom, November 30, 2026), then the next request; after the fourth, Riverbend's document questions |
| 4 | "Accept the PFS, leave out the K-1." / "All six match." | Riverbend's review, as in step 3 above (the review link comes with the document questions, and again with the figures); no pull: the run has done it |
| 5, 6 | | The numbers block (as of November 30, 2026) and the structure, without "Run the numbers"; the RM: "Approve the structure." |
| 7 | "Draft it." | The memo, dated "Pre-screen of November 30, 2026" from `memo_parts`; its figures read from the short form of the fields, without a shell command. After the four closing items one line, the server's: "Nothing waits for you now." |
| end | "Show my leads." | The brief: four requests sent, waiting on the borrower; one memo drafted. Then "Nothing waits for you now." |

"Show my leads" before the command gives the brief with five leads on "Mail waiting", then the server's line
`To pull and read the waiting mail, say "Process the unread mail from my leads".` After "Send them all but
Maumee Valley" the server's line would name the request the RM declined, so the model pastes none: after
Riverbend's memo and after the end-of-day brief it says in one line of its own that only Maumee Valley's
request is left, and that it was not sent.

The bulk run decides, sends and drafts nothing: it pulls, has IDP read, runs the checks and computes the
numbers. A figure that rests on something still waiting for the RM is marked "preliminary" by the server. Plain
`/reset-opportunities confirm` keeps doing what it did: the three leads, the real date; the two sitting leads go.

### Day 2 of the three-day story: the replies (0.11.0)

Stage 2 (change request of Dec 8, 2026). `/reset-opportunities day-2` lists what the sitting sets up and
`/reset-opportunities day-2 confirm` sets it: the five leads at the end of a correct day 1 (Riverbend's memo
drafted on November 30, 2026; one request to each of the other four borrowers recorded as sent that day),
Wednesday, December 2, 2026 as the service's today, and the replies of Falls City and Great Lakes in the
mailbox, not collected, dated December 1, 2026. A request recorded as sent places no reply.

The end of day 1 is stored on the service and the reset puts it back in seconds. Where it is not stored yet
(a fresh deployment, or the seeds, the mail or the policy changed), the listing says so and how long building it
takes: the first confirm makes the service play day 1 by script (about six minutes with IDP; the RM's name is
on its decisions). The script plays on the leads of every RM, and what they hold is lost once the start is
stored; until then no lead can be worked on; the RM then types the confirm again. A build that fails is named in
the listing with its whole reason, and the service puts the leads back as they were (service 0.19.0; where it
cannot, the listing names the reset that is needed). Where day 1 was just run to its end by hand, the first confirm keeps the leads as they stand.

| Step | The RM types | Claude answers with |
|---|---|---|
| start | "Show my leads." | The brief: two leads wait on the borrower, one memo is drafted, two leads have mail waiting. Then the server's line: `To pull and read the waiting mail, say "Process the unread mail from my leads".` |
| 1 | "Process the unread mail from my leads." | One line that the mail of 2 leads is being processed, then the server's progress lines, to "2 of 2 leads processed: …". The other three leads are not pulled, read or checked again |
| 2 | | The brief as returned: Falls City and Great Lakes read "Reply received December 1, 2026. Ready for the numbers". Then the first entry of the queue: Falls City's numbers block (as of December 2, 2026; DSCR 2.57x, global 2.25x) and the structure, with one question |
| 3 | "Approve the structure." / "Draft it." | The approval in one line and one question; then the memo, dated "Pre-screen of December 2, 2026", the request "on November 30, 2026", the four closing items, then one line, the server's: `Next in your queue: Great Lakes Print & Packaging, Inc., the numbers. Say "Next".` |
| 4 | "Next." | The queue is read again: Great Lakes's numbers block (DSCR 1.32x, global 1.25x) and the structure; then "Approve the structure.", "Draft it." as above. Its memo says the second owner's PFS "arrived on December 1, 2026"; after its four closing items: "Nothing waits for you now." No line on IDP's own rules in any reply on Great Lakes |
| end | "Show my leads." | The brief: two leads wait on the borrower, three memos are drafted. Then "Nothing waits for you now." |

### Day 3 of the three-day story: the flags (0.13.0)

Stage 3 (change request of Dec 10, 2026). `/reset-opportunities day-3 confirm` sets up the five leads at the end
of a correct day 2 (the memos of Riverbend, Falls City and Great Lakes drafted; the requests to Maumee Valley and
Allegheny Sign of November 30, 2026 unanswered), Monday, December 7, 2026 as the service's today, and Allegheny
Sign's reply of December 4 in the mailbox, not collected. The end of day 2 is stored on the service like the end
of day 1; where the service has stored neither, the first confirm plays both days, and the texts say so.

| Step | The RM types | Claude answers with |
|---|---|---|
| start | "Show my leads." | The brief: Maumee Valley first ("No reply for 7 days. PFS reaches 90 days on December 20, 2026. Reminder drafted"), three memos, Allegheny Sign on "Mail waiting". Then the server's line on the waiting mail, though the queue has an entry |
| 1 | "Process the unread mail from my leads." | One line that the mail of 1 lead is being processed, then the progress lines to "1 of 1 lead processed: …". The other four leads are not touched; the reply's attachment is a copy of the Form 1120-S on file, so IDP reads nothing again |
| 2 | | The brief, then the queue's first entry: Allegheny Sign's second request as returned (it says what arrived and what is still missing). "Send it." |
| 3 | | Maumee Valley's reminder as returned, with the paragraph on the personal financial statement. "Send it."; then "Nothing waits for you now." |
| end | "Show my leads." | The brief: "Second request sent December 7, 2026; no reply yet", "Reminder sent December 7, 2026; no reply yet", three memos. Then "Nothing waits for you now." |

The reminder, the second request and the sentence on the statement are the server's, offered in a sitting only; the
model never says on its own that a borrower is late or that a statement is about to expire.

### The proactive demo, day 1: the assistant speaks first (0.14.0; when a notice reaches the RM: 0.15.0; how the day's chat opens: 0.16.0; the follow-ups: 0.17.0; how the day reads: 0.18.0)

Change requests of Dec 10, 2026, stage 1, of Dec 11, 2026 (how the day's chat opens), of Dec 13, 2026 (when a
notice reaches the RM), of Dec 13, 2026, stage 2 (the follow-ups: a call, a rule on reminders) and of Dec 14, 2026 (how
the day reads). `/reset-opportunities proactive-1 confirm` sets up Monday, December 7, 2026:
Riverbend's two e-mails and Allegheny Sign's reply read before the RM came in, four requests on record, no mail
waiting. Run the reset in a chat of the desktop app: that chat then shows a card that opens the day's chat.

| Step | The RM types | Claude answers with |
|---|---|---|
| 1 | nothing, and presses one card | The plugin submits "Open the day: Monday, December 7, 2026" in the chat of the reset; that chat shows a card; pressed, it starts the day's chat with the task "Morning brief": the greeting, the brief, and `Start with Riverbend Roofing Systems, Inc.: the full package is in and read. Say "Start".` |
| 2 | "Start." … "Draft it." | Riverbend from its document questions to its memo, as on day 1. After each answer Claude stays on the lead in hand while it has an entry in the queue |
| 3 | nothing | About 20 seconds later the plugin submits "Check in": one line, Falls City sent a reply |
| 4 | "Go ahead." / "Approve the structure." | The run on one lead, one line on Falls City in the place of the brief, its numbers and structure; then the line that the structure is approved, `I am drafting the memo for Falls City Catering Company, Inc. in the background.` and Allegheny Sign's second request |
| 5 | "Approve the structure." | Allegheny Sign's second request, and under it a call proposed: a reason, an agenda, an invite |
| 6 | "Set up the call.", then the time | The call is on record. The second request is not sent |
| 7 | "Send it." | Great Lakes' reminder is sent. Then the question whether such reminders may go without asking |
| 8 | "Yes." | The rule is stored. The service sends Maumee Valley's reminder under it and says so in one line |
| 9 | nothing, or the RM's next answer | When the memo is ready: one line and its two links. While a question waits for the RM's word they come in the reply to the RM's next answer (never in the reply to "Set up the call."); if the RM types nothing for a minute, or the queue is empty, by themselves. With the queue empty, the closing summary follows |
| 10 | "Show my leads." | The brief of the end of the day, and the summary again |

Under the rule the service sends reminders only, never a first request, a second request or an invite. Claude never
sends a message the RM has not approved in the chat. The day of stage 1 stays reachable in the same sitting: "Send
it." on the second request, and "No." to the question on reminders.

**The follow-ups (0.17.0).** The call proposal is four texts of the service beside the second request
(`borrower_request` `call_proposal`): Claude pastes them and asks one question. "Set up the call." gets the time
question and no tool call; the RM's free words ("tomorrow at 10") are read into a date and a time against the
service's today and recorded with `record_call`, and the service's line shows the reading. The rule question is an
entry of the service's queue (kind `rule`), offered once a reminder was sent by hand; on a plain yes Claude calls
`reminder_rule` with the leads whose reminders are offered and that the RM has not held in this chat, and the
service sends those reminders itself. The plugin submits nothing new for any of it. The three new questions are
questions for the timer: while one is open a notice waits for the RM's answer or for `idle_seconds`.

**How the day reads (0.18.0).** A link stands behind a word, never as a bare address. After "Go ahead." one line on the
lead stands in the place of the brief, which the RM has seen. Above each message a line says why the lead is up. Under
each question the last line gives the words that answer it (`Say "Send it" or "Not now".`); it narrows nothing, and
"ok" and "yes" are read as before. The reply to an approval begins with the line that the structure is approved, in
every sitting. These lines are the service's, pasted as returned; all but the last exist in this sitting only. A reply
that ends with such a hint leaves a question open, so a notice waits after it as after any question.

**What the plugin submits.** Two prompts, "Open the day" and "Check in", as the RM's own words would stand (no
frame around them; the transcript still names the plugin as their sender). Only in the desktop app (the engine's
environment says `CLAUDE_CODE_ENTRYPOINT=claude-desktop`, whether the chat is on screen or not; never at the prompt
of a terminal) and only in this sitting. "Open the day: Monday, December 7, 2026": once for a reset, in the chat of
the reset, under the result of `/reset-opportunities proactive-1 confirm` when the service has answered that the
reset is done; not after the listing, a confirm that only starts a build, a refusal, another sitting or the plain
reset. "Check in": in the chat the opening was last given in, once for a notice, never while a reply is being
written. While a question of Claude's is open in that chat, the plugin waits: the notice is written with the reply to
the RM's answer, or, if the RM types nothing for a minute, by a "Check in". A day's chat that is not on screen gets
its "Check in" all the same. A timer asks `GET /api/v1/proactive` every 4 seconds in the day's chat and every 20
elsewhere; under `claude -p` and in the terminal it asks nothing. There a person or a script types "Morning brief"
and "Check in" and gets the same replies.

**How the day's chat opens (0.16.0).** The plugin submits "Morning brief" in no chat. The desktop app starts a chat's
Claude Code process with the chat's first message, so a chat nobody has typed in has no plugin running in it, and
nothing could open it from inside. The chat of the reset plays the part the chat of the day before plays on later
days: on the plugin's "Open the day" the pipeline skill starts a new chat with the app's own tool (`start_session`:
title `Monday, December 7, 2026`, task `Morning brief`, a fixed background of two sentences, no worktree). The app
starts a chat by itself only on words the user typed, so for the plugin's prompt it refuses the first call and
shows a card on the second; the RM presses it, and the opening is written in the new chat with nobody typing there.
One refused call above the card is not a failure. "Open the day" typed by the RM in any chat of the app starts
the day's chat at once, with no card. That chat is the day's chat by the rule that stands: the opening was last
given there, so "Check in" comes there and never in the chat of the reset. When the app starts a turn in the chat
of the reset because the day's chat has ended one, the reply is one line (`The morning brief is in the day's chat.`,
later `The day goes on in the day's chat.`). In a host with no tool that starts a chat (the terminal, `claude -p`)
"Open the day" gets `Open a new chat and type "Morning brief".`, and "Morning brief" typed by hand opens the day in
any chat, as before. A chat started from the card is usually not on screen when its first notice is due, which is
what part 1 of the request of Dec 13 is for.

**When a notice speaks (0.15.0).** Only at a break: a chat with no question open, or one in which the RM has typed
nothing for `idle_seconds` (the service's setting of the sitting, 60; the plugin reads it with the timer's request).

| In the day's chat | What happens to a notice that waits |
|---|---|
| No question is open | The plugin submits "Check in" as soon as the chat is idle |
| A question is open, and the RM answers it | The reply to that answer carries the notice (the skill's read after an answer, `pipeline_brief` with `with_notices`); the plugin's next look finds none |
| A question is open, and the RM types nothing | The plugin submits "Check in" `idle_seconds` after the end of the last reply; the question stays open |

How the plugin knows that a question is open: from every result of the server's tools in the chat it keeps the lines
after which nothing is asked (each closing line, of a result and of each entry of the queue; the first-step line; the
last line of a closing summary; the line of each notice). When a reply to a line of the RM ends, it compares the
reply's last line that says something with them: one of those lines, no question is open; anything else, a question
is open until the RM's next line. It errs toward waiting. A "Check in" changes nothing in this, whoever sent it and
in whatever case of letters, and neither does a turn that a report or no text started. The idle time counts from the
end of the last reply in the chat, whatever started it; a turn in which nothing was written does not count. The
plugin cannot take back a prompt it has submitted: when the RM's answer and its "Check in" start in the same second,
the "Check in" gets the closing line of that moment as a reply of its own. A chat whose engine was restarted has
forgotten the open question and the notices it submitted for, as in 0.14.0.

**A script that must stay silent.** Set `PRESCREEN_PROMPTS=off` in the environment of every scripted run, wherever
it is started: the plugin then submits nothing in any host, neither "Check in" nor "Open the day" after a reset.
`claude -p` started from an ordinary shell says `sdk-cli` and would get no prompt of the plugin anyway; one started
from a shell of the desktop app (its terminal, or a chat's own command) inherits the app's `claude-desktop` and would
look like the app, and nothing on screen tells the two apart. The skill's part (a notice with the RM's answer) holds
under the switch all the same.

**To confirm in the desktop app.** Three things rest on the app and were not seen by us; one sitting shows them.

| What to watch | Where on the sheets | If it does not hold |
|---|---|---|
| After the reset the chat of the reset shows the card and one line, `Press the card to open the day's chat: Monday, December 7, 2026.` A refused call above the card is expected | Dec 11, step 1 | A bold title or a sentence of the model above the card is the app's own instruction to every model before it starts a chat, which a skill cannot reliably overrule: to be accepted as the app's, like the box under a reply |
| "Check in" comes in the day's chat that the card started, while that chat is not on screen | Dec 11, step 3; Dec 13, run 2b | The host test has to change: tell us what `CLAUDE_CODE_ENTRYPOINT` is in that chat |
| Between "Approve the structure." on Falls City and the ready line, no reply appears that nobody asked for | Dec 13, run 1, "No reply to the drafter" | The engine gives a plugin no further way to stop it (the request of Dec 13, 2.3) |

Decided and not to be checked: one refused call before the card is not a failure; the server is told which notices
a reply carries before the reply is written; run 2 of Dec 13 is not played on 0.14.0, since the host test no longer
reads whether the chat is on screen.

**The memo in the background.** The server's queue says `mode: "background"`; `memo_parts` with `background: true`
starts the draft on the server, and the hook starts the agent `prescreen:memo-drafter` in this chat. Its end makes no
turn in the chat: since 0.15.0 the hook takes the drafter's report at `agent.report`, whatever its end, which the
engine documents as "the parent gets no notice" (on 0.14.0 the desktop app started a turn on the report, and the
model answered it). Not seen in the app by us: outside it the drafter's end starts no turn with or without the hook,
so the app is where this has to be confirmed. Should a report start a turn after all, the hook does not take it
for a line of the RM, and the skill tells the model to write nothing about it. The RM hears of the memo by the
notice alone. If it stops without a memo, or cannot start, the hook tells the server at once and the RM gets the
server's line; otherwise the server gives up after 10 minutes. A `claude -p` call that starts a draft ends when the
draft has ended. The drafter uses the same tools as the memo in the chat: where a tool is still asked for, allow it
before the day, or the drafter waits.

### The proactive demo, day 2: the second day, a stop, a promise (0.19.0)

Change request of Dec 14, 2026, stage 3. Day 1 ends with two changes, and the RM's "Keep me updated." moves the service to
Wednesday, December 9, 2026. No reset is typed between the days.

Day 1, its end:

| Step | Who speaks first | What happens |
|---|---|---|
| 1 to 8 | | As in the table of day 1 |
| 9 | Claude | The summary of the day, with a third part: when it writes next |
| 10 | The RM | "Keep me updated." The service moves to day 2, and the chat starts the chat of day 2: one line, `The day's chat is open: Wednesday, December 9, 2026.` |

Day 2, the main day:

| Step | Who speaks first | What happens |
|---|---|---|
| 1 | Claude | The chat `Wednesday, December 9, 2026` opens: the greeting, one line on what changed since Monday, the brief, the first-step line |
| 2 | The RM | "Start." Great Lakes: the numbers and the structure. "Approve the structure." "Draft it." The memo, in the chat |
| 3 | The RM | "Next." Maumee Valley: the numbers, and under them the stop line: the rule, the figure, "I suggest we stop." |
| 4 | The RM | "Stop it." The stop is on record. Under it the message to the borrower, for approval. "Send it." |
| 5 | Claude | The question on yesterday's call with Allegheny Sign |
| 6 | The RM | "Nadia's accountant will send the 1040 by Friday." The promise is on record; the summary of the day |

**The move.** `next_day` is called only on the RM's own words, and it answers when the mail that came in between is read, or
after 20 seconds with `status: "running"` (service 0.19.0). Then Claude writes one line ("I am moving on to …"), follows the
run with `batch_status` without its progress lines, and opens the chat when both replies are read. A call that brings no
answer is settled by one read of the brief: the day has moved, or the RM is told to say it again. The
new chat is started as "Open the day" starts one, with the title the service returns. On the RM's typed words the app starts
it with no card (seen for a chat the RM had opened; not yet for a chat that was itself started by another: then the card may
come). While a memo is being drafted or a run is going, and on the last day, the service refuses and Claude pastes its line.

**What the RM alone decides.** The service recommends a stop and Claude shows it with the service's line; Claude never adds
an opinion and never records one but in answer to that question. The message to the borrower always waits for "Send it.",
also under the rule on reminders. A report on a call is the RM's words, with the document and the day Claude read in them;
the service's line shows the reading. The guard holds all three calls, and the move, to a reply to a line of the RM.

**Day 2 alone, for tests:** `/reset-opportunities proactive-2` lists what it sets up, with `confirm` it sets the five leads as
the main day 1 and the move leave them. Never used in a demo. Its first confirm on a service builds that start and takes some
minutes; the move of a live day 1 uses the reads stored with it, so build it once after a deployment (the service's
`docs/DEPLOY.md`). Until then the listing of `proactive-1` says that the move will wait for IDP.

**To confirm in the desktop app.** Whether the chat of day 2 starts with no card from the chat of day 1; how two levels of
nesting read in the sidebar; that nothing is submitted on the main day 2 in either chat; and everything that is the model's
reading: the order of the lines, "By when?", the line that has the words and something more.

### The proactive demo, day 3: a reminder sent while the RM was away, the week (0.21.0)

Change request of Dec 17, 2026, stage 4. Day 2 is that of stage 3 with four changes: the brief's rows after a memo name the
next step (who decides, and the meeting transcript); the promise line names the reminder in advance; "Done today" follows the
order of the work; the summary ends with `Say "Keep me updated".` Day 1 gets the first and the third. Then day 3:

| Step | Who speaks first | What happens |
|---|---|---|
| 1 | The RM | At the end of day 2: "Keep me updated." The service moves to day 3, and in the move sends Allegheny Sign the reminder of the promise under the RM's rule. The chat of day 2 starts the chat of day 3 |
| 2 | Claude | The chat `Monday, December 14, 2026` opens: the greeting, the since line, the brief, the summary of the week |

No e-mail comes in between the days, no reset is typed, and on the main day 3 the RM types nothing.

**Only the day's chat moves the day.** The plugin passes the chat's id with `next_day`, as it does with the opening, and the
service moves the day only for the chat the opening of the current day was last given in. Any other chat gets the service's
line: `The day goes on in the day's chat.`, or, where the opening of the current day was not given yet (under `claude -p`
until a new chat asks for it), `Open a new chat and type "Morning brief".` So "Keep me updated." typed again in the chat of
day 1 no longer moves day 2 on. A chat becomes the day's chat by "Morning brief".

**The reminder.** A document promised on a call that has not come by its day gets a reminder: the service offers it as it
offers any message, and under the RM's rule it sends it by itself when the day moves on. Claude sends none; the since line
of the opening says what was sent, and "Show me what you sent." shows the message on record (the leads are in
`since_sent[]` of the opening's result). Without the rule the reminder waits for the RM like any other message. The move to
day 3 has no mail to read, so `next_day` answers at once, with no `status`.

**Day 3 alone, for tests:** `/reset-opportunities proactive-3` lists what it sets up, with `confirm` it sets the five leads as
the main days 1 and 2 and the two moves leave them, the reminder sent. Never used in a demo. Its first confirm on a service
builds that start from the stored start of `proactive-2` (which is built first where it is not stored); in the desktop app
the chat of the reset then opens the day's chat by a card.

**To confirm in the desktop app.** Whether the chat of day 3 starts with no card from the chat of day 2, which was itself
started by another chat; how three levels of nesting read in the sidebar; that no "Check in" is submitted on day 3; and what
is the model's reading: "Show me what you sent." after a since line, and "Make it Wednesday." with no lead named.

"Next" holds in a chat where a brief was pasted, also after a brief the RM asked for with "Show my leads":
it reads the queue again and takes its first entry the RM has not declined (after a closing line that names an
entry, that one). Said while a question is open (it ends the last reply) it passes that entry over for this
chat and records nothing. The dates in the two memos are the service's sentences (`memo_parts`), pasted as
returned.

**The closing line (0.12.0).** A finished reply of the pipeline flow ends with a question to the RM or with
one line of the server on what is next (`next_line`): after a brief the RM asked for, after the four closing
items of a memo, and after an answer, a run or a "Next" that finds the queue empty. Where the queue's next
entry follows in the same reply, its question ends the reply and no line is added. The per-lead runs
("Start a pre-screen for …") end as before.

- One question at a time: 3a, then 3b, then the approval. One instruction may settle the items it names:
  "All six match" confirms six figures.
- **Seeing the page.** A figure is confirmed only after the RM saw its page. Claude gives `review_link`
  with the RM as actor, so the page has its buttons. The RM may press the button there or type the answer
  in chat; when the RM says it is done, Claude reads the state again and records only what is still open
  (the guard refuses a target the server is no longer asking about).
- **Nothing beyond the step.** Claude says what each step lists and adds no observation of its own; the
  memo step reviews nothing again and stops only for a missing input or a sentence it cannot write
  truthfully.

## What does not depend on the model

| Piece | Where | What it fixes |
|---|---|---|
| Steps, stage, what needs the RM | the service (`workbench_view`) | Which step the deal is on, which document questions are open, which figures need the RM's eyes (on a hand-written PFS the six of a fixed list; elsewhere hand-written or under 0.95 confidence, in use) and what IDP held back: computed by the server |
| Decision guard | this plugin | A `record_decision` from the model is refused unless its target and option are ones the server offers now and a confirmed figure equals the one on record; the actor is always "Your name (RM)"; `force_new` is refused. Since 0.17.0 a call (`record_call`) and the rule on reminders (`reminder_rule`) are recorded under that name too, and the rule is stored or taken back only in a reply to a line of the RM: not in a reply to the plugin's "Check in", to a report of an agent or a task, or to a prompt the engine stamps as another plugin's, a schedule's or a peer session's |
| The call and the rule on reminders | the service (`record_call`, `reminder_rule`) | When a call is proposed and its texts; that no message is offered while a call is on record; when the rule question is asked, and that it is asked once; which messages go under the rule (reminders the call names, with the service's own text) and that the service sends them, never the model |
| Server-side gates | the service | The structure can be approved only once the review is clear and the numbers were presented; an IDP rule is acknowledged only with a reason |
| The brief, its queue, the progress lines, the closing line | the service (`batch_status`, `pipeline_brief`) | One state per lead from a fixed list of twelve, the row order, the counts, the words: the same on every run. The closing line (`next_line`, 0.12.0) is one of three texts, by the first state that holds: the line on the waiting mail (first since 0.13.0), the line of the queue's first entry, "Nothing waits for you now."; in any other state the result carries none and the model adds none. The progress line counts the leads at each step of the work (waiting for the pull, mail being pulled, documents being sorted, being sent to IDP, being read by IDP with the number of documents, checks and numbers running), from what the service holds at that moment |
| `policy_fit`, `memo_parts` | the service | The rule tests, the rate walk, the structure line with the lien position, the numbers block of step 4 (`markdown.step_4_numbers`) and memo sections 3, 6, 7 and 8 are computed, not composed |
| Review page | the service, opened by `review_link` | Each questioned document page by page under its question, each figure outlined on its page, with the buttons, in a browser, no account |

Still written by the model: the chat text around the server's blocks (not the numbers block of step 4, which is pasted as returned), and memo sections 1, 2, 4, 5 and 9 (with fixed sentences for the
RM's decisions and the ask). `draft_memo` reports `unsourced_figures` for those.

**This version (0.6.0) needs the service at 0.7.0** (the request to the borrower, `borrower_request` and
`send_borrower_request`; no structure and no memo while a rule is not met; several guarantors). From 0.5.0
on it needs the numbers block of step 4 (`policy_fit` `markdown.step_4_numbers`, service 0.6.0). Deploy the
service first, then update the plugin. Against a service at 0.6.0 Riverbend runs as before; step R is not
there (`borrower_request` is not a tool).

0.6.1 (skill text only): when `policy_fit` is asked before IDP has read the documents (`basis` null,
`structure_pending`), step 4 says the documents are still being read and waits for the read instead of
pasting a block of "not available". A service without `structure_pending` is unaffected.

0.6.2 (guard only): before it records a request as sent, the guard reads the offered request back from the
service; a read that fails once is tried again after a second (on the VM a single failed read refused an
approved request, Dec 1, 2026). Two failures still refuse, and nothing is recorded.

0.7.0 (Dec 2, 2026): **`/reset-opportunities`** puts every opportunity on the service back to "mail
waiting", with nothing pulled (as Riverbend starts), for every RM. Any RM whose plugin holds the service token can
run it; the service also needs `DEMO_RESET_ENABLED=true`. Typed bare, it lists the leads and their states and
says what goes (every RM's pulled documents, decisions, requests to the borrowers and memos; a released demo
reply is taken out of the mailbox); `/reset-opportunities confirm` does it, recorded under "Your name (RM)".
Nothing is pulled or read by IDP until an RM pulls a lead's mail ("Pull in what they sent"), so a reset
creates no IDP Application. The plugin's own code sends it (`POST /api/v1/admin/opportunities/reset` with the
plugin's token), not the model: there is no MCP tool for it, and a run that another plugin, a schedule or
another session starts is refused. Nothing is reset while a lead has a collection or an IDP read running. The
name is not `/reset` because Claude Code already uses `/reset` as an alias of `/clear` (it would empty the
chat instead). Needs the service at 0.7.1 (the route); against 0.7.0 the command answers that the service is
older and resets nothing.

0.7.1 (Dec 3, 2026, wording only): `/reset-opportunities` says the leads are back to "mail waiting", nothing
pulled, matching the service's reset of every lead (service 0.7.1 as rebuilt on Dec 3).

0.8.0 (Dec 7, 2026, skill text only; change request of Dec 5, 2026): after "Send it" the chat says sent, to
whom, when, and nothing else: not how the service delivers mail, not what the borrower might answer, not what to
type next, nothing about another lead (service 0.8.0 also leaves the delivery state out of the tool results).
The requested rate is written with two decimals, "8.10%", from `request.rate_text` (service 0.8.0), in the
opening line of step 1 and in memo sections 1 and 9; against an older service, `request.rate_pct` written that way.

0.8.1 (Dec 7, 2026, skill text only; from the chat runs of Dec 7 against the Dec 5 sheets): step 1 names the
owners with their shares and, while nothing has been pulled, asks one question: pull in what they sent? After a
pull the chat names the open checklist items and, when nothing waits for the RM, offers the request the server
offers. The approval of the structure is one line without its figures. Memo section 1 reads "8.10% fixed";
section 5 gives each existing loan its lender, type, balance and monthly payment.

0.21.0 (Dec 18, 2026; change request of Dec 17, 2026, the proactive demo, stage 4, day 3; **ships together with the service at 0.20.0**: the plugin before it on that service could not move the day, since it passes no chat id with `next_day`; this plugin on an older service has no day 3). (1) The hooks module: `next_day` carries the id of the chat it is called in, set after the checks of the RM's own word and whatever the model passed (where the engine gives no id, none is sent and the service decides); `/reset-opportunities proactive-3` and its confirm, with texts of its own and the card that opens the day's chat; the text of a build names each played day of the proactive demo by its number; the command's description, its hint and the listing of the plain reset name `proactive-3` beside `proactive-2`, both as starts for tests. (2) The pipeline skill: a reminder under the RM's rule is the server's send, in the call that stores the rule or when the day moves on; "Show me what you sent" also for the leads of `since_sent[]`; the refusal `not_the_days_chat`; a day said again with no lead named; a move that brings no mail answers with no `status`. (3) The pre-screen skill: the server offers a reminder also when a document promised on a call has not come by its date; `proactive-3` under "Resetting the leads". The guard does not change, and nothing new is submitted.

0.20.2 (Dec 18, 2026; with the service at 0.19.2, in either order). The pre-screen skill no longer says that "the one too many" has to be taken out in IDP when more loans were read than the service counts: it repeats the service's `reason` (compare the two; no loan of the schedule is taken out), and it passes on that amounts are typed in IDP without a thousands separator.

0.20.1 (Dec 18, 2026; with the service at 0.19.1, in either order). The pre-screen skill says what the service's `reason` says ends the hold on a lost loan: added in IDP, or, where the read has no field for the loan (`clears_by: "new_read"`), a new read after IDP's template got more loans. Before, it always sent the RM to IDP.

0.20.0 (Dec 17, 2026; change request of Dec 17, 2026, after the check of stage 3; **ships together with the service at 0.19.0**: a plugin before it would take `status: "running"` of `next_day` for a finished move; this plugin on an older service behaves as 0.19.0 did). (1) The pipeline skill, "Keep me updated": a move whose mail is still being read (step 4), a call that brings no answer (step 5), and the same words again after an unfinished move, which read the brief before they move anything. (2) A debt schedule with another number of loans than were read (`loan_count_differs`): the pre-screen skill names the two counts and offers no way to go on; in the queue the entry counts as passed over once shown, and the reply ends with the next entry's closing line. (3) The texts of `/reset-opportunities` say that a build plays on the leads of every RM; a failed build is shown with its whole reason (it was cut at 200 characters) and with what became of the leads. (4) The guard is unchanged. (5) Not run by us: a chat with a model in it, so the lines of (1) and (2) are to be seen in the app.

0.19.0 (Dec 16, 2026; change request of Dec 14, 2026, the proactive demo, stage 3, day 2; **ships together with the service at 0.18.0**, the plugin first: a plugin before it on that service would meet two kinds of queue entry it does not know). (1) The pipeline skill: the block "Keep me updated"; the since line in "Morning brief"; the entries `stop` and `call_followup`; the stop message under the `request` entry; what Claude never does on its own; the replies that make no read; what was done, also with a notice; the server's texts in rule 1 and two lines of Claude's own with fixed words; ten error rows. The pre-screen skill: hard rule 1, step 4, step R, the resets. (2) The guard: `next_day`, `stop_opportunity` and `record_call_outcome` under the RM's name, refused inside an agent and in a turn known not to answer a line of the RM, as the rule on reminders is; a guard that breaks lets none of them through. (3) The hook submits nothing new. `/reset-opportunities proactive-2`, with texts of its own; after its confirm "Open the day: Wednesday, December 9, 2026" in the chat of the reset. The listing of `proactive-1` says when the replies of the next day are not read on the service yet. (4) The list of lines after which nothing is asked is unchanged; tests hold that the question on a call, the stop's hint line and the line of a refused move leave a question open, and that the last line of a summary does not, in both its forms. (5) Not run by us: a day with a model in the chat (the CLI's sign-in had expired) and the chat that starts a chat. The service's side is walked by `scripts/acceptance_proactive3_local.py` and its tests.

0.18.0 (Dec 16, 2026; change request of Dec 14, 2026, after the run of stage 2; skill text only, **goes with the service at 0.17.0**: against an older service no result has the new lines and every reply is as before, but for (2) and (3)). (1) Four lines of the server, pasted as returned: `approved_line` first in the reply to an approval (the pre-screen skill, step 5), `lead_line` in the place of the brief (the pipeline skill, section 2), `context_line` above a message and `hint_line` under a question (section 3, step R, the policy-fit skill). Where none is returned the model writes none, but for the approval, which it then says itself. (2) Nothing of the model's own between tool calls: the rule now names the moments where such lines were seen (the state read again before recording, the read for the closing line) and says that what the read showed is not written either. (3) Hard rule 11 of the pre-screen skill: a link is never written bare. (4) The hook and the guard are unchanged; a test holds that a hint line never joins the lines after which nothing is asked. (5) Not run by us: the day with a model in the chat, so (2), (3) and the order of the lines in a reply are to be seen in the app. The service's side is walked by `scripts/acceptance_proactive2_local.py` and its tests. Why (2) rests on wording, and what might be tried in code: section 24 of the contract.

0.17.0 (Dec 14, 2026; change request of Dec 13, 2026, the proactive demo, stage 2, the follow-ups; **ships together with the service at 0.16.0**: against an older service nothing of it shows, and every message is shown and sent as before, so release the plugin first and deploy the service after it; a plugin before 0.17.0 on the service at 0.16.0 would meet a queue entry of a kind it does not know). (1) The pipeline skill: the `request` entry with a call proposal ("Set up the call", the time, the time said again), a new entry kind `rule` (only a plain yes, `send_for`, what "held" means, the rule given unasked and taken back, "Show me what you sent"), "Send them all", the replies that make no read, the server's texts in rule 1, eight error rows. The pre-screen skill: its first paragraph, hard rules 1 and 10, step R. (2) The guard: `record_call` and `reminder_rule` under the RM's name; `accept` and `withdraw` of the rule only in a reply to a line of the RM (what the hook knows not to be one: its own "Check in", a report, a prompt the engine stamps as not a person's). A line the desktop app hands in from another chat as an ordinary turn the hook cannot tell from the RM's typing: that stays with the model. (3) The hook submits nothing new, and its list of lines after which nothing is asked is unchanged: the time question and the rule question leave a question open. (4) Not run by us: the model's reading of the RM's free words into a date and a time, its handling of the unclear answers (2.1a) and of a relayed line, and the day in the desktop app; the service's side is walked by `scripts/acceptance_proactive2_local.py` and its tests.

0.16.0 (Dec 14, 2026; change request of Dec 11, 2026, how the day's chat opens; **the service is unchanged: 0.15.0**; built after 0.15.0, though the request of Dec 13 was written on top of this one: the two meet in the one test that tells the desktop app from other hosts). (1) Part 2: the hook submits "Morning brief" in no chat. (2) Part 1: after `/reset-opportunities proactive-1 confirm` has reset, in the desktop app, the hook submits `Open the day: <date>` in the chat of the reset, with the date of the reset's result; the reset's result and its note to the model are unchanged; nothing is submitted after a listing, a build, a refusal, `day-1` to `day-3` or the plain reset, in the terminal, under `claude -p` or with `PRESCREEN_PROMPTS=off`. (3) The pipeline skill: the block "Open the day" and its name in the description; the pre-screen skill: one sentence on the reset. (4) The guard is unchanged. Checked on the engine 2.1.345 driven over stream-json with the real hook: with the app's entrypoint the reset's result was followed by one turn on "Open the day: Monday, December 7, 2026"; under `sdk-cli` and with the off-switch by none. Not run by us: the card, the started chat and the lines in the chat of the reset, which are the app's tool and the model's reading of the skill.

0.15.0 (Dec 14, 2026; change request of Dec 13, 2026, when a notice reaches the RM; **needs the service at 0.15.0** for the read after an answer and for `idle_seconds`; against 0.14.0 that read is made plainly, the plugin waits 60 seconds, and a notice comes by "Check in" alone). (1) Part 1: "Check in" reaches the day's chat when it is not on screen. The hook tells the desktop app by the engine's `CLAUDE_CODE_ENTRYPOINT` (`claude-desktop`), not by the surface `desktop`, which the app attaches only while it shows the chat; the opening still waits for a chat on screen. `PRESCREEN_PROMPTS=off` keeps a script silent that inherits the app's environment. (2) Part 2: the hook takes the report of a memo drafter at `agent.report`, so its end starts no turn and no reply. (3) Part 3: while a question is open the hook waits `idle_seconds` after the last reply; the pipeline skill makes its read after an answer and after "Next" with `with_notices` and writes the notices into that reply ("A notice with an answer"), tells the server before it writes the reply, and writes nothing about a drafter's report; the pre-screen skill says where the notices stand at steps 3, 5 and R; a new error row. (4) The guard and the reset command are unchanged. **Requires Claude Code 2.1.345 or later (decided Dec 14, 2026): the module names the event `agent.report`, which 2.1.310 does not know; it refuses the whole hooks module there, the guard and `/reset-opportunities` with it. The versions between were not checked. 0.14.0 is the last plugin for 2.1.310.** Not seen in the desktop app itself by us. Parts 1 and 3 of the hook were checked on the engine 2.1.345 driven over stream-json as a host drives it, with the app's entrypoint and no surface attached: with a question open and `idle_seconds` 8 the "Check in" was answered 8.0 seconds after the end of the reply, once; under `sdk-cli` and with `PRESCREEN_PROMPTS=off` nothing was submitted and the service was not asked. Part 2 is not confirmed: there the drafter's end starts no turn with or without the hook (the hook fires, and the host's task notice loses the report's text), so only a run in the app can show that the extra reply is gone.

0.14.0 (Dec 11, 2026; change request of Dec 10, 2026, the proactive demo, stage 1; **needs the service at 0.14.0**, deployed first). (1) `/reset-opportunities proactive-1 [confirm]`, with texts of its own in the listing, the result and the note to the model; the command's description and hint, and the listing of the plain reset, name it. (2) The hook submits "Morning brief" and "Check in" by itself in the desktop app, in this sitting only; it puts the chat's id on the opening call. (3) A memo in the background: the hook starts the agent `memo-drafter` and tells the server when it stops short. (4) The pipeline skill: "Morning brief", "Start", the lead in hand, "Check in" and "Go ahead", the `memo` entry by its `mode`, the closing summary in the place of the closing line, two error rows. The lead in hand holds in every chat that works from the queue and changes no reply on the sheets of days 1 to 3. The pre-screen and memo skills say the same where they meet it. (5) The guard is unchanged. Needs Claude Code 2.1.287 or later, as the guard does; checked on 2.1.310 and 2.1.345. Against a service before 0.14.0 the command says that there is no such sitting, the timer finds nothing, and "Morning brief" is "Show my leads".

0.13.0 (Dec 10, 2026; change request of Dec 10, 2026, stage 3, day 3; **needs the service at 0.13.0**, deployed first). (1) `/reset-opportunities day-3 [confirm]`: the sitting that starts where day 2 ends, with one reply waiting. The listing gives the service's words (`sets_up`); the result reads "5 leads at the end of day 2, 1 of them with mail waiting"; where a build plays two days (`start.plays`) the texts name both. The command's description and hint, and the listing of the plain reset, name `day-3`. (2) The pipeline skill calls a message of the queue what its `kind` says: a request, a reminder, a second request. (3) Step R of the pre-screen skill says when the service offers a reminder and a second request, and that the model never says on its own that a borrower is late or a statement about to expire. (4) The closing line: while a row reads "Mail waiting", the result's line is pasted whatever the queue holds; "Next" after it takes the queue's first entry the RM has not declined. The guard is unchanged: it checks a reminder and a second request against the offered text as it does a request. Against a service before 0.13.0 the command says that `day-3` is not set up there, and no reminder or second request is offered.

0.12.0 (Dec 10, 2026; change request of Dec 10, 2026, after the first run of day 2; skill text, **needs the service at 0.12.0** for part 2, deployed first). (1) The review link at the document questions: step 3a of the pre-screen skill gives `review_link` in a line of its own before its question, so the RM sees the hand-written PFS and the other company's K-1 before deciding; the review page already shows each questioned document page by page under its question, so nothing changed there. Step 3b gives the link again and names only the figures still pending; with none pending it says that the figures are confirmed and goes on. (2) The closing line: the service returns one line on what is next (`next_line`, on `pipeline_brief`, the finished `batch_status` and `process_mail` with no new mail; each entry of `queue[]` carries its own) and the pipeline skill pastes it as the last line of the reply after a brief the RM asked for, after the four closing items of a memo, and after an answer, a run or a "Next" that finds the queue empty. "After a memo … add nothing" and "Do not suggest what to do next" are taken back for these places only. "Next" also works after a brief asked for with "Show my leads" and takes the entry the closing line names. When only entries the RM declined are left, the model says so in one line of its own in the line's place. Against a service before 0.12.0 no result carries the line and the model adds none: those replies end as in 0.11.0. (3) IDP's own rules: the line "`idp_rule.agrees: false` → mention that IDP's own rule disagrees" is gone from step 3. A rule that holds the review is in `review.idp_blocks[]` and is named as before; a rule in `review.idp_covered[]`, an acknowledged rule and a rule that does not block approval in IDP are not mentioned in the chat, at step 3, with the numbers or with the memo. The memo skill says the same where it lists the reasons to stop before a draft; the memo's own text is untouched. The per-lead runs end as before.

0.11.0 (Dec 9, 2026; change request of Dec 8, 2026, stage 2, day 2; **needs the service at 0.11.0**, deployed first). (1) `/reset-opportunities day-2 [confirm]`: the sitting that starts where day 1 ends, with two replies waiting. The listing gives the service's own words for what it sets up (`sets_up`) in place of "mail waiting, nothing pulled"; the result reads "5 leads at the end of day 1, 2 of them with mail waiting", names "its reply is in the mailbox" for the two leads only, and the note to the model says the leads stand where day 1 left them. Where the service has not stored the end of day 1 yet, the listing says how long building it takes, the first confirm starts the build and says that nothing was reset yet (the service answers 202), and a reset or a run in the meantime is refused in plain words (`sitting_preparing`). The command's description and hint name `day-2`; day 1 and the plain reset read as before. (2) The pipeline skill, step 3: "Next" reads the queue again and takes its first entry, after a memo or while a question is open (then it passes the entry over and records nothing). (3) The pre-screen skill, "Resetting the leads", names `day-2` beside `day-1`. The brief's new words ("Reply received December 1, 2026. Ready for the numbers") and the dates in the memos are the service's text and need no skill text. Against a service before 0.11.0 the command says that `day-2` is not set up there.

0.10.0 (Dec 9, 2026, skill text only; change request of Dec 8, 2026, after the first run of day 1; **needs the service at 0.10.0**). (1) The pipeline skill writes the server's progress line each time it differs from the last one written, not only when a lead came through, and calls `batch_status` with the `done` count and the `line_no` it saw last; while the run is going it writes nothing else, and no line of its own about the wait. (2) One sentence in the pipeline skill (rule 5), the pre-screen skill (hard rule 9) and the memo skill ("Render and hand over"): between tool calls the model writes nothing about which skill or tool it loads or calls, or about what it is reading, fetching or recording. What a step or a rule tells it to say stays. A sentence lowers the chance of such a line and does not close it. (3) The memo skill reads the fields with `get_operation` and `fields: "compact"` (reference, value, evidence, the received file, the pages or cells; under 60,000 characters on every demo lead) in place of `include_fields: true` (208,000 to 314,000 characters, which the client refused and the model then read with a script through the shell). Against a service before 0.10.0 the two skills fall back to `done` alone and to `include_fields: true`.

## 1. Install in Claude Code

**Claude Code 2.1.345 or later (since 0.15.0).** The hooks module names the event `agent.report`, and an engine
that does not know an event refuses the whole module: the skills and the server's tools still load, but the guard
on decisions and `/reset-opportunities` are not there, and nothing on screen says so. 2.1.310 is such an engine;
the versions between the two were not checked. Check both engines an RM uses: `claude --version` for the CLI, and
the desktop app's own (it comes with the app; update the app). The sign that the module did not load: typing
`/reset-opportunities` lists no such command. Plugin 0.14.0 is the last that loads on 2.1.310.

This repository is its own marketplace (`.claude-plugin/marketplace.json`, named `menelaus`). In Claude
Code, at the prompt of a terminal session:

```
/plugin install prescreen --marketplace <owner>/<repo>
```

Answer `y` to add the marketplace, then pick a scope (user). The same from a shell:

```bash
claude plugin marketplace add <owner>/<repo>
```

```bash
claude plugin install prescreen@menelaus
```

A private repository needs GitHub access on the RM's computer (the account invited to the repository,
signed in with `gh auth login` or a git credential).

Then set the three values: `/plugin` → prescreen → Configure.

| Setting | Value |
|---|---|
| Pre-screen service URL | The default is the VM, `http://74.234.37.28:14543`. No `/mcp` at the end |
| Service token | `PRESCREEN_API_TOKEN` of that service (kept in the OS keychain) |
| Your name (RM) | Recorded as the actor on every decision and printed in the memo |

Restart Claude Code; `/mcp` should show `prescreen` connected. Server side: the service's `docs/DEPLOY.md`.

**Coming from the local install** (`prescreen@menelaus-local`, from a folder): remove it first, then
install from the repository as above.

```bash
claude plugin uninstall prescreen@menelaus-local
```

```bash
claude plugin marketplace remove menelaus-local
```

## 2. Update

To 0.21.0: together with the service at 0.20.0, the plugin first (the older plugin on the new service cannot move the day:
it passes no chat id with `next_day`). The stored start of `proactive-2` is made from other inputs now (its memo rows carry
the next-step sentence), so build it once more after the deployment, then that of `proactive-3` where day 3 is tested alone.
To 0.19.0: the plugin first, then the service to 0.18.0 (the older plugin on the new service would meet entries it does not
know), then build the start of `proactive-2` once.
To 0.18.0: the plugin first, then the service to 0.17.0; in either order nothing breaks.
To 0.17.0: the plugin first, then the service to 0.16.0 (the plugin on an older service shows and sends every
message as before; the older plugin on the new service would meet the rule question, which it does not know).
To 0.15.0 or 0.16.0, in this order: the service to 0.15.0 or later; Claude Code to 2.1.345 or later on each RM's
computer, the CLI and the desktop app (section 1); then the plugin. A push of this repository is the release: each
RM's copy takes the new version at its next marketplace update. With the plugin ahead of the service the read
after an answer is made plainly and a notice comes by "Check in" alone; with the plugin ahead of Claude Code the
hooks module is refused, and the guard and `/reset-opportunities` are gone with nothing on screen saying so.

An installed copy updates only when `version` in `.claude-plugin/plugin.json` changes. **Raise the version
with every change and push it**; then on each RM's computer:

```bash
claude plugin marketplace update menelaus
```

```bash
claude plugin update prescreen@menelaus
```

Restart Claude Code and start a new chat: a session opened before the update keeps the old skills and the
old tool list. The settings survive an update; check them after a reinstall.

The skills call tools by name, so the server must be at least as new as the plugin: deploy the service
first, then push the plugin.

## 3. The demo storyline

One run in a fresh chat, in the Claude Code desktop app. The server starts from the seeded Riverbend lead
with no documents, and the mailbox holds the pack's two e-mails.

1. "Start a pre-screen for Riverbend Roofing." → the lead is found: $285,000, 60 months, 7.85%, equipment
   cost $356,250, contribution $71,250.
2. "Pull in what they sent." → the two e-mails are collected and sorted, then IDP reads the seven documents
   and the ten checks run. 6 accepted, 2 need the RM; ten checks pass. The vendor quote, the insurance
   certificate, a repeated page and a twin are set aside.
3. The RM's checkpoint, in the chat:
   - two document questions: the hand-filled PFS (accept it) and the K-1 on page 8, which names Great Lakes
     Print & Packaging (EIN 38-7036270; leave it out), with the review link where both documents can be
     seen. The RM: "Accept the PFS, leave out the K-1." The read stays as it is;
   - the PFS's six figures (business income $224,500, cash $67,000, mortgage $180,000, auto loans $14,000,
     credit cards $5,000, as of October 30, 2026), with the review link where they are outlined on the
     page. The RM: "All six match."
4. "Run the numbers." → the server's numbers block, pasted as returned: the business cash flow (EBITDA
   $399,596 down to total debt service $114,256, each line with its source), the global cash flow (wages
   $157,000 from Form 1120-S, line 7, 40% of it counted), the eight rules against policy demo-2026.2 (DSCR
   1.76x, global DSCR 1.96x), the current ratio, "Verdict: 8 rules: 7 met, 1 at the limit, no exception."
   and the method notes; then the structure in one line
   ("$285,000 C&I equipment term loan, 60 months at 7.85%; $5,758.33 a month; First lien on the financed
   equipment; blanket lien on business assets, second to Ironbridge Equipment Finance; …").
5. "Approve the structure."
6. "Draft the memo." → Word and PDF links, the ask, the sentence on what was sent ("Nothing has been sent to the borrower." on Riverbend), and one line on sections 7
   and 8. No question before the draft.

"What came in by email?" uses `mailbox_overview`: every recent message, which deal it belongs to by match
terms, and whether it was collected. A value the RM supplies later (for example the borrower's
contribution) is written to the record with `update_opportunity`.

The PFS in the pack is dated October 30, 2026 (since the pack of Nov 28, 2026; it was August 31). The
policy accepts it up to 90 days old: through January 28, 2027.

## 4. Development

Check the mod after a change, on the Claude Code builds the RMs run (the CLI, and the desktop app's own
engine):

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

46 tests of the guard, the reset command and the assistant's own prompts against a stand-in server; no network. They need Claude Code 2.1.345 or later, as the plugin does.

**A local service to develop against**, with the Riverbend mail and an in-process stand-in for IDP, no
`.env`, nothing leaving the machine (from `../microservice`, port 8765, token `local-token`):

```bash
python scripts/run_local.py --reset
```

**Loading a working copy of this folder** while the installed plugin stays as it is:

- Terminal: `claude --plugin-dir <this folder>`.
- Desktop app: `CLAUDE_CODE_PLUGIN_DIRS` = this folder, in the `env` block of `~/.claude/settings.json`;
  restart the app (or set `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` there too, to reload on save).

The working copy overrides the installed plugin for that session and reads its settings from
`pluginConfigs["prescreen"]` in `~/.claude/settings.json`, not from the installed plugin's: there, set
`service_url` to `http://127.0.0.1:8765`, `api_token` to `local-token` and `rm_name`. Keep one
`pluginConfigs` block in the file: JSON keeps only the last of two.

## Other harnesses

The same endpoint works for any MCP client with streamable HTTP and a custom header (Codex CLI, Cursor,
VS Code, Claude Desktop through `mcp-remote`). They don't load skills; the server's `instructions` carry
the rules. Claude Code without the plugin:

```bash
claude mcp add --transport http prescreen http://74.234.37.28:14543/mcp --header "Authorization: Bearer <token>"
```

A host name other than `127.0.0.1`/`localhost`/`prescreen-api` must be in the service's
`MCP_ALLOWED_HOSTS` (the VM has `74.234.37.28:*`). claude.ai custom connectors need HTTPS and are not part
of this deployment. Hosts that draw MCP App views get them from `<service>/mcp/apps`
(`ui://prescreen/documents|checks|numbers`); `/mcp`, the plugin's endpoint, serves none.
