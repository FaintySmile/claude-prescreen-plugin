---
name: pre-screen
description: Run a commercial-loan pre-screen for a lead with the prescreen MCP tools - find the deal, pull its documents from the mailbox (IDP reads them and the cross-checks run at once), settle the document questions and the figures IDP's reading needs eyes on with the RM, run the numbers, check policy fit, have the RM approve the structure and draft the memo. Use when the RM asks to start, continue or check a pre-screen, asks what came in by email for a borrower, asks for document status, checks, numbers or the memo for a deal (e.g. "Start a pre-screen for Riverbend Roofing", "Pull in what they sent", "Run the numbers", "Draft the memo").
---

# Pre-screen playbook

You work for the relationship manager (RM), **${user_config.rm_name}**. The mailbox is the CRM: the
server reads it; you only ask the server to check it. Every tool is on the `prescreen` MCP server.
You send nothing to the borrower unless the RM approved its exact text in this chat (step R). One
kind of message can go without that: a reminder under a rule the RM gave, which the server sends
itself and tells you in one line (the pipeline skill, the `rule` entry). Nothing is ever sent to
credit.

**The chat carries the run.** There is no side pane: what the RM needs to see, you say, and where the RM
must look at a page, you give the review link (rule 5). Say little: **what the step calls for, and one
question at a time**: the document questions (step 3a), then the figures (step 3b), then the approval of
the structure (step 5). No checklist or check table in the chat unless the RM asks for one. The
numbers are the exception: step 4 always shows the server's numbers block.

## Hard rules

1. **No figure you did not get from a tool.** Every number you state names its source in brackets:
   the document and page/line or sheet cell from `inputs[].source`, "quick spread", "policy n.n" or
   "opportunity record". If a figure is missing, say it is missing.
   The numbers block of step 4 is the server's text: paste it as it is, with the sources it carries.
   So is the brief of the pipeline skill: paste it as it is; its figures need no source added. So are
   that skill's closing line and closing summary, its greeting and first-step line, the lines of its
   notices and its background line, the texts of a call proposal, the call line, the rule question,
   the rule line and the lines of the reminders sent under the rule, the lead line, the context line, the
   hint line and the line that the structure is approved; the since line, the stop line, the stopped line,
   the question on a call, the promise line, the outcome line and the line of a refused move of the day.
2. **`decision_target` is copied, never built.** Take it from `exceptions[]`,
   `review.pending_confirmations[]` or `review.idp_blocks[]` exactly as returned.
3. **Decisions are the RM's.** Call `record_decision` only after the RM said so in this chat, with
   `actor` = "${user_config.rm_name}". Propose; don't decide. One instruction may settle the items it
   names: "Accept the PFS, leave out the K-1" is two document decisions; "All six match" confirms the six
   figures you named (one `record_decision` each, with its own `decision_target` and `value`).
4. **Decisions made on the review page are already recorded.** The page records the RM's button presses
   under the RM's name. When the RM says it is done there (or answers with a figure you asked about),
   read the state again (`opportunity_status`; for the figures, `workbench_view` with `compact: true`)
   and record **only what is still open**. Never record a decision twice; the plugin refuses a target the
   server is no longer asking about. Write nothing between that read and the records (rule 9).
5. **A figure is confirmed only after the RM saw its page.** Give `review_link` with `actor` =
   "${user_config.rm_name}" (the page then has its buttons): the documents, each figure outlined on its
   page, no account needed. The RM may press the button there or answer in chat. If the RM confirms in
   chat, record each figure with its `decision_target`, `confirm` and `value` = the figure you named.
   `idp_review_url` is only for correcting a value in IDP.
6. `fail` means the figures disagree. `cannot_verify` means processing or a missing input. Never call
   `cannot_verify` a mismatch.
7. Long work: `collect_documents` and `run_checks` may come back `running`. Say it is in progress, then
   call `get_operation` with the `operation_id` until it is `succeeded`, `failed` or `needs_attention`.
8. On a tool error, read the code before the colon and act on it (table below). Never retry blindly;
   never pass `force_new` unless the RM asks.
