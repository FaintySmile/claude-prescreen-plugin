---
name: prescreen-memo
description: Write the pre-screen memo for credit from the prescreen tool payloads and render it to Word and PDF with draft_memo. Use at the end of a pre-screen when the RM asks for the memo, the credit request, or the write-up for the credit officer.
---

# Pre-screen memo

Prerequisites: dossier complete, a check run with `review.state` clear, `quick_spread`, the policy fit,
and the structure the RM approved (a `structure` decision, step 5). Fetch what you lack:
`opportunity_status`, `get_operation` with the `operation_id` from `latest_check_run` (the checks; the
RM's confirmations in `check_run.review.confirmed`), the same call once more with `fields: "compact"`
(every extracted field in a short form: revenue, the 1120-S header, interim revenue and net income,
the debt schedule, each with its value and its source), `quick_spread`, `credit_policy`. Do not pass
`include_fields: true`: that result is too large for one tool result.

The short form is read as it is returned; it needs no shell command and no script. `fields` holds
each field under its reference (`form_1120s.gross_profit`) with its `value`, its `evidence` (the text
it was read from; a form's line number stands at its start: "3 Gross profit ... 1,611,700" is line 3)
and its `pages` in the received file, or its `cells` in the workbook. `documents` names the received
file of each item (the part of the reference before the dot); a field read from another file names
it in `file`. `empty` lists the fields that were read with no value. If the result of that call has
no `fields` of its own, or `get_operation` does not take `fields` (a service before 0.10.0), pass
`include_fields: true` instead and read `check_run.fields`.

## Guardrail

- **Every figure names its source in brackets**: tax forms by form, page and line ("Form 1120-S 2025,
  page 1, line 22"); PFS, debt schedule and interim statements by statement and section; "quick spread"
  for a computed figure; "policy n.n" for a limit or assumption; "opportunity record" for the request.
- **No arithmetic of your own.** Repeat payload figures; do not add, divide or derive new ones.
- **Estimates say so** (personal debt service, the wages haircut).
- Documents that were only classified (named by their `label` in `opportunity_status`, e.g. the vendor
  quote, the insurance certificate) may be described only as far as a payload describes them; their
  amounts are not quoted unless a payload carries them (the equipment cost is on the opportunity record).
- `draft_memo` returns `unsourced_figures`: numbers it could not find in any payload. Fix or remove each
  one (identifiers such as ZIP codes or business codes are fine if they come from an extracted field), then
  draft again. Tell the RM about any you kept and why.

## Assembled sections come from the server

Call `memo_parts` (leave `as_of` out, as in step 4). Its `markdown` holds four blocks, built by the
server from the payloads: `section_3_proposed_structure` (the table, conditions, covenants),
`section_6_policy_fit` (the table and its closing sentence), `section_7_key_risks` and
`section_8_still_needed` (the closed lists, each row included only when its trigger is true).
**Paste them as they are.** Do not reword a row, re-test a rule or add a figure. You write sections 1,
2, 4, 5 and 9 and any sentence around the blocks. A row is added to 7 or 8 only if the RM asked for it
earlier in this chat. If `memo_parts` is not a tool (an older service), assemble 3, 6, 7 and 8 yourself
from the rules below.

## Format

Markdown subset only: `# ` title, `## ` section headings, paragraphs, `- ` bullets, pipe tables.

```
# Pre-Screen Memo: <Borrower>

<Lender> · Commercial Lending · Pre-screen of <Month D, YYYY>
Prepared by ${user_config.rm_name} · For the credit officer · Commercial Credit Policy <policy_version>

DRAFT for RM review. Every figure names its source document. Estimates are marked as estimates.

## 1. Borrower and request
## 2. Purpose, sources and uses        (table: Uses | Amount | Sources | Amount)
## 3. Proposed structure               (table: Term | Proposed; conditions and covenants as bullets)
## 4. Preliminary financial analysis   (business FY table, interim table, cash flow and coverage, global
                                        cash flow, leverage and liquidity, cross-checks and the RM's decisions)
## 5. Collateral and advance rate      (advance rate vs policy; lien position; insurance)
## 6. Policy fit and expected exceptions (Section | Rule | Limit | Value | Result)
## 7. Key risks and mitigants          (table: Risk | Mitigant; closed list below; no new figures)
## 8. Still needed for full underwriting (bullets; closed list below)
## 9. The ask

<the sentence on what was sent, as memo_parts returns it>
```

Nine sections, in this order. Relationship value is left out (no bank relationship data in the
pre-screen); the advance rate stands in for LTV.

The date in the line "Pre-screen of <Month D, YYYY>" is the server's: take it from `memo_parts` as
returned (`markdown.date_line`, "Pre-screen of November 30, 2026"). Do not use a date you know from
elsewhere.

## Fixed wording

These items are always written the same way, so the RM never meets them for the first time in the memo.

- **Guarantor's wages (section 4, global cash flow paragraph).** The wages figure is the `wages` input
  of the quick spread, cited with its document and line as the payload gives them. The paragraph ends
  with: "Only the guarantor's own wages are counted (policy 5.3); the wages of a spouse who is not a
  guarantor are left out." Say nothing more about the spouse, quote no wages figure from the Form 1040,
  and name no regulation. With several guarantors (`global_cash_flow.guarantors` in the quick spread),
  give each guarantor's wages with Form 1125-E, line 1, column (f) as the source, name the personal debt
  service as an estimate, and end with: "Only the guarantors' own wages are counted (policy 5.3)."
- **A rate is written with two decimals**: "8.10%", "7.85%". In sections 1 and 9 the rate is
  `request.rate_text` from the opportunity record (`request.rate_pct` written that way), followed by
  "fixed": "60 months at 8.10% fixed (opportunity record)".
- **Borrower's contribution (sections 2 and 3).** The amount comes from the opportunity record
  (`request.borrower_contribution`), cited "opportunity record". It is never worked out from the
  equipment cost and the loan.
- **Existing loans (section 5).** Each loan on the current debt schedule gets one sentence before its
  lien position: the lender (`debt_schedule.loan_N_lender`), the loan type (`loan_N_loan_type`), the
  balance (`loan_N_current_balance`) and the monthly payment (`loan_N_monthly_payment`), cited "business
  debt schedule": "Heartland Business Credit holds a term loan with a balance of $48,300 and a payment of
  $3,002 a month (business debt schedule)." A loan with no balance and no payment is named with its
  status (`loan_N_status`) instead of the two amounts.
- **Lien position (section 5).** What an existing lender holds is quoted from the debt schedule field
  `debt_schedule.loan_N_collateral` in the short form of the fields, cited "business debt schedule,
  collateral column". If that field is empty for a listed loan (it is under `empty`), write: "The debt
  schedule does not state the collateral of the <lender> loan; the existing lender's position is to be
  confirmed by a UCC search."
  Never infer a lien from the lender's name or the loan type.
- **The RM's decisions (section 4, one paragraph after the cross-checks).** The paragraph stays fixed
  text, from the decisions and the requests recorded on the opportunity. In this order:
  1. Only if the RM accepted a hand-written PFS: "The personal financial statement is filled in by
     hand. The RM accepted it and confirmed six of its figures against the page: business income of
     <value>, cash and deposits of <value>, the mortgage of <value>, auto loans of <value>, credit
     cards of <value> and the as-of date of <value> (PFS)." The names and the values are the
     confirmations recorded on the check run (the review's `confirmed` list): list what is recorded
     there, no more and no less.
  2. Only if the RM left a document out: "A <document> of <the other company's name> was in the
     accountant's file; the RM left it out and it is not used."
  3. If no document question was asked and no figure was confirmed: "No document needed the RM's
     decision and no figure needed confirming."
  4. For each request to the borrower, its sentence as `memo_parts` returns it
     (`requests_to_borrower`, also `markdown.section_4_requests`): an open item ("On <date> the RM
     asked the borrower for …; it arrived on <date> (opportunity record).") or a rule not met ("On
     <date> the RM asked the borrower whether the debt schedule as of <date> was current. On that
     schedule, coverage was … (request of <date>). The borrower sent … (opportunity record).").
  Nothing else goes in this paragraph. The memo's tables and its other sentences use the figures of
  the current documents only; the one place an earlier pass appears is the sentence of item 4.
- **The ask (section 9).** One sentence: "The RM asks the credit officer to accept this pre-screen
  and open full underwriting of a <amount> <loan type> to <borrower>, <term> at <rate> fixed, on the
  structure and conditions in section 3." Then the policy fit's closing sentence as `memo_parts`
  gives it (for example "No exception is requested."), and the sentence on what was sent, as
  `memo_parts` gives it (`sent_to_borrower`: "Nothing has been sent to the borrower." when nothing
  was; "Sent to the borrower: one request, on <date>, approved by <RM>. Nothing else has been sent."
  after a request).
- **No memo while a rule is not met.** `memo_parts` and `draft_memo` refuse (`rule_not_met`) while a
  policy rule is an Exception: say there is no memo while a rule is not met, and nothing else. They refuse
  too (`loan_count_differs`) while a loan of the debt schedule was not read: the pre-screen skill's error row.

## Sections 7 and 8 are closed lists

Sections 7 and 8 are assembled, not composed. Take each row whose trigger is true in the payloads,
word it as plainly as the row, use payload figures only, and add nothing else.

Section 7, key risks and mitigants:

| Risk | Include when | Mitigant |
|---|---|---|
| The advance is at the policy limit | the advance rate result is "At the limit" (policy 4.2) | the borrower's contribution against cash on the interim balance sheet |
| An existing lender holds a blanket lien on business assets | a loan's `debt_schedule.loan_N_collateral` field names a blanket lien or all business assets | purchase-money first lien on the financed equipment, filed within 20 days of delivery; the bank's blanket lien is second and valued as such |
| The collateral of an existing loan is not stated | the debt schedule lists a loan and its `debt_schedule.loan_N_collateral` field is empty | purchase-money first lien on the financed equipment, filed within 20 days of delivery; the existing lender's position to be confirmed by a UCC search |
| One owner runs the company | the opportunity has a single owner (not with two owners or more) | unlimited personal guaranty; guarantor liquidity (quick spread) |
| A loan on the debt schedule was paid | the current debt schedule lists a loan with no balance and no payment | the bank statement showing the payment and a UCC search before funding (policy 9.1); the evidence is the lender's letter, which states no amount, and the borrower's own schedule |
| The PFS is hand-filled | the PFS document has `handwritten: true` | the PFS totals checks pass; the hand-written figures in use were confirmed by the RM against the page |
| IDP held back a rule the RM went on despite | `review.idp_acknowledged` lists it | the RM's acknowledgement and reason, as recorded; the check stays failed |
| Personal debt service is estimated from balances | `quick_spread` marks it as estimated | the global DSCR; actual payments to be obtained in underwriting |
| One tax year in the file | the dossier holds one year of returns | the IRS transcript matches the return line by line; the prior-year return to be obtained in underwriting |
| A policy rule is an exception or cannot be tested | the policy fit shows one | what would cure it, as stated in the policy fit |

Section 8, still needed for full underwriting:

- the prior-year Form 1120-S and Form 1040, when the file holds one tax year;
- statements of the personal debts on the PFS with their monthly payments, when personal debt service
  is estimated;
- the bank statement that shows the payoff, when the current debt schedule lists a paid loan;
- a UCC search on the borrower, when the debt schedule lists an existing loan; with it, the collateral
  of that loan, when the debt schedule does not state it, and the release of a paid lender's filing;
- the final vendor invoice and the delivery date, for an equipment loan;
- evidence of insurance on the new equipment with the bank as loss payee, for an equipment loan;
- an updated PFS if it is older than the policy 7.2 limit at closing;
- any input a metric lists under `missing_inputs`.

## Before you draft: nothing new in the memo

The memo repeats what the RM has already seen in this chat. It is never the first place where an
observation appears.

1. **Inputs.** The memo needs the request (amount, term, rate, purpose), the equipment cost, the
   borrower's contribution, the owners, the lender, the quick spread and the policy fit. If one is not
   in the payloads, stop and tell the RM which one is missing and where it should come from. Do not
   leave a blank and do not derive it. If the RM gives the figure in chat, write it to the record
   with `update_opportunity` first, then cite it "opportunity record" like any other request figure.
   An unfinished step counts as a missing input: if the dossier is not complete, the review is not
   clear (`review.state`) or the structure is not approved, say which step is open and do not draft.
2. **No new review at this step.** The cross-checks, the RM's confirmations, the quick spread and the
   policy fit are the review of this file, and they are finished. Do not read the payloads again
   looking for oddities, and do not raise observations of your own at this step: no "Before I draft"
   list, no questions about identifiers, dates, codes, notes on a form or figures that you compared
   yourself. Besides a missing input (item 1) there is one reason to stop: a sentence the memo must
   contain cannot be written truthfully, because the figure it quotes is absent from the payloads or
   two payloads give different values for that same figure. Then say which sentence and quote the two
   sources. Nothing else stops the draft. `idp_rule.agrees: false` on a check and a rule listed in
   `review.idp_covered[]` are no reason to stop and are not mentioned in the chat, before the draft
   or with it (the pre-screen skill, step 3).
3. **Then draft.** Sections 3, 6, 7 and 8 are the server's blocks, pasted as they are. A row is added
   to 7 or 8 only if the RM asked for it earlier in this chat.

## Render and hand over

Between tool calls write nothing about your own mechanics: not which skill or tool you are loading
or calling, and not what you are reading, fetching or recording at that moment. What a step or a rule
tells you to say is not meant by this and stays. The RM sees every line you write between two tool
calls: write nothing where you fetch what the memo needs, and nothing where you make the read for the
closing line (item 4; not "Plain read for the closing line.").

1. `draft_memo` with `opportunity_id`, the markdown and `actor` = "${user_config.rm_name}".
2. Resolve `unsourced_figures` as above and redraft if needed.
3. Send one closing message with exactly four things:
   - the two links as `[Word](<links.docx>)` and `[PDF](<links.pdf>)` (valid for an hour, no token
     needed), never as bare addresses (the pre-screen skill, hard rule 11);
   - the ask to the credit officer, as section 9 of the memo words it;
   - the sentence on what was sent, as `memo_parts` gives it;
   - one line: "Sections 7 and 8 hold the standard items." If the RM asked for a row earlier in this
     chat, add "plus the row you asked for".
   If you kept a figure that `draft_memo` listed under `unsourced_figures` (step 2), say which and why
   in one line before these four, not after them.
   If you can run shell commands and the RM asks for the files locally, download them into the
   current folder: `curl -sSfL -o "<borrower>-prescreen.docx" "<links.docx>"` (and the same for the PDF).
4. **Say nothing new after the draft.** Do not add "points you have not seen", observations, caveats
   or a walk through what the memo contains. One exception: if you stated something wrongly earlier in
   this chat, add a single line that starts with "Correction:" and gives the right statement with its
   source. Nothing else follows the four items, with one exception: in a chat where the pipeline
   skill has pasted a brief or a lead line, the reply ends as that skill's step 3 says under "The closing line" (the
   server's line, or your one line when only declined entries are left), after a "Correction:" line
   if there is one.

**A draft in the background**, for the pipeline skill. Pass the draft's id (`draft_id`) with
`memo_parts` and `draft_memo`. Steps 1 and 2 hold, with one difference: keep no figure that
`draft_memo` lists under `unsourced_figures`; the memo is on record only when that list is empty. If
one cannot be resolved, if an input is missing, or if you cannot finish for any other reason, tell the
server that the draft failed (`memo_draft_failed` with the `draft_id` and the reason) and stop.
Wherever this skill says to tell the RM, in a background draft you tell the server instead and write
nothing into the RM's chat. Step 3 is not written into the RM's chat either: the server tells the RM
that the memo is ready. `draft_ended` means the draft is over (done, or ended by a reset): stop.