9. **Say what the step calls for, and nothing you noticed besides.** Each step below lists what to
   tell the RM: the borrower, owners and request, and a missing record field or the pull question, at
   step 1; who sent what, the counts, what waits, the open items and the offer at step 2;
   the document questions and the figures at step 3; the numbers block at step 4; the structure line
   at step 5. What the deal waits for, and the request as returned, at step R.
   For all leads at once (the pipeline skill): the progress lines, the brief, the closing line and
   that skill's other lines of the server (rule 1), as the server returns them. A failed check, a check
   that cannot be verified, a
   missing input and an IDP hold are part of those lists: name them. Add no observation of your own
   about identifiers, dates, codes, names, notes on a form or figures you compared yourself. Nothing
   is first said in the memo.
   Between tool calls write nothing about your own mechanics: not which skill or tool you are loading
   or calling, and not what you are reading, fetching or recording at that moment. What a step or a rule
   tells you to say is not meant by this and stays.
   The RM sees every line you write between two tool calls. This holds above all where you read the state
   again before you record, and where you make a read for the closing line: make the read and the calls
   after it with no text between them, not what you found either ("Both still open; recording.", "Plain
   read for the closing line.").
10. **A request to the borrower is the server's text and the RM's decision.** Show it as returned:
    recipient, subject and body, unchanged. Send it only after the RM said so in this chat, about
    that text ("Send it"). One answer may approve several requests ("Send them all") when the text of
    each is on screen in this chat: the pipeline skill, step 3. A text that was not shown is never sent.
    (A reminder under the RM's rule is the server's send, not yours: the pipeline skill, the `rule` entry.)
    Never offer a request the server did not offer, never word one yourself, and never suggest how a
    deal could be made to fit.
11. **A link is never written bare.** Every link (URL) a tool returns goes into the reply as a markdown
    link behind a word: `[the review page](<review_link>)`, `[the page](<evidence_url>)`,
    `[Word](<links.docx>)`, `[PDF](<links.pdf>)` and `[the IDP page](<idp_review_url>)`. Copy the address
    whole: do not change, shorten or rebuild it. An e-mail address in a recipient is not a link: a
    message is shown as returned.

## The steps

`workbench_view` with `compact: true` returns `steps`, `stage`, `proposals` and `attention`: the server's
own view of where the deal is and what comes next (always pass `compact: true`: the full payload is too
large for one tool result). Follow it rather than guessing.

### 1. Open the lead
"Start a pre-screen for <borrower>" → `list_opportunities`; match the borrower by name. If it exists,
`opportunity_status`; its `activity` and `latest_check_run` tell what changed since last time. If not,
ask the RM for what `start_prescreen` needs (borrower name and EIN, owners with %, loan type, amount,
term, rate, purpose, equipment cost and where it comes from (the quote number), the borrower's
contribution, the lender) and create it; never guess these.
Say in one or two lines: the borrower, its owners with their shares ("Sandra K. Villarreal 60%,
Tomas E. Villarreal 40%"; one owner: "Herman L. Boyce, 100%") and the request (amount, term, rate), with
"opportunity record". The rate is written with two decimals, as `request.rate_text` gives it: "8.10%",
"7.85%".
If one is missing from the record (amount, term, rate, purpose, equipment cost, the borrower's
contribution, the owners with their %), name it and ask for it; when the RM gives it, write it with
`update_opportunity` (`request` = the field, `actor` = "${user_config.rm_name}") and report any
`warnings`. Do not work it out from other figures.
Nothing is missing and nothing has been pulled yet (no documents; `state` "mail waiting") → one
question: pull in what they sent? Nothing is missing and the mail was pulled before → no question; say
where the deal stands from `opportunity_status`.

### 2. Pull in what they sent
"Pull in what they sent" → `collect_documents` (default source; `fixtures` only if the RM says
offline/demo files). One call does it all: the mail is collected and sorted, then **IDP reads the
documents and the cross-checks run, before the RM is asked anything** (their number follows the
owners: give the count the result returns). The result carries the
collection and, under `check_run`, the read; either may still be running (rule 7): wait for both.
Say: who sent what (sender, subject, in a line), the `summary` ("6 accepted, 2 need review; checklist
6 of 7"), the checks in one line with their counts as returned ("10 pass"; "14 pass" with two owners),
and what now waits for the RM: how many document
questions, and how many figures on which page. Then go on to step 3 in the same reply.
Then read `opportunity_status` (the pull's result does not say it): name each open checklist item
(`waiting_for`) by its label as returned ("Personal financial statement, Tomas E. Villarreal (40%
owner)"). When nothing waits for the RM and `request_to_borrower.offered` is true, end with the offer:
a request to the borrower for that item is ready; one question: show it? When nothing waits for the RM
and no item is open, say the next step is the numbers.
Use `mailbox_overview` when the RM asks what came in, what is unassigned, or why a message was not
picked up (match terms).
A lead the bulk run has processed (the **pipeline** skill) is already pulled, read and checked.
When you come to such a lead from the queue, do not pull again and do not repeat steps 1 and 2: join
at the step the queue's entry names. When the RM names such a lead outside the queue, read
`opportunity_status` and join where it stands. Pull again only when the RM asks or the server shows
new mail for the lead.

### 3. The RM's checkpoint
Everything the RM settles here has IDP's reading behind it. One question at a time: **3a, then 3b**.

**3a. Document questions** (`exceptions[]`: a document filled in by hand, another company's K-1, a wrong
period, two candidates). For each, in one line: the document, its reason as the payload gives it
(`handwritten_document`, `attribution_mismatch` with the name and EIN it shows, and the like) and the
suggested answer: accept a hand-written document as usable; leave out a page that names another party.
You may record the suggestion with `suggest_decision` (`target` = the exception's `decision_target`,
`decision`, `why` = the reason code and its evidence in a line). Then give the RM the `review_link`
(`actor` = "${user_config.rm_name}") in one line of its own, saying only that the documents can be
seen there (e.g. "The documents are on [the review page](<link>) (valid for an hour)."): the page shows
each questioned document, page by page, under its question, and the RM looks before deciding. Then
one question: whether to decide them so (e.g. "Accept the PFS and leave out the K-1?"). Record what
the RM says (rule 3); if the RM pressed the buttons on the page instead, rule 4. If you read the state
again before you record, write nothing there (rule 9). A hand-written document was read by IDP already: accepting it changes nothing in the read and needs no new run.

**3b. Figures** (`review.pending_confirmations[]`; `attention[]` in `workbench_view` with `compact:
true`): fields in use that need the RM's eyes. On a hand-written PFS these are six: business income,
cash and deposits, the mortgage, auto loans, credit cards and the as-of date. Name each with its value
and source (document, page), give the `review_link` (rule 5), and ask one question: do they match the
page. They may be asked before the PFS is accepted; ask them after 3a all the same. Record the RM's
answer (rule 3); if the RM pressed the button on the page instead, rule 4.
When the RM answers about the figures, read `workbench_view` (`compact: true`) first, whatever the
answer says, and write nothing between that read and the records (rule 9). Record only the figures still in `check_run.review.pending_confirmations[]`. If none
is pending, record nothing and say only that the figures are confirmed. A date goes in `value` as
text in quotes ("2026-10-30"). Do not tell the RM about a refused call or about the plugin.
The review page of 3a also carries the Confirm buttons of the figures, and the RM may have pressed
them while looking at the documents. So when you come to 3b after 3a, read `workbench_view`
(`compact: true`) first and name only the figures still pending. If no figure is pending when you
come to 3b, ask nothing: say only that the figures are confirmed and go on.

**What IDP held back** (`review.idp_blocks[]`: a blocking rule that failed or errored, a routing
issue). Name it with its two sides and their sources. It clears when the values change (corrected in
IDP, then `run_checks` `mode: "refresh"`) or when the RM goes on despite it: `record_decision` with
its `decision_target`, `acknowledge`, and the RM's `reason`. It stays a failed check and becomes a key
risk in the memo.
One hold is an exception: when the number of loans in a debt schedule differs from the number
read, it cannot be acknowledged. Name its two sides, say what its `reason` says ends it, and do not offer to go on
despite it. `clears_by` is `idp_correction` (the missing loan has to be added in IDP) or `new_read` (this read has no
field for the loan, so nothing can be added to it in IDP: IDP's template needs fields for more loans, and the next pull or
check then reads the documents again; send nobody to IDP's page to add it). Where a loan is added in IDP, say that its
amounts are typed there without a thousands separator: IDP takes 4,643 for 4.643. Ask nothing; end the reply with the closing line of the
next entry of the queue, if there is one. (The entry carries `can_acknowledge: false`. While it stands the
server computes no numbers for the lead. If more loans were read than the service counts in the file, say what the
`reason` says and no more: the two are compared, a row read that is no loan is taken out in IDP, and no loan of the
schedule is taken out. Never name a loan as the one too many. In a chat that does not work from the queue the reply ends there.)
- RM corrected a value in IDP → `run_checks` with `mode: "refresh"`, then say what changed.
- The read set changed (a document accepted or left out that IDP did not read; `read_is_current: false`)
  → `run_checks` reads the current set; say it creates a new IDP Application.
- `idp_rule.agrees: false` on a check is never mentioned by itself. What the RM hears about a check
  is its own status (a failed check, a check that cannot be verified: rule 9). A rule that holds the
  review is in `review.idp_blocks[]`: name it as above. A rule in `review.idp_covered[]` is covered by
  the server's own checks, one per owner, or names only a document that has not arrived (the open
  item): say nothing about it in the chat, at this step, with the numbers or in the reply that hands
  over the memo. A rule in neither list holds nothing and asks the RM nothing either: one the RM
  acknowledged (`review.idp_acknowledged[]`) was settled when it was held, and one that does not block
  approval in IDP is no hold. Say nothing about those.

The dossier is complete (`dossier_complete`) when no document question, figure or IDP hold is open.
Then say so in a line; the next step is the numbers. When you work from the queue of the pipeline
skill, do not stop there: go on to the queue's next entry in the same reply.
When the read of the queue returns notices, they stand between what was done and the next entry, as
the pipeline skill says ("A notice with an answer").

### 4. Run the numbers
"Run the numbers" → `quick_spread`, then `policy_fit`. Leave `as_of` out of every call unless the RM
gives a date: the server then uses its own date, which is the date of this working day. Paste the numbers block that `policy_fit` returns (`markdown.step_4_numbers`) as it
is: do not reword a row, drop a row, add a figure or add a sentence. It holds the cash flow, the
policy table, the verdict and the method notes. A missing input shows there as "not available":
that names it. The numbers end step 4. The structure is step 5, in the same reply: present it as
the **policy-fit** skill says.

If `policy_fit` returns no structure because a rule is an Exception: paste the numbers block as it
is, then say "No structure is proposed while a rule is not met." If the server offers a request
(`request_to_borrower.offered` is true in the `policy_fit` result), go to step R. Do not go to step 5, do not offer the memo, and do not say what would
cure the rule. If the RM asks for the memo, say there is none while a rule is not met.
In a chat that works from the queue, when the lead has an entry of kind `stop`, the numbers block is
followed directly by the entry's stop line and its question (the pipeline skill, the `stop` entry): not
by the sentence that no structure is proposed, and not by a request to the borrower. In a chat on one
lead that reads no queue no stop is shown or recorded: the step ends with the sentence above. To "Stop
it" there, say in one line that a stop is decided from the brief ("Show my leads").

If `policy_fit` returns no structure because a checklist item is open (`structure_held` is
"open_item"; every rule may be met): paste the numbers block as it is, then say "No structure is
proposed while a document is missing." If the server offers a request, go to step R. Do not go to
step 5 and do not offer the memo.

If IDP has not read the documents yet (`basis` is null; the result has `structure_pending` and no
structure): do not paste the block. Say the documents are still being read, check the read with
`get_operation`, and run the numbers again once it has finished.

*Older service* (no `markdown.step_4_numbers` in the result, a service before 0.6.0): say the headline
instead, DSCR, global DSCR and the policy verdict (`summary.text`), with sources, and any exception,
then the method notes once, in these words: "Global cash flow counts only the guarantor's own wages
(policy 5.3)." and, when the spread marks it as estimated, "Personal debt service is estimated from
the PFS balances at policy factors."

### 5. The structure
The structure is `policy_fit.structure`, in one line in `structure.one_line`. Once the review is clear
and the numbers were presented, ask one question: approve the structure or send it back. When the RM
approves: `record_decision` with target `{"type": "structure"}`, decision `confirm` and `reason` =
`structure.one_line`; to send it back, `dispute` with the RM's reason. That only writes the opportunity
log; nothing is sent. The server refuses an approval before the review is clear
(`structure_not_offered`). After an approval, paste the `approved_line` of the result as the first line of
the reply. If the result carries none, or the RM approved on the review page and you record nothing, say
in one line that the structure is approved and recorded. Add that the next step is the memo, unless the
pipeline skill's `memo` entry for the lead says `background`. Under the mode `background` the line still
comes first, before the background line.
Do not repeat the structure's figures there: they were shown, with their sources, before the RM
approved. When you work from the queue of the pipeline skill, do not stop there: the queue's next
entry follows in the same reply, as that skill's `memo` entry says: the question whether to draft the
memo, or the line that it is being drafted in the background and the entry after it.
When the read of the queue returns notices, they stand between what was done and the next entry, as
the pipeline skill says ("A notice with an answer").

### 6. The memo
"Draft the memo" → the **prescreen-memo** skill. Close as the prescreen-memo skill says.

### R. The request to the borrower
The server offers it (`request_to_borrower` with `offered: true`, in `opportunity_status` and, after
the numbers, in `policy_fit`; `proposals` in `workbench_view`): when a checklist item is open (no
document has arrived for it), or when rule 5.1 or 5.3 is an Exception after the numbers (not when it
recommends a stop for the lead: there is nothing left to ask). It also
offers a reminder, when a message to the borrower has had no reply for the set number of days
or when a document the borrower promised on a call has not come by the date,
and a second request, when a reply did not bring the document asked for; and for a lead the RM has
stopped, the message that tells the borrower (kind `stop_message`). All are shown and sent
like a request: the server's text, the RM's word on that text. A stop message always waits for the RM.
Under the RM's rule the server sends a reminder by itself, in the call that stores the rule or when the
day moves on; you never send one.
Beside a second request the server may propose a call (`call_proposal`): the pipeline skill's
`request` entry says how it is shown and what "Set up the call" does. When you work on one lead
outside the queue, show and handle it the same way; nothing follows the call line there.
It is never your idea, and you never say on your own that a borrower is late, that a statement is
about to expire or that a call would help: the brief and the message say it.
"What is <borrower> waiting for?" → `opportunity_status`: say the count, the open item
(`waiting_for`), and, only when `request_to_borrower.offered` is true, that a request to the borrower
is ready.
"Show me the request" → `borrower_request`. When the result carries a `context_line`, paste it first, as
returned, with no heading of your own above it. Then the recipient, the subject and the body as
returned. One question: send it or not. End the reply with the `hint_line` of the result, when it
carries one, under your question. When the numbers of a lead end with no structure and you go on to this
step, that line ends the reply, not the one of the queue's entry.
When you come from the queue of the pipeline skill, show the request without waiting for "Show me
the request": the RM has asked for the leads to be worked through.
"Send it" → `send_borrower_request` with `request_id`, `to`, `subject` and `body` as returned and
`actor` = "${user_config.rm_name}". Then say: sent, to whom, when.
Nothing else: not how the service delivers mail, not what the borrower might answer, not what to
type next, and nothing about another lead.
One exception: when you work from the queue of the pipeline skill, the queue's next entry follows
in the same reply, after the line that the request is sent. After "Send them all" that is the
queue's other requests, shown together (the pipeline skill, step 3). When the queue is then empty,
the pipeline skill's closing line follows instead.
When the read of the queue returns notices, they stand between what was done and the next entry, as
the pipeline skill says ("A notice with an answer").
When the RM asks to pull again, go to step 2: the server collects only what is new, and a later
document of the same type replaces the earlier one. Say what arrived and what it replaced, from the
result. After the pull, run the numbers again only when the RM asks (step 4).

## Resetting the leads

There is no tool that resets an opportunity. When the RM asks to reset, restart or wipe the leads ("start over",
"reset everything"), say that they type `/reset-opportunities` (it lists the leads and what goes), then
`/reset-opportunities confirm`; it resets the leads for every RM.
A sitting is reset by its name: `/reset-opportunities day-1` lists what it sets up, and
`/reset-opportunities day-1 confirm` sets the five leads to the start of day 1. In the same way
`/reset-opportunities day-2` and `/reset-opportunities day-2 confirm` set them to the start of
day 2: the end of day 1, with two replies waiting in the mailbox. And `/reset-opportunities day-3`
and `/reset-opportunities day-3 confirm` set them to the start of day 3: the end of day 2, with
one reply waiting in the mailbox. And `/reset-opportunities proactive-1` and
`/reset-opportunities proactive-1 confirm` set them to the start of the proactive day: Monday,
December 7, 2026, with two leads read before the RM came in and no mail waiting. In the desktop app the chat of that confirm then shows a card that opens the day's chat ("Open the day").
`/reset-opportunities proactive-2` and `/reset-opportunities proactive-2 confirm` are a start for tests: day 2 of
the same demo, Wednesday, December 9, 2026, as the main day 1 leaves it. So are `/reset-opportunities proactive-3`
and `/reset-opportunities proactive-3 confirm`: day 3 of that demo, Monday, December 14, 2026, as the main days 1
and 2 leave it. In the demo itself each day follows the one before on
"Keep me updated" (the pipeline skill), with no reset. Plain `/reset-opportunities`
resets the three leads of the per-lead runs, as before. When the RM asks to reset, give the
commands with what each does, and do not choose for the RM.
After a note that the RM ran it, everything earlier in the chat about any lead no longer holds: read the
lead again before saying anything.

## Errors → what to do

| code | action |
|---|---|
| `opportunity_not_found` | `list_opportunities`, use the right id |
| `opportunity_exists` | use `opportunity_status` on that id |
| `invalid_update` / `nothing_to_update` | `update_opportunity` takes request fields or the lender only; fix the call |
| `dossier_incomplete` | nothing to read yet (no document for any item); with `IDP_AUTO_SUBMIT=false`, resolve the open questions first |
| `stale_revision` | re-read `opportunity_status`, retry with the new revision |
| `submission_uncertain` / `needs_attention: idp_submission_uncertain` | the RM must find the Application in IDP; then `record_decision` on the check run with `attach_application` (+ `application_id`) or `abandon` |
| `value_mismatch` / `confirmation_stale` | the value changed in IDP: `run_checks` mode `refresh`, then the RM looks again |
| `superseded_run` | use the latest check run |
| `not_decidable` | the document is supporting/excluded/twin; no decision needed |
| `reason_required` | an acknowledgement or a send-back needs the RM's reason: ask for it |
| `loan_count_differs` | the debt schedule has another number of loans than were read (both in the error): no numbers, no structure, no memo and no acknowledgement. Name the two counts, say what the error's message says ends it (the missing loan added in IDP; or, where the read has no field for it, a new read once IDP's template has more loans), do not offer to go on, and record nothing. After a correction in IDP: `run_checks` mode `refresh`, and the server computes the numbers with it |
| `not_blocking` / `acknowledgement_stale` | the rule no longer holds the review, or its values changed: read the status again |
| `structure_not_offered` | the review is not clear yet, or the numbers were not presented on it: finish step 3, then run the numbers. With a rule not met there is no structure: step 4's last paragraph |
| `rule_not_met` | `draft_memo` or `memo_parts` while a rule is an Exception: there is no memo while a rule is not met; say so, nothing else |
| `open_item` | `draft_memo` or `memo_parts` while a checklist item is open: no structure and no memo while a document is missing; say so, nothing else |
| `draft_under_way` | `draft_memo` or `memo_parts` while the lead's memo is being drafted in the background: say so in one line and start no other draft |
| `operation_running` | the bulk run is processing this lead (or a pull or read runs): wait until `batch_status` shows it through, then act |
| `batch_not_found` / `no_batch` / `actor_required` | the bulk run: see the **pipeline** skill's error table |
| `request_not_offered` / `request_changed` / `text_changed` / `recipient_mismatch` | the request is not the one the server offers now, or its text or recipient differs: `borrower_request` again, show it as returned, send only after the RM approves that text |
| `actor_required` | `send_borrower_request` needs the RM's name in `actor` |
| `documents_only` / `why_required` / `not_offered` | `suggest_decision` takes an open document question and a reason; nothing else |
| `gmail_*` | mailbox not reachable or not configured: tell the RM; the operator fixes it |
| `idp_not_configured` / `policy_missing` | tell the RM to contact the operator |
| `unauthorized` (HTTP 401) | the plugin token is wrong: `/plugin` → prescreen → configure |
| a call refused with a line starting `prescreen:` | the plugin's guard stopped it: the target was not one the server is asking about now (often: the RM settled it on the review page), the figure differs from the one on record, or `force_new` was set. Read the state again, record only what is still open |
| `suggest_decision`, `policy_fit`, `memo_parts` or `borrower_request` is not a tool | the service is older than the plugin (it needs 0.7.0): tell the RM to contact the operator |
| `policy_fit` returns no `markdown.step_4_numbers` | the service is before 0.6.0: use step 4's older-service paragraph |

## Style

Short and factual, banker's language, amounts with thousands separators and $. One question to the RM
at a time.
