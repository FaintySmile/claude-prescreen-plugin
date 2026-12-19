import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { DRAFTER, resetCommand } from '../hooks/prescreen'

// A stand-in for the pre-screen server: the hooks below answer `$.mcp.call` the way /mcp would, with the
// compact workbench of the Riverbend deal at the RM's checkpoint (two document questions, six PFS figures).
const ID = 'opp-riverbend-2026-001'
const K1 = { type: 'document', document_id: 'doc_40a46b1710f3' }
const PFS = { type: 'document', document_id: 'doc_fd44692ea7a1' }
const SIX: [string, number | string][] = [
  ['business_income', 224500],
  ['cash_and_deposits', 67000],
  ['mortgage', 180000],
  ['auto_loans', 14000],
  ['credit_cards', 5000],
  ['as_of_date', '2026-10-30'],
]
const FIELD = (name: string) => ({ type: 'field', check_run_id: 'run_1', field: `pfs_primary.${name}`, confirmation_id: `cfm_${name}` })

type Deal = { open: string[]; confirmed: string[]; down: boolean; noWorkbench?: boolean; sent?: boolean; failNext?: number }
type Call = { server: string; tool: string; args: Record<string, any> }

function workbench(d: Deal) {
  const pending = SIX.filter(([name]) => !d.confirmed.includes(name)).map(([name, value]) => ({ ref: `pfs_primary.${name}`, value, decision_target: FIELD(name) }))
  const doc = (target: typeof K1, item: string, title: string) => ({ document_id: target.document_id, title, checklist_item: item, status: d.open.includes(target.document_id) ? 'needs_review' : 'accepted' })
  return {
    schema: 'prescreen.workbench/2',
    compact: true,
    opportunity: {
      opportunity_id: ID,
      exceptions: [
        ...(d.open.includes(PFS.document_id) ? [{ checklist_item: 'pfs_primary', document_id: PFS.document_id, reasons: [{ code: 'handwritten_document' }], decision_target: PFS, options: ['accept', 'reject'] }] : []),
        ...(d.open.includes(K1.document_id) ? [{ checklist_item: 'k1_primary', document_id: K1.document_id, reasons: [{ code: 'attribution_mismatch' }], decision_target: K1, options: ['accept', 'reject'] }] : []),
      ],
      documents: [
        doc(PFS, 'pfs_primary', 'PFS A Carbone signed.pdf'),
        doc(K1, 'k1_primary', 'Returns and financials.pdf (p. 8)'),
        { document_id: 'doc_vendor_quote', title: 'IMG_2291.jpg', checklist_item: null, status: 'supporting' },
      ],
    },
    check_run: { check_run_id: 'run_1', review: { state: pending.length ? 'needs_confirmation' : 'clear', pending_confirmations: pending } },
  }
}

// the request to the borrower the stand-in offers (Great Lakes' open item, as its sample)
const REQUEST = {
  offered: true,
  kind: 'open_checklist_item',
  request_id: 'req_2f253fef189ad24a',
  to: { name: 'Sandra K. Villarreal', email: 'svillarreal@greatlakesprint.example.com', display: 'Sandra K. Villarreal <svillarreal@greatlakesprint.example.com>' },
  subject: 'Great Lakes Print & Packaging - one document still needed',
  body: 'Sandra,\n\nThank you for the documents you sent on November 25, 2026. ... Everything else on the list is in.\n\nThank you,\nElena\n',
}

const TOOLS = ['workbench_view', 'opportunity_status', 'record_decision', 'review_link', 'run_checks', 'update_opportunity', 'draft_memo', 'borrower_request', 'send_borrower_request', 'record_call', 'reminder_rule', 'next_day', 'stop_opportunity', 'record_call_outcome'].map(name => ({
  name: `mcp__plugin_prescreen_prescreen__${name}`,
  description: name,
  mcp: true,
}))

const OPTIONS = { options: { service_url: 'http://127.0.0.1:8765', api_token: 'test-token', rm_name: 'Elena Brooks' } }
const DECIDE = 'mcp__plugin_prescreen_prescreen__record_decision'

function server(on: On, d: Deal, calls: Call[], ran: Record<string, unknown>[], answer: (e: Record<string, unknown>) => object = () => ({ result: {} })) {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.list', () => ({ value: d.noWorkbench ? TOOLS.filter(t => !t.name.endsWith('workbench_view')) : TOOLS }))
  // what reached the server after the guard
  on('tool.call', (_, e) => {
    ran.push(e as unknown as Record<string, unknown>)
    return answer(e as unknown as Record<string, unknown>) as { result: unknown }
  })
  on('mcp.call', (_, e) => {
    calls.push(e as Call)
    const ok = (structuredContent: unknown) => ({ value: { content: [], isError: false, structuredContent } })
    if (d.down) return { value: { content: [{ type: 'text', text: 'service unavailable' }], isError: true } }
    if (d.failNext) {   // a read that fails once (the VM, Dec 1, 2026), then works again
      d.failNext -= 1
      return { value: { content: [{ type: 'text', text: 'connection reset' }], isError: true } }
    }
    if (e.tool === 'workbench_view') return ok(workbench(d))
    if (e.tool === 'opportunity_status') return ok(workbench(d).opportunity)
    if (e.tool === 'borrower_request') return ok(d.sent ? { offered: false, why: 'a reply is awaited' } : REQUEST)
    return { value: { content: [{ type: 'text', text: 'unknown tool' }], isError: true } }
  })
}

const fresh = () => ({ d: { open: [PFS.document_id, K1.document_id], confirmed: [], down: false } as Deal, calls: [] as Call[], ran: [] as Record<string, unknown>[] })

test('the two document questions: offered targets pass under the RM, invented ones are refused', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const invented = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: { type: 'document', document_id: 'doc_made_up' }, decision: 'accept', actor: 'Claude' })
  expect(invented.deny).toContain('not one the server is asking about')
  const wrongOption = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: K1, decision: 'confirm', actor: 'Claude' })
  expect(wrongOption.deny).toContain('accept or reject')
  expect(ran.length).toBe(0)

  // "Accept the PFS, leave out the K-1": two calls, each recorded under the configured RM
  const accept = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: PFS, decision: 'accept', actor: 'Claude' })
  const reject = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: K1, decision: 'reject', actor: 'Elena B.' })
  expect(accept.deny).toBeUndefined()
  expect(reject.deny).toBeUndefined()
  expect(ran.map(r => r.actor)).toEqual(['Elena Brooks', 'Elena Brooks'])
  // the guard reads the compact workbench, never the full one
  expect(calls.every(c => c.tool === 'workbench_view' && c.args.compact === true)).toBe(true)

  // a document already decided can be decided again (undoing a slip); the server has the last word
  d.open = []
  const undo = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: PFS, decision: 'reject', actor: 'Elena Brooks' })
  expect(undo.deny).toBeUndefined()
  // a supporting document is not a question
  const supporting = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: { type: 'document', document_id: 'doc_vendor_quote' }, decision: 'accept', actor: 'Elena Brooks' })
  expect(supporting.deny).toContain('not one the server is asking about')
})

test('"all six match": six confirmations pass, a figure that differs from the record does not', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  d.open = []
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const wrong = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: FIELD('business_income'), decision: 'confirm', value: 244500, actor: 'Elena Brooks' })
  expect(wrong.deny).toContain('the figure on record is 224,500')
  // the PFS date: a figure that is text, not a number; another date is refused
  const otherDate = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: FIELD('as_of_date'), decision: 'confirm', value: '2026-08-31', actor: 'Elena Brooks' })
  expect(otherDate.deny).toContain('the figure on record is 2026-10-30')
  expect(ran.length).toBe(0)

  for (const [name, value] of SIX) {
    // a number sent as text is the same number
    const sent = typeof value === 'number' && name === 'mortgage' ? String(value) : value
    const r = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: FIELD(name), decision: 'confirm', value: sent, actor: 'Elena Brooks' })
    expect(r.deny).toBeUndefined()
  }
  expect(ran.length).toBe(6)
  expect(ran.every(r => r.actor === 'Elena Brooks')).toBe(true)
})

test('a figure the RM already confirmed on the review page is not recorded again', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  d.open = []
  d.confirmed = ['business_income', 'cash_and_deposits', 'mortgage', 'auto_loans']
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const again = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: FIELD('mortgage'), decision: 'confirm', value: 180000, actor: 'Elena Brooks' })
  expect(again.deny).toContain('It may be settled already')
  expect(again.deny).toContain('record only what is still open')
  expect(again.deny).toContain('workbench_view (compact: true)')
  const open =await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: FIELD('credit_cards'), decision: 'confirm', value: 5000, actor: 'Elena Brooks' })
  expect(open.deny).toBeUndefined()
  expect(ran.length).toBe(1)
})

test('force_new, an unreadable deal and the targets the server checks itself', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const forced = await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__run_checks', opportunity_id: ID, force_new: true })
  expect(forced.deny).toContain('force_new')
  const refresh = await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__run_checks', opportunity_id: ID, mode: 'refresh' })
  expect(refresh.deny).toBeUndefined()
  // an IDP rule or the structure: the server checks those targets itself
  const rule = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: { type: 'idp_rule', check_run_id: 'run_1', rule_id: 'r7' }, decision: 'acknowledge', actor: 'Elena Brooks', reason: 'seen' })
  expect(rule.deny).toBeUndefined()
  const structure = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: { type: 'structure' }, decision: 'confirm', actor: 'Claude', reason: 'the line' })
  expect(structure.deny).toBeUndefined()
  expect(ran.at(-1)?.actor).toBe('Elena Brooks')
  // when the deal cannot be read the decision is not checked, so it is not recorded
  d.down = true
  const blind = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: K1, decision: 'reject', actor: 'Elena Brooks' })
  expect(blind.deny).toContain('could not be read')
  d.down = false
  // the other tools that write under a name: the RM's
  await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__draft_memo', opportunity_id: ID, markdown: '# Memo', actor: 'Claude' })
  await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__review_link', opportunity_id: ID, actor: 'RM' })
  expect(ran.slice(-2).map(r => r.actor)).toEqual(['Elena Brooks', 'Elena Brooks'])
  // other tools pass untouched
  const other = await $.tool.call({ tool: 'Bash', command: 'ls' })
  expect(other.deny).toBeUndefined()
})

test('a request to the borrower: only the offered text, unchanged, to the borrower on record, under the RM', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const SEND = 'mcp__plugin_prescreen_prescreen__send_borrower_request'
  const GL = 'opp-great-lakes-2026-001'
  const base = { tool: SEND, opportunity_id: GL, request_id: REQUEST.request_id, to: REQUEST.to.display, subject: REQUEST.subject, body: REQUEST.body }

  const edited = await $.tool.call({ ...base, body: REQUEST.body.replace('Thank you,', 'Thanks,'), actor: 'Elena Brooks' })
  expect(edited.deny).toContain('differs from the text the server returned')
  const elsewhere = await $.tool.call({ ...base, to: 'Sandra <sandra@elsewhere.example.com>', actor: 'Elena Brooks' })
  expect(elsewhere.deny).toContain('svillarreal@greatlakesprint.example.com')
  const invented = await $.tool.call({ ...base, request_id: 'req_made_up', actor: 'Elena Brooks' })
  expect(invented.deny).toContain('not the request the server offers now')
  expect(ran.length).toBe(0)

  // the offered text, unchanged: it goes through, under the RM's configured name, even when the first
  // read-back of the request fails once
  d.failNext = 1
  const ok = await $.tool.call({ ...base, actor: 'Claude' })
  expect(ok.deny).toBeUndefined()
  expect(ran.at(-1)?.actor).toBe('Elena Brooks')
  expect(d.failNext).toBe(0)
  // once sent, the server offers none: a second send is refused
  d.sent = true
  const again = await $.tool.call({ ...base, actor: 'Elena Brooks' })
  expect(again.deny).toContain('not the request the server offers now')
  // an unreadable server: nothing is recorded as sent
  d.sent = false
  d.down = true
  const blind = await $.tool.call({ ...base, actor: 'Elena Brooks' })
  expect(blind.deny).toContain('could not be read back')
  expect(ran.length).toBe(1)
})

test('an older server without workbench_view: documents are checked, figures go to the server', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  d.noWorkbench = true
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const invented = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: { type: 'document', document_id: 'doc_made_up' }, decision: 'accept', actor: 'Elena Brooks' })
  expect(invented.deny).toContain('not one the server is asking about')
  const figure = await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: FIELD('mortgage'), decision: 'confirm', value: 180000, actor: 'Elena Brooks' })
  expect(figure.deny).toBeUndefined()
  expect(calls.every(c => c.tool === 'opportunity_status')).toBe(true)
})

test('no pane, no tool of its own: the one thing the mod registers is the /reset-opportunities command', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const registered: string[] = []
  on('command.register', (_, e) => {
    registered.push(`command:${String((e as any).name)}`)
    return { value: { command: String((e as any).name) } }
  })
  on('tool.register', (_, e) => {
    registered.push(`tool:${String((e as any).name)}`)
    return { value: { tool: String((e as any).name) } }
  })
  on('ui.open', (_, e) => {
    registered.push(`ui:${String((e as any).id)}`)
    return { value: { isPlaced: true as const } }
  })
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__opportunity_status', opportunity_id: ID })
  await $.tool.call({ tool: DECIDE, opportunity_id: ID, target: K1, decision: 'reject', actor: 'Elena Brooks' })
  expect(registered).toEqual(['command:reset-opportunities'])
  // a status read goes straight through: the guard reads nothing for it
  expect(calls.length).toBe(1)
})

// ------------------------------------------------------------------ /reset-opportunities (Dec 2, 2026)

type Fetch = { url: string; method: string; auth: string; body: any }
const LIST = { opportunities: [
  { opportunity_id: 'opp-riverbend-2026-001', borrower: 'Riverbend Roofing & Exteriors LLC', state: 'memo drafted' },
  { opportunity_id: 'opp-great-lakes-2026-001', borrower: 'Great Lakes Print & Packaging, Inc.', state: 'memo drafted' },
] }
const DONE = { reset: true, actor: 'Elena Brooks', count: 2, opportunities: [
  { opportunity_id: 'opp-riverbend-2026-001', borrower: 'Riverbend Roofing & Exteriors LLC', start: null, reply_withdrawn: 0 },
  { opportunity_id: 'opp-great-lakes-2026-001', borrower: 'Great Lakes Print & Packaging, Inc.', start: null, reply_withdrawn: 1 },
] }

function restService(on: any, fetched: Fetch[], answer: (f: Fetch) => { status: number; body: unknown } | 'down') {
  on('command.register', (_: unknown, e: any) => ({ value: { command: String(e.name) } }))
  on('http.fetch', (_: unknown, e: any) => {
    const f: Fetch = { url: e.url, method: e.init?.method ?? 'GET', auth: e.init?.headers?.Authorization ?? '', body: e.init?.body ? JSON.parse(e.init.body) : null }
    fetched.push(f)
    const a = answer(f)
    if (a === 'down') throw new Error('connect ECONNREFUSED')
    return { value: { status: a.status, ok: a.status < 300, headers: {}, text: JSON.stringify(a.body) } }
  })
}

test('/reset-opportunities: bare it lists what goes; with confirm the service resets all, under the RM, with the plugin token', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  restService(on, fetched, f => (f.method === 'GET' ? { status: 200, body: LIST } : { status: 200, body: DONE }))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const preview = await $.command.run({ command: 'reset-opportunities' })
  expect(preview.text).toContain('This resets every opportunity on the pre-screen service (2)')
  expect(preview.text).toContain('Riverbend Roofing & Exteriors LLC (opp-riverbend-2026-001), now "memo drafted"')
  expect(preview.text).toContain('Type /reset-opportunities confirm to go ahead. A sitting of the demo story instead: /reset-opportunities day-1, /reset-opportunities day-2, /reset-opportunities day-3 or /reset-opportunities proactive-1; as starts for tests, /reset-opportunities proactive-2 and /reset-opportunities proactive-3.')
  expect(fetched.map(f => `${f.method} ${f.url}`)).toEqual(['GET http://127.0.0.1:8765/api/v1/opportunities'])

  const done = await $.command.run({ command: 'reset-opportunities', args: 'confirm' })
  expect(done.text).toContain('Reset by Elena Brooks: all 2 opportunities are back to "mail waiting", nothing pulled.')
  expect(done.text).toContain('Great Lakes Print & Packaging, Inc.: the released reply was taken out of the mailbox')
  expect(done.text).not.toContain('first pull')
  expect(done.context?.[0]).toContain('no longer holds')
  const post = fetched.at(-1)!
  expect(`${post.method} ${post.url}`).toBe('POST http://127.0.0.1:8765/api/v1/admin/opportunities/reset')
  expect(post.auth).toBe('Bearer test-token')
  expect(post.body).toEqual({ actor: 'Elena Brooks' })
  // nothing went through the MCP server or the model's tools
  expect(calls.length).toBe(0)
  expect(ran.length).toBe(0)
})

test('/reset-opportunities: what the service refuses is said plainly, and nothing is claimed as reset', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  let next: { status: number; body: unknown } | 'down' = { status: 403, body: { error: { code: 'reset_disabled', message: 'Reset is off on this service (DEMO_RESET_ENABLED)' } } }
  restService(on, fetched, () => next)
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const run = () => $.command.run({ command: 'reset-opportunities', args: 'confirm' })

  expect((await run()).text).toContain('Reset is off on this service (DEMO_RESET_ENABLED)')
  next = { status: 409, body: { error: { code: 'operation_running', message: 'busy', opportunities: { 'opp-falls-city-2026-001': ['op_9'] } } } }
  const busy = await run()
  expect(busy.text).toContain('Nothing was reset: a collection or an IDP read is running (opp-falls-city-2026-001)')
  next = { status: 401, body: { error: { code: 'unauthorized', message: 'Missing or invalid bearer token' } } }
  expect((await run()).text).toContain('check "Service token"')
  next = { status: 503, body: { error: { code: 'reply_not_withdrawn', message: 'The demo reply could not be taken out of the mailbox (gmail_unreachable); nothing was reset' } } }
  expect((await run()).text).toContain('nothing was reset (reply_not_withdrawn)')
  next = { status: 404, body: { detail: 'Not Found' } }
  expect((await run()).text).toContain('needs service 0.7.1): nothing was reset')
  next = 'down'
  const down = await run()
  expect(down.text).toContain('may be partly reset: run /reset-opportunities confirm again')
  expect(down.context).toBeUndefined()
  const preview = await $.command.run({ command: 'reset-opportunities' })
  expect(preview.text).toContain('Nothing was reset.')
})

test('/reset-opportunities: a run another plugin, a schedule or a peer session starts is refused before any call', OPTIONS, async () => {
  let fetches = 0
  const stub = { http: { fetch: async () => { fetches += 1; throw new Error('no call expected') } } } as any
  for (const kind of ['plugin', 'scheduled-trigger', 'peer', 'channel']) {
    const r = await resetCommand(stub, { command: 'reset-opportunities', args: 'confirm', origin: { kind } } as any, OPTIONS.options, 'Elena Brooks')
    expect(r.text).toContain('runs only when an RM types it')
  }
  expect(fetches).toBe(0)
  const typed = await resetCommand(stub, { command: 'reset-opportunities', args: 'confirm', origin: { kind: 'composer' } } as any, OPTIONS.options, 'Elena Brooks')
  expect(typed.text).toContain('did not answer in time')
  expect(fetches).toBe(1)
})

// ------------------------------------------------------------------ the sittings and the bulk run (Dec 6, 2026)

const SITTINGS = { current: null, sittings: [
  { name: 'day-1', in_force: true, date: '2026-11-30', weekday: 'Monday', title: 'Day 1: five leads', leads: ['opp-riverbend-2026-001', 'opp-maumee-valley-2026-001'] },
  { name: 'day-2', in_force: true, date: '2026-12-02', weekday: 'Wednesday', title: 'Day 2: the replies', leads: ['opp-riverbend-2026-001', 'opp-great-lakes-2026-001', 'opp-falls-city-2026-001', 'opp-maumee-valley-2026-001', 'opp-allegheny-sign-2026-001'],
    sets_up: 'The five leads are set to the end of day 1: Riverbend\'s memo is drafted, and a request to each of the other four borrowers is recorded as sent on November 30, 2026. The replies of Falls City and Great Lakes are in the mailbox, not collected. After a request is recorded as sent, no reply is put into the mailbox. Every other lead is emptied; a lead that exists only in a sitting goes.',
    mail_waiting: 2, start: { after: 'day-1', estimate_minutes: 6, state: 'stored', how: 'replayed' } },
  { name: 'day-3', in_force: true, date: '2026-12-07', weekday: 'Monday', title: 'Day 3: the flags', leads: ['opp-riverbend-2026-001', 'opp-great-lakes-2026-001', 'opp-falls-city-2026-001', 'opp-maumee-valley-2026-001', 'opp-allegheny-sign-2026-001'],
    sets_up: 'The five leads are set to the end of day 2: the memos of Riverbend, Falls City and Great Lakes are drafted, and the requests to Maumee Valley and Allegheny Sign are recorded as sent on November 30, 2026. The reply of Allegheny Sign is in the mailbox, not collected. After a message is recorded as sent, no reply is put into the mailbox. Every other lead is emptied; a lead that exists only in a sitting goes.',
    mail_waiting: 1, start: { after: 'day-2', plays: ['day-2'], estimate_minutes: 3, state: 'stored', how: 'captured' } },
  { name: 'day-4', in_force: false, date: '2026-12-14', weekday: 'Monday', title: 'Day 4', leads: [] },
] }
// the service's answer to "day-2 confirm" when the end of day 1 is stored (service 0.11.0)
const SAT2 = { reset: true, actor: 'Elena Brooks', count: 5, sitting: { name: 'day-2', date: '2026-12-02' }, removed: [], mail_waiting: 2,
  start: { after: 'day-1', estimate_minutes: 6, state: 'stored', how: 'replayed' }, opportunities: [
    { opportunity_id: 'opp-riverbend-2026-001', borrower: 'Riverbend Roofing Systems, Inc.', restored: true, mail_placed: 0, mail_kind: null },
    { opportunity_id: 'opp-great-lakes-2026-001', borrower: 'Great Lakes Print & Packaging, Inc.', restored: true, mail_placed: 1, mail_kind: 'reply' },
    { opportunity_id: 'opp-falls-city-2026-001', borrower: 'Falls City Catering Company, Inc.', restored: true, mail_placed: 1, mail_kind: 'reply' },
    { opportunity_id: 'opp-maumee-valley-2026-001', borrower: 'Maumee Valley Machine Works, Inc.', restored: true, mail_placed: 0, mail_kind: null },
    { opportunity_id: 'opp-allegheny-sign-2026-001', borrower: 'Allegheny Sign & Lighting, Inc.', restored: true, mail_placed: 0, mail_kind: null },
  ] }
// the service's answer to "day-3 confirm" when the end of day 2 is stored (service 0.13.0)
const SAT3 = { ...SAT2, sitting: { name: 'day-3', date: '2026-12-07' }, mail_waiting: 1,
  start: { after: 'day-2', plays: ['day-2'], estimate_minutes: 3, state: 'stored', how: 'captured' },
  opportunities: SAT2.opportunities.map(o => (o.opportunity_id === 'opp-allegheny-sign-2026-001' ? { ...o, mail_placed: 1, mail_kind: 'reply' } : { ...o, mail_placed: 0, mail_kind: null })) }
const SAT = { reset: true, actor: 'Elena Brooks', count: 2, sitting: { name: 'day-1', date: '2026-11-30' }, removed: [], opportunities: [
  { opportunity_id: 'opp-riverbend-2026-001', borrower: 'Riverbend Roofing Systems, Inc.', mail_placed: 0 },
  { opportunity_id: 'opp-maumee-valley-2026-001', borrower: 'Maumee Valley Machine Works, Inc.', mail_placed: 1 },
] }

test('/reset-opportunities day-1: it lists what the sitting sets up; with confirm the service sets it, under the RM', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  restService(on, fetched, f => (f.method === 'GET' ? { status: 200, body: SITTINGS } : { status: 200, body: SAT }))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const preview = await $.command.run({ command: 'reset-opportunities', args: 'day-1' })
  expect(preview.text).toContain('This sets up the sitting day-1 for every RM: Monday, November 30, 2026 becomes the service\'s today')
  expect(preview.text).toContain('- opp-maumee-valley-2026-001')
  expect(preview.text).toContain('Type /reset-opportunities day-1 confirm to go ahead.')
  expect(fetched.every(f => f.method === 'GET')).toBe(true)

  // "day-1 confirm" is a reset, not a request for the listing (it was, before 0.9.0)
  const done = await $.command.run({ command: 'reset-opportunities', args: 'Day-1  confirm' })
  expect(done.text).toContain('Reset by Elena Brooks to the sitting day-1, Monday, November 30, 2026: 2 leads with mail waiting, nothing pulled.')
  expect(done.text).toContain('Maumee Valley Machine Works, Inc.: its first mail is in the mailbox')
  expect(done.context?.[0]).toContain('its today is Monday, November 30, 2026')
  const post = fetched.at(-1)!
  expect(`${post.method} ${post.url}`).toBe('POST http://127.0.0.1:8765/api/v1/admin/opportunities/reset')
  expect(post.body).toEqual({ actor: 'Elena Brooks', sitting: 'day-1' })
  expect(post.auth).toBe('Bearer test-token')
  expect(calls.length).toBe(0)
  expect(ran.length).toBe(0)
})

test('/reset-opportunities with a sitting that is not set up, or an unknown word: the sittings are listed, nothing is reset', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  let sittings: { status: number; body: unknown } = { status: 200, body: SITTINGS }
  restService(on, fetched, f => (f.method === 'GET' ? sittings : { status: 500, body: {} }))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const args of ['day-4 confirm', 'day-5', 'everything', 'day-1 now', 'day-3 now']) {
    const r = await $.command.run({ command: 'reset-opportunities', args })
    expect(r.text).toContain('Nothing was reset. The sittings there are:')
    expect(r.text).toContain('- day-1: Monday, November 30, 2026, Day 1: five leads')
    expect(r.text).toContain('- day-2: Wednesday, December 2, 2026, Day 2: the replies')
    expect(r.text).not.toContain('Day 2: the replies (not set up')
    expect(r.text).toContain('- day-3: Monday, December 7, 2026, Day 3: the flags')
    expect(r.text).not.toContain('Day 3: the flags (not set up')
    expect(r.text).toContain('- day-4: Monday, December 14, 2026, Day 4 (not set up on this service yet)')
  }
  expect(fetched.some(f => f.method === 'POST')).toBe(false)
  // an older service: no sittings
  sittings = { status: 404, body: { detail: 'Not Found' } }
  expect((await $.command.run({ command: 'reset-opportunities', args: 'day-1 confirm' })).text).toContain('needs service 0.9.0): nothing was reset')
  expect(fetched.some(f => f.method === 'POST')).toBe(false)
})

// ------------------------------------------------------------------ day 2 (Dec 8, 2026, stage 2)

test('/reset-opportunities day-2: the end of day 1 with two replies waiting, in the listing, the result and the note', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  restService(on, fetched, f => (f.method === 'GET' ? { status: 200, body: SITTINGS } : { status: 200, body: SAT2 }))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const preview = await $.command.run({ command: 'reset-opportunities', args: 'day-2' })
  expect(preview.text).toContain('This sets up the sitting day-2 for every RM: Wednesday, December 2, 2026 becomes the service\'s today')
  expect(preview.text).toContain('The five leads are set to the end of day 1: Riverbend\'s memo is drafted, and a request to each of the other four borrowers is recorded as sent on November 30, 2026. The replies of Falls City and Great Lakes are in the mailbox, not collected.')
  expect(preview.text).toContain('After a request is recorded as sent, no reply is put into the mailbox.')
  expect(preview.text).not.toContain('goes back to "mail waiting"')
  expect(preview.text).not.toContain('by script')                 // stored: the reset takes seconds, nothing to say
  expect(preview.text).toContain('Type /reset-opportunities day-2 confirm to go ahead.')
  expect(fetched.every(f => f.method === 'GET')).toBe(true)

  const done = await $.command.run({ command: 'reset-opportunities', args: 'day-2 confirm' })
  expect(done.text.split('\n')[0]).toBe('Reset by Elena Brooks to the sitting day-2, Wednesday, December 2, 2026: 5 leads at the end of day 1, 2 of them with mail waiting.')
  expect(done.text).toContain('- Falls City Catering Company, Inc.: its reply is in the mailbox')
  expect(done.text).toContain('- Great Lakes Print & Packaging, Inc.: its reply is in the mailbox')
  for (const lead of ['Riverbend Roofing Systems, Inc.', 'Maumee Valley Machine Works, Inc.', 'Allegheny Sign & Lighting, Inc.']) {
    expect(done.text.split('\n')).toContain(`- ${lead}`)          // the other three get no such line
  }
  expect(done.text).not.toContain('first mail')
  expect(done.text).not.toContain('nothing pulled')
  expect(done.context?.[0]).toBe('The RM ran /reset-opportunities day-2: the pre-screen service is at the start of the sitting day-2, and its today is Wednesday, December 2, 2026. The leads stand where day 1 left them, and two of them have mail waiting. Everything earlier in this conversation about any lead (documents, checks, decisions, figures, requests, the memo) no longer holds. Use the service\'s date as today, not the date you know from elsewhere. Read the leads again before saying anything about them.')
  const post = fetched.at(-1)!
  expect(`${post.method} ${post.url}`).toBe('POST http://127.0.0.1:8765/api/v1/admin/opportunities/reset')
  expect(post.body).toEqual({ actor: 'Elena Brooks', sitting: 'day-2' })
  expect(calls.length).toBe(0)
  expect(ran.length).toBe(0)
})

test('/reset-opportunities day-2 where the end of day 1 is not stored yet: the listing says how long and what the build does, the first confirm starts it', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  let start: Record<string, unknown> = { after: 'day-1', estimate_minutes: 6, state: 'missing', would: 'replay' }
  let answer: { status: number; body: unknown } = { status: 202, body: { reset: false, actor: 'Elena Brooks', sitting: { name: 'day-2', date: '2026-12-02' },
    preparing: { after: 'day-1', estimate_minutes: 6, state: 'preparing', step: 'the bulk run of day-1: 2 of 5 leads', by: 'Elena Brooks' } } }
  restService(on, fetched, f => (f.method === 'GET'
    ? { status: 200, body: { ...SITTINGS, sittings: SITTINGS.sittings.map(x => (x.name === 'day-2' ? { ...x, start } : x)) } }
    : answer))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const preview = await $.command.run({ command: 'reset-opportunities', args: 'day-2' })
  expect(preview.text).toContain('The end of day 1 is not stored on this service yet. The first confirm builds it: the service plays day 1 by script, about 6 minutes. The build plays on the leads of every RM, and what they hold now is lost once it is stored. Until then no lead can be worked on. Then type /reset-opportunities day-2 confirm again; from then on the reset takes seconds.')
  expect(preview.text).toContain('Type /reset-opportunities day-2 confirm to go ahead.')

  const first = await $.command.run({ command: 'reset-opportunities', args: 'day-2 confirm' })
  expect(first.text).toContain('The sitting is not set up yet.')
  expect(first.text).toContain('The build plays on the leads of every RM, and what they hold now is lost once it is stored.')
  expect(first.text).toContain('it plays day 1 by script, about 6 minutes in all (now: the bulk run of day-1: 2 of 5 leads)')
  expect(first.text).toContain('type /reset-opportunities day-2 confirm again')
  expect(first.text).not.toContain('Reset by')
  expect(first.context?.[0]).toContain('the sitting is not set up yet')
  expect(first.context?.[0]).toContain('on the leads of every RM, about 6 minutes; what the leads held before is lost once it is stored')
  expect(first.context?.[0]).toContain('do not read or work on a lead')

  // while it is built, the listing says so; another reset is refused in plain words
  start = { after: 'day-1', estimate_minutes: 6, state: 'preparing', step: 'the decisions of day-1', by: 'Elena Brooks' }
  expect((await $.command.run({ command: 'reset-opportunities', args: 'day-2' })).text)
    .toContain('The end of day 1 is being built on this service now (the decisions of day-1): about 6 minutes in all. The build plays on the leads of every RM, and what they hold now is lost once it is stored. Until then')
  answer = { status: 409, body: { error: { code: 'sitting_preparing', message: 'x', sitting: 'day-2', start } } }
  expect((await $.command.run({ command: 'reset-opportunities', args: 'confirm' })).text)
    .toBe('prescreen: This reset was not made: the start of the sitting day-2 is being built on this service (about 6 minutes in all). The build plays on the leads of every RM, and what they hold now is lost once it is stored. /reset-opportunities day-2 shows when it is stored.')

  // the leads already stand at the end of day 1 (it was run by hand): the confirm keeps them, no replay
  start = { after: 'day-1', estimate_minutes: 6, state: 'missing', would: 'capture' }
  const kept = (await $.command.run({ command: 'reset-opportunities', args: 'day-2' })).text
  expect(kept).toContain('The leads stand there now, so the confirm keeps them as the stored start and resets at once.')
  expect(kept).not.toContain('by script')
  // [Dec 17, part 4] a build that failed is named with its whole reason and what became of the leads, and the next
  // confirm builds again
  const why = `${'Maumee Valley Machine Works, Inc.: 7 of 7 | DSCR 1.29x | Ready for the numbers; '.repeat(5)}(the day ends with: the last word)`
  const listed = async (more: object) => {
    start = { after: 'day-1', estimate_minutes: 6, state: 'failed', would: 'replay', error: why, ...more }
    return (await $.command.run({ command: 'reset-opportunities', args: 'day-2' })).text
  }
  expect(await listed({ leads: 'restored' })).toContain(`The last build of the end of day 1 failed: ${why}. The leads are as they were before it. The first confirm builds it: `)
  expect(await listed({ leads: 'left', reset_with: 'proactive-1' }))
    .toContain(`${why}. The leads stand where the build stopped: before anyone works on them, type /reset-opportunities proactive-1 confirm. The first confirm`)
  expect(await listed({ leads: 'left', reset_with: 'day-1', would: 'capture' })).toContain('type /reset-opportunities day-1 confirm. The leads stand there now')
  // the leads were reset since, and a service before 0.19.0, which says nothing of them
  for (const more of [{ leads: 'reset' }, {}]) expect(await listed(more)).toContain(`failed: ${why}. The first confirm builds it`)
  // no text on a build says that nothing is reset
  for (const text of [preview.text, first.text, first.context![0]!, await listed({ leads: 'restored' })]) expect(text).not.toMatch(/nothing was reset|resets nothing/i)
  expect(calls.length).toBe(0)
  expect(ran.length).toBe(0)
})

// ------------------------------------------------------------------ day 3 (Dec 10, 2026, stage 3)

test('/reset-opportunities day-3: the end of day 2 with one reply waiting, in the listing, the result and the note', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  let start: Record<string, unknown> | null = null
  let answer: { status: number; body: unknown } = { status: 200, body: SAT3 }
  const listing = () => ({ ...SITTINGS, sittings: SITTINGS.sittings.map(x => (x.name === 'day-3' && start ? { ...x, start } : x)) })
  restService(on, fetched, f => (f.method === 'GET' ? { status: 200, body: listing() } : answer))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const run = (args: string) => $.command.run({ command: 'reset-opportunities', args })

  const preview = await run('day-3')
  expect(preview.text).toContain('This sets up the sitting day-3 for every RM: Monday, December 7, 2026 becomes the service\'s today')
  expect(preview.text).toContain(SITTINGS.sittings[2]!.sets_up!)
  expect(preview.text).not.toContain('by script')
  expect(preview.text).toContain('Type /reset-opportunities day-3 confirm to go ahead.')
  expect(fetched.every(f => f.method === 'GET')).toBe(true)

  const done = await run('day-3 confirm')
  expect(done.text.split('\n')[0]).toBe('Reset by Elena Brooks to the sitting day-3, Monday, December 7, 2026: 5 leads at the end of day 2, 1 of them with mail waiting.')
  expect(done.text.split('\n').slice(1)).toEqual(['- Riverbend Roofing Systems, Inc.', '- Great Lakes Print & Packaging, Inc.', '- Falls City Catering Company, Inc.', '- Maumee Valley Machine Works, Inc.', '- Allegheny Sign & Lighting, Inc.: its reply is in the mailbox'])
  expect(done.context?.[0]).toBe('The RM ran /reset-opportunities day-3: the pre-screen service is at the start of the sitting day-3, and its today is Monday, December 7, 2026. The leads stand where day 2 left them, and one of them has mail waiting. Everything earlier in this conversation about any lead (documents, checks, decisions, figures, requests, the memo) no longer holds. Use the service\'s date as today, not the date you know from elsewhere. Read the leads again before saying anything about them.')
  expect(fetched.at(-1)!.body).toEqual({ actor: 'Elena Brooks', sitting: 'day-3' })

  // a service that has stored neither end: the build plays both days, and the texts say so
  start = { after: 'day-2', plays: ['day-1', 'day-2'], estimate_minutes: 9, state: 'missing', would: 'replay' }
  expect((await run('day-3')).text).toContain('The end of day 2 is not stored on this service yet. The first confirm builds it: the service plays day 1 and day 2 by script, about 9 minutes. The build plays on the leads of every RM, and what they hold now is lost once it is stored. Until then no lead can be worked on.')
  answer = { status: 202, body: { reset: false, actor: 'Elena Brooks', sitting: { name: 'day-3', date: '2026-12-07' }, preparing: { ...start, state: 'preparing', step: 'day-1: the reset' } } }
  const first = await run('day-3 confirm')
  expect(first.text).toContain('it plays day 1 and day 2 by script, about 9 minutes in all (now: day-1: the reset)')
  expect(first.context?.[0]).toContain('by playing day 1 and day 2 by script')
  // the leads stand at the end of day 2 (it was run by hand): kept and reset at once
  start = { after: 'day-2', plays: ['day-2'], estimate_minutes: 3, state: 'missing', would: 'capture' }
  expect((await run('day-3')).text).toContain('The leads stand there now, so the confirm keeps them as the stored start and resets at once.')
  expect(calls.length).toBe(0)
  expect(ran.length).toBe(0)
})

test('process_mail runs under the RM who gave the command, whatever the model typed', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__process_mail', actor: 'the assistant' })
  expect(r.deny).toBeUndefined()
  expect(ran.at(-1)?.actor).toBe('Elena Brooks')
  // the status and the brief only read: they pass untouched, with no read of their own
  await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__batch_status', batch_id: 'batch_1', done: 2, line_no: 7 })
  await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__pipeline_brief' })
  expect(ran.length).toBe(3)
  expect(calls.length).toBe(0)
})

// ------------------------------------------------------------------ the follow-ups (Dec 13, 2026, stage 2)

const CALL = 'mcp__plugin_prescreen_prescreen__record_call'
const RULE = 'mcp__plugin_prescreen_prescreen__reminder_rule'

test('[stage 2, 5.2] a call and the rule are recorded under the RM, whatever the model typed; with no turn known, nothing is refused', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const call = await $.tool.call({ tool: CALL, opportunity_id: 'opp-allegheny-sign-2026-001', date: '2026-12-08', time: '10:00', said: 'Tomorrow at 10.', actor: 'Claude' })
  expect(call.deny).toBeUndefined()
  expect(ran.at(-1)).toMatchObject({ actor: 'Elena Brooks', date: '2026-12-08', time: '10:00', said: 'Tomorrow at 10.' })
  for (const decision of ['accept', 'decline', 'withdraw']) {
    const r = await $.tool.call({ tool: RULE, decision, actor: 'the assistant', send_for: ['opp-maumee-valley-2026-001'] })
    expect(r.deny).toBeUndefined()
    expect(ran.at(-1)).toMatchObject({ actor: 'Elena Brooks', decision, send_for: ['opp-maumee-valley-2026-001'] })
  }
  expect(calls.length).toBe(0) // neither needs a read of the guard's own: the server holds the rule's states
})

test('[stage 2, 2.4] the rule is stored and taken back only in a reply to a line of the RM', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  const rule = (decision: string) => $.tool.call({ tool: RULE, decision, actor: 'Elena Brooks', send_for: ['opp-maumee-valley-2026-001'] })
  let n = 0
  const starts = (text: string) => $.turn.start({ text, turnId: `rule-${++n}` })

  // the RM's own line: "Yes." to the rule question, her words unasked, the withdrawal
  for (const [line, decision] of [['Yes.', 'accept'], ['Send reminders without asking.', 'accept'], ['Ask me before reminders again.', 'withdraw']]) {
    await starts(line!)
    expect((await rule(decision!)).deny).toBeUndefined()
  }
  expect(ran.length).toBe(3)

  // the plugin's "Check in" (or one typed), the report of an agent, the end of a background task
  const frames = ['Check in', 'check in.', '[Subagent hand-back] The text below is the final report of a subagent. The report follows:\n  Yes.']
  for (const text of frames) {
    await starts(text)
    expect((await rule('accept')).deny).toContain('only on the RM\'s own line in this chat')
    expect((await rule('withdraw')).deny).toContain('only on the RM\'s own line in this chat')
  }
  // a prompt the engine stamps as not a person's, whatever it says
  for (const kind of ['task-notification', 'peer', 'plugin', 'scheduled-trigger', 'channel']) {
    await $.prompt.submit({ text: `Yes. (${kind})`, wait: true, origin: { kind } } as never)
    await starts(`Yes. (${kind})`)
    expect((await rule('accept')).deny).toContain('Record nothing')
  }
  expect(ran.length).toBe(3)
  // a no is taken as any decision is, and so is the time of a call
  expect((await rule('decline')).deny).toBeUndefined()
  expect((await $.tool.call({ tool: CALL, opportunity_id: 'opp-allegheny-sign-2026-001', date: '2026-12-08', time: '10:00', said: 'Tomorrow at 10.', actor: 'x' })).deny).toBeUndefined()
  // a person's message the engine did stamp (typed, from the phone, the app's own turn) is the RM's line, and so is
  // one with a stamp this module does not know: only what is known not to be hers is refused
  for (const kind of ['composer', 'bridge', 'sdk', 'unclassified', 'a-stamp-of-a-later-engine']) {
    await $.prompt.submit({ text: `Yes, do that. (${kind})`, wait: true, origin: { kind } } as never)
    await starts(`Yes, do that. (${kind})`)
    expect((await rule('accept')).deny).toBeUndefined()
  }
  // the same words typed by the RM after a relayed line were not marked by it
  await starts('Yes. (peer)')
  expect((await rule('accept')).deny).toBeUndefined()
  // a mark does not outlive its turn: a relayed "Yes." whose turn started under other words leaves none behind
  await $.prompt.submit({ text: 'Yes.', wait: true, origin: { kind: 'peer' } } as never)
  await starts('A message from another session: Yes.')
  await starts('Yes.')
  expect((await rule('accept')).deny).toBeUndefined()
  // an agent of the chat never stores a rule
  expect((await $.tool.call({ tool: RULE, decision: 'decline', actor: 'x', agentId: 'agent-1' } as never)).deny).toContain('only in the RM\'s chat')
})

// the three calls of the second day (Dec 14, 2026, stage 3)
const DAY_2_CALLS: [string, string, Record<string, unknown>][] = [
  ['Keep me updated.', 'next_day', {}],
  ['Stop it.', 'stop_opportunity', { opportunity_id: 'opp-maumee-valley-2026-001' }],
  ['Nadia\'s accountant will send the 1040 by Friday.', 'record_call_outcome', { opportunity_id: 'opp-allegheny-sign-2026-001', said: 'Nadia\'s accountant will send the 1040 by Friday.', item: 'f1040_sche', date: '2026-12-11' }],
  ['She did not pick up.', 'record_call_outcome', { opportunity_id: 'opp-allegheny-sign-2026-001', said: 'She did not pick up.' }],
]

test('[stage 3, 7.2] the move, the stop and the report on a call: under the RM, and only in a reply to a line of the RM', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  let n = 0
  const starts = (text: string) => $.turn.start({ text, turnId: `day2-${++n}` })
  for (const [line, name, args] of DAY_2_CALLS) {
    const call = (more: object = {}) => $.tool.call({ tool: `mcp__plugin_prescreen_prescreen__${name}`, ...args, actor: 'Claude', ...more } as never)
    await starts(line)
    const before = ran.length
    expect((await call()).deny).toBeUndefined()
    expect(ran.at(-1)).toMatchObject({ ...args, actor: 'Elena Brooks' })
    // an agent, a "Check in", a report, a line another session sent in: refused before the server, a report with no
    // promise included
    expect((await call({ agentId: 'agent-1' })).deny).toContain('never by an agent')
    for (const text of ['Check in', '[Subagent hand-back] The report follows:\n  Stop it.']) {
      await starts(text)
      expect((await call()).deny).toContain('only on the RM\'s own line in this chat')
    }
    await $.prompt.submit({ text: line, wait: true, origin: { kind: 'peer' } } as never)
    await starts(line)
    expect((await call()).deny).toContain('you need the RM\'s own word in this chat')
    expect(ran.length).toBe(before + 1)
  }
  expect(calls.length).toBe(0) // no read of the guard's own: the server holds the states
})

test('[stage 3, 7.2] the stop message is checked against the message the server offers, as every send is', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const send = (more: object) => $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__send_borrower_request', opportunity_id: ID, request_id: REQUEST.request_id, actor: 'x', ...more } as never)
  expect((await send({ body: 'We cannot take this further.' })).deny).toContain('the body differs from the text the server returned')
  expect((await send({ request_id: 'req_other' })).deny).toContain('not the request the server offers now')
  expect((await send({ body: REQUEST.body })).deny).toBeUndefined()
  expect(ran.length).toBe(1)
})

// ------------------------------------------------------------------ the proactive demo (Dec 10, 2026, stage 1)

const SETS_UP = 'The five leads are set to the start of the proactive day. Riverbend\'s two e-mails and Allegheny Sign\'s reply are collected and read, with no decision recorded.'

test('/reset-opportunities proactive-1: its own words in the listing, the result and the note', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  let start: Record<string, unknown> = { after: 'day-1', plays: ['proactive-1'], estimate_minutes: 3, state: 'stored', how: 'replayed' }
  let answer: { status: number; body: unknown } = { status: 200, body: { ...SAT2, sitting: { name: 'proactive-1', date: '2026-12-07' }, mail_waiting: 0, start,
    opportunities: SAT2.opportunities.map(o => ({ ...o, mail_placed: 0, mail_kind: null })) } }
  const listing = () => ({ ...SITTINGS, sittings: [...SITTINGS.sittings, { name: 'proactive-1', in_force: true, date: '2026-12-07', weekday: 'Monday', title: 'The proactive day', leads: [ID], sets_up: SETS_UP, mail_waiting: 0, proactive: true, start }] })
  restService(on, fetched, f => (f.method === 'GET' ? { status: 200, body: listing() } : answer))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const run = (args: string) => $.command.run({ command: 'reset-opportunities', args })

  const preview = await run('proactive-1')
  expect(preview.text).toContain('This sets up the sitting proactive-1 for every RM: Monday, December 7, 2026 becomes the service\'s today')
  expect(preview.text).toContain(SETS_UP)
  expect(preview.text).not.toContain('by script')
  const done = await run('proactive-1 confirm')
  expect(done.text.split('\n')[0]).toBe('Reset by Elena Brooks to the sitting proactive-1, Monday, December 7, 2026: 5 leads, 2 of them read this morning, none with mail waiting.')
  expect(done.text).not.toContain('mailbox')
  expect(done.context?.[0]).toBe('The RM ran /reset-opportunities proactive-1: the pre-screen service is at the start of the sitting proactive-1, and its today is Monday, December 7, 2026. Two leads were read this morning, four requests are on record, and no lead has mail waiting. Everything earlier in this conversation about any lead (documents, checks, decisions, figures, requests, the memo) no longer holds. Use the service\'s date as today, not the date you know from elsewhere. Read the leads again before saying anything about them.')
  expect(fetched.at(-1)!.body).toEqual({ actor: 'Elena Brooks', sitting: 'proactive-1' })

  // where the start is not stored yet: what the first confirm does, and how long it takes
  start = { after: 'day-1', plays: ['day-1', 'proactive-1'], estimate_minutes: 9, state: 'missing', would: 'replay' }
  expect((await run('proactive-1')).text).toContain('The start of proactive-1 is not stored on this service yet. The first confirm builds it: the service plays day 1 and the early run of the day by script, about 9 minutes. The build plays on the leads of every RM, and what they hold now is lost once it is stored. Until then no lead can be worked on.')
  answer = { status: 202, body: { reset: false, actor: 'Elena Brooks', sitting: { name: 'proactive-1', date: '2026-12-07' }, preparing: { ...start, state: 'preparing', step: 'day-1: the reset' } } }
  expect((await run('proactive-1 confirm')).text).toContain('The sitting is not set up yet. The start of proactive-1 is not stored on this service, so the service is building it now: it plays day 1 and the early run of the day by script, about 9 minutes in all')
})

test('[stage 3, 1.8] /reset-opportunities proactive-2: day 2, a start for tests, and none of the sentences of proactive-1', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  const DAY_2_UP = 'Day 2 of the proactive demo, Wednesday, December 9, 2026: the five leads as the main day 1 and the move to day 2 leave them. A start for tests.'
  let start: Record<string, unknown> = { after: 'proactive-1', plays: ['proactive-1'], estimate_minutes: 3, state: 'stored', how: 'replayed' }
  let answer: { status: number; body: unknown } = { status: 200, body: { ...SAT2, sitting: { name: 'proactive-2', date: '2026-12-09' }, mail_waiting: 0, start,
    opportunities: SAT2.opportunities.map(o => ({ ...o, mail_placed: 0, mail_kind: null })) } }
  let stored = false
  const row = (name: string, date: string, day: number, more: object) => ({ name, in_force: true, date, title: name, leads: [ID], mail_waiting: 0, proactive: true, day, ...more })
  const listing = () => ({ ...SITTINGS, sittings: [...SITTINGS.sittings, row('proactive-1', '2026-12-07', 1, { sets_up: SETS_UP, start: { state: 'stored' }, next_day: { name: 'proactive-2', stored } }), row('proactive-2', '2026-12-09', 2, { sets_up: DAY_2_UP, start })] })
  restService(on, fetched, f => (f.method === 'GET' ? { status: 200, body: listing() } : answer))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const run = async (args: string) => (await $.command.run({ command: 'reset-opportunities', args })) as { text: string; context?: string[] }

  const preview = await run('proactive-2')
  expect(preview.text).toContain('This sets up the sitting proactive-2 for every RM: Wednesday, December 9, 2026 becomes the service\'s today')
  expect(preview.text).toContain(DAY_2_UP)
  const done = await run('proactive-2 confirm')
  expect(done.text.split('\n')[0]).toBe('Reset by Elena Brooks to the sitting proactive-2, Wednesday, December 9, 2026: day 2 of the proactive demo, a start for tests. 5 leads as the main day 1 and the move leave them, none with mail waiting.')
  expect(done.context?.[0]).toContain('its today is Wednesday, December 9, 2026. The leads stand where the first day of the proactive demo and the move to this day leave them, and no lead has mail waiting.')
  for (const text of [preview.text, done.text, done.context![0]!]) {
    expect(text).not.toContain('this morning')
    expect(text).not.toContain('four requests')
  }
  expect(fetched.at(-1)!.body).toEqual({ actor: 'Elena Brooks', sitting: 'proactive-2' })

  // the listing of day 1 says when the move would wait for IDP, and nothing once the replies are read
  expect((await run('proactive-1')).text).toContain('type /reset-opportunities proactive-2 confirm once and then set up this sitting')
  stored = true
  expect((await run('proactive-1')).text).not.toContain('Keep me updated')

  start = { after: 'proactive-1', plays: ['day-1', 'proactive-1'], estimate_minutes: 12, state: 'missing', would: 'replay' }
  expect((await run('proactive-2')).text).toContain('the service plays day 1 and the first day of the proactive demo by script, about 12 minutes')
  answer = { status: 202, body: { reset: false, actor: 'Elena Brooks', sitting: { name: 'proactive-2', date: '2026-12-09' }, preparing: { ...start, state: 'preparing', step: 'day-1: the reset' } } }
  expect((await run('proactive-2 confirm')).text).toContain('The sitting is not set up yet. The start of proactive-2 is not stored on this service')
})

test('[stage 4, 1.5] /reset-opportunities proactive-3: day 3, a start for tests, built on the days before it', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  const DAY_2_UP = 'Day 2 of the proactive demo, Wednesday, December 9, 2026: the five leads as the main day 1 and the move to day 2 leave them. A start for tests.'
  const DAY_3_UP = 'Day 3 of the proactive demo, Monday, December 14, 2026: the five leads as the main days 1 and 2 and the two moves leave them. A start for tests; in the demo each day follows the one before on "Keep me updated.".'
  let start: Record<string, unknown> = { after: 'proactive-2', plays: ['proactive-2'], estimate_minutes: 2, state: 'stored', how: 'replayed' }
  let answer: { status: number; body: unknown } = { status: 200, body: { ...SAT2, sitting: { name: 'proactive-3', date: '2026-12-14' }, mail_waiting: 0, start,
    opportunities: SAT2.opportunities.map(o => ({ ...o, mail_placed: 0, mail_kind: null })) } }
  const row = (name: string, date: string, day: number, more: object) => ({ name, in_force: true, date, title: name, leads: [ID], mail_waiting: 0, proactive: true, day, ...more })
  // the service lists no next day for proactive-2: the move to day 3 brings no mail, so there is nothing to read before
  const listing = () => ({ ...SITTINGS, sittings: [...SITTINGS.sittings, row('proactive-1', '2026-12-07', 1, { sets_up: SETS_UP, start: { state: 'stored' }, next_day: { name: 'proactive-2', stored: true } }),
    row('proactive-2', '2026-12-09', 2, { sets_up: DAY_2_UP, start: { state: 'stored' } }), row('proactive-3', '2026-12-14', 3, { sets_up: DAY_3_UP, start })] })
  restService(on, fetched, f => (f.method === 'GET' ? { status: 200, body: listing() } : answer))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const run = async (args: string) => (await $.command.run({ command: 'reset-opportunities', args })) as { text: string; context?: string[] }

  const preview = await run('proactive-3')
  expect(preview.text).toContain('This sets up the sitting proactive-3 for every RM: Monday, December 14, 2026 becomes the service\'s today')
  expect(preview.text).toContain(DAY_3_UP)
  expect(preview.text).toContain('Type /reset-opportunities proactive-3 confirm to go ahead.')
  const done = await run('proactive-3 confirm')
  expect(done.text.split('\n')[0]).toBe('Reset by Elena Brooks to the sitting proactive-3, Monday, December 14, 2026: day 3 of the proactive demo, a start for tests. 5 leads as the main days 1 and 2 and the moves leave them, none with mail waiting.')
  expect(done.context?.[0]).toContain('its today is Monday, December 14, 2026. The leads stand where the first two days of the proactive demo and the moves up to this day leave them, and no lead has mail waiting.')
  for (const text of [preview.text, done.text, done.context![0]!]) {
    expect(text).not.toContain('this morning')
    expect(text).not.toContain('four requests')
  }
  expect(fetched.at(-1)!.body).toEqual({ actor: 'Elena Brooks', sitting: 'proactive-3' })
  // no line on replies of a next day still to be read: neither for day 2, whose move brings no mail, nor for day 3
  for (const name of ['proactive-2', 'proactive-3']) expect((await run(name)).text).not.toContain('Keep me updated" will wait for IDP')

  // the build names each day it plays by its number: the second day alone, or every day before it on a fresh service
  start = { after: 'proactive-2', plays: ['proactive-2'], estimate_minutes: 2, state: 'missing', would: 'replay' }
  expect((await run('proactive-3')).text).toContain('The start of proactive-3 is not stored on this service yet. The first confirm builds it: the service plays the second day of the proactive demo by script, about 2 minutes.')
  start = { after: 'proactive-2', plays: ['day-1', 'proactive-1', 'proactive-2'], estimate_minutes: 14, state: 'missing', would: 'replay' }
  expect((await run('proactive-3')).text).toContain('the service plays day 1, the first day of the proactive demo and the second day of the proactive demo by script, about 14 minutes')
  answer = { status: 202, body: { reset: false, actor: 'Elena Brooks', sitting: { name: 'proactive-3', date: '2026-12-14' }, preparing: { ...start, state: 'preparing', step: 'proactive-2: the move to the next day' } } }
  const first = await run('proactive-3 confirm')
  expect(first.text).toContain('The sitting is not set up yet. The start of proactive-3 is not stored on this service, so the service is building it now: it plays day 1, the first day of the proactive demo and the second day of the proactive demo by script, about 14 minutes in all (now: proactive-2: the move to the next day)')
  expect(first.context?.[0]).toContain('by playing day 1, the first day of the proactive demo and the second day of the proactive demo by script on the leads of every RM')
  // a build that failed and could not put the leads back names the reset the service gives: the first day of the demo
  start = { after: 'proactive-2', plays: ['proactive-2'], estimate_minutes: 2, state: 'failed', would: 'replay', error: 'the bulk run did not finish in time', leads: 'left', reset_with: 'proactive-1' }
  expect((await run('proactive-3')).text).toContain('The last build of the start of proactive-3 failed: the bulk run did not finish in time. The leads stand where the build stopped: before anyone works on them, type /reset-opportunities proactive-1 confirm.')
  expect(calls.length).toBe(0)
  expect(ran.length).toBe(0)
})

test('[stage 4, 1.1] next_day carries the chat it is called in, whatever the model passed, and only after the checks', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  on('session.id', () => ({ value: 'the chat of day 2' }) as never)
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  const NEXT_DAY = 'mcp__plugin_prescreen_prescreen__next_day'
  await $.turn.start({ text: 'Keep me updated.', turnId: 'd3-1' })
  expect((await $.tool.call({ tool: NEXT_DAY, actor: 'Claude' } as never)).deny).toBeUndefined()
  expect(ran.at(-1)).toMatchObject({ actor: 'Elena Brooks', chat: 'the chat of day 2' })
  expect((await $.tool.call({ tool: NEXT_DAY, actor: 'Claude', chat: 'the chat of day 1' } as never)).deny).toBeUndefined()
  expect(ran.at(-1)).toMatchObject({ actor: 'Elena Brooks', chat: 'the chat of day 2' })
  // a call the guard refuses never reaches the server, with or without a chat
  await $.turn.start({ text: 'Check in', turnId: 'd3-2' })
  expect((await $.tool.call({ tool: NEXT_DAY, actor: 'Claude', chat: 'the chat of day 2' } as never)).deny).toContain('only on the RM\'s own line in this chat')
  expect((await $.tool.call({ tool: NEXT_DAY, actor: 'Claude', agentId: 'agent-1' } as never)).deny).toContain('never by an agent')
  expect(ran.length).toBe(2)
  // no other tool gets a chat it did not have
  await $.turn.start({ text: 'Stop it.', turnId: 'd3-3' })
  await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__stop_opportunity', opportunity_id: ID, actor: 'Claude' } as never)
  expect(ran.at(-1)).not.toHaveProperty('chat')
  expect(calls.length).toBe(0)
})

test('[stage 4, 1.1] an engine that gives no chat id: the move goes to the service without one, never with the model\'s', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  server(on, d, calls, ran)
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  await $.turn.start({ text: 'Keep me updated.', turnId: 'd3-4' })
  expect((await $.tool.call({ tool: 'mcp__plugin_prescreen_prescreen__next_day', actor: 'Claude', chat: 'invented' } as never)).deny).toBeUndefined()
  expect(ran.at(-1)).toMatchObject({ actor: 'Elena Brooks' })
  expect(ran.at(-1)!.chat).toBeUndefined()
})

type Now = { surfaces: string[]; messages: unknown[]; id: string; status: { status: number; body: unknown }; result?: unknown; rest?: (f: Fetch) => { status: number; body: unknown }; terminal?: boolean; notes?: string[] }

// what the engine's environment says of its host: the desktop app, on screen or not; `claude -p`
const APP = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }
const HEADLESS = { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }

// the session as a host runs it (the desktop app, `claude -p`), its timer moved by the test. `now.result` is what
// the server answers a tool call with
async function hosted($: any, on: any, now: Now, said: string[], fetched: Fetch[], env: Record<string, string> = HEADLESS) {
  const clock = mock.clock(on)
  mock.env(on, env)
  on('tool.call', () => ({ result: {}, text: JSON.stringify(now.result ?? {}) }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: now.surfaces }))
  on('session.messages', () => ({ value: now.messages }))
  on('session.id', () => ({ value: now.id }))
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))
  on('prompt.submit', (_: unknown, e: any) => {
    said.push(e.text)
    now.notes?.push(...(e.context ?? []))
    return { text: e.text }
  })
  // the timer's read, and where a test gives one, the routes of the reset
  restService(on, fetched, f => (f.url.endsWith('/api/v1/proactive') || !now.rest ? now.status : now.rest(f)))
  await $.session.start({ cwd: '/', surface: now.terminal ? 'terminal' : null, isInteractive: now.terminal === true })
  return (seconds: number) => clock.advance(seconds * 1000)
}
const GIVEN = (opening: unknown, notices: string[] = [], idle?: number) => ({ status: 200, body: { active: true, sitting: 'proactive-1', opening, notices: notices.map(id => ({ id, kind: 'arrival' })), ...(idle === undefined ? {} : { idle_seconds: idle }) } })
const NOT_YET = GIVEN({ given: false, chat: null })

test('[Dec 11, part 2] the hook submits "Morning brief" in no chat', OPTIONS, async ($, on) => {
  // a new chat of the desktop app, on screen, nothing typed in it, the opening not given: what 0.14.0 opened
  const now: Now = { surfaces: ['desktop'], messages: [], id: 'chat-1', status: NOT_YET }
  const said: string[] = []
  const fetched: Fetch[] = []
  const pass = await hosted($, on, now, said, fetched, APP)
  await pass(120)
  // a chat that another chat has just started: its task is on its way, and no second opening comes beside it
  now.surfaces = []
  await pass(60)
  await $.turn.start({ text: 'Morning brief', turnId: 'task' })
  await pass(60)
  await $.turn.complete({ turnId: 'task', reason: 'answer', answer: 'Good morning, Elena.', durationMs: 1 } as never)
  now.status = GIVEN({ given: true, chat: 'chat-1' })
  await pass(120)
  expect(said).toEqual([])
  expect(fetched.length).toBeGreaterThan(4) // the timer runs all the same: this chat may become the day's chat
  expect(fetched.every(f => f.method === 'GET' && f.url === 'http://127.0.0.1:8765/api/v1/proactive' && f.auth === 'Bearer test-token')).toBe(true)
})

// the service's side of a reset, for the chat of the reset
const PROACTIVE = { name: 'proactive-1', in_force: true, date: '2026-12-07', weekday: 'Monday', title: 'The proactive day', leads: [ID], sets_up: SETS_UP, mail_waiting: 0, proactive: true, start: { after: 'day-1', plays: ['proactive-1'], estimate_minutes: 3, state: 'stored', how: 'replayed' } }
const RESET_DONE = { status: 200, body: { ...SAT2, sitting: { name: 'proactive-1', date: '2026-12-07' }, mail_waiting: 0, opportunities: SAT2.opportunities.map(o => ({ ...o, mail_placed: 0, mail_kind: null })) } }
const OPEN = 'Open the day: Monday, December 7, 2026'
// the reset's routes: the listing of the sittings and of the leads, and what the reset itself answers
const resets = (answer: { status: number; body: unknown }) => (f: Fetch) =>
  f.method === 'POST' ? answer : f.url.endsWith('/sittings') ? { status: 200, body: { ...SITTINGS, sittings: [...SITTINGS.sittings, PROACTIVE] } } : { status: 200, body: LIST }

test('[Dec 11, part 1] the reset of proactive-1 is done: "Open the day: <date>" once, in the chat of the reset, and no other reset opens a day', OPTIONS, async ($, on) => {
  const now: Now = { surfaces: ['desktop'], messages: [], id: 'chat-a', status: NOT_YET, rest: resets(RESET_DONE), notes: [] }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  const run = (args: string) => $.command.run({ command: 'reset-opportunities', args })

  // the listing; a confirm that only starts the build; a refusal; another sitting; the plain reset
  await run('proactive-1')
  now.rest = resets({ status: 202, body: { reset: false, actor: 'Elena Brooks', sitting: { name: 'proactive-1', date: '2026-12-07' }, preparing: { ...PROACTIVE.start, state: 'preparing', step: 'the reset' } } })
  expect((await run('proactive-1 confirm')).text).toContain('The sitting is not set up yet')
  now.rest = resets({ status: 409, body: { error: { code: 'operation_running', message: 'busy', opportunities: { [ID]: {} } } } })
  expect((await run('proactive-1 confirm')).text).toContain('Nothing was reset')
  now.rest = resets({ status: 200, body: SAT2 })
  expect((await run('day-2 confirm')).text).toContain('Reset by Elena Brooks to the sitting day-2')
  now.rest = resets({ status: 200, body: DONE })
  expect((await run('confirm')).text).toContain('Reset by Elena Brooks: all 2 opportunities')
  await pass(60)
  expect(said).toEqual([])

  // the reset that resets: the result as before, and under it the plugin's prompt, with the date of the result
  now.rest = resets(RESET_DONE)
  const done = await run('proactive-1 confirm')
  expect(done.text!.split('\n')[0]).toBe('Reset by Elena Brooks to the sitting proactive-1, Monday, December 7, 2026: 5 leads, 2 of them read this morning, none with mail waiting.')
  expect(done.context?.[0]).toContain('Read the leads again before saying anything about them.') // the note stays as it is
  await pass(120)
  expect(said).toEqual([OPEN]) // once, and no "Morning brief" and no "Check in" in the chat of the reset
  expect(now.notes).toEqual([]) // the prompt stands bare, as the RM's own words would

  // a reset confirmed twice: a second prompt, so a second card; the RM presses the later one
  await run('proactive-1 confirm')
  await pass(5)
  expect(said).toEqual([OPEN, OPEN])
})

for (const [where, env, terminal] of [
  ['`claude -p`', HEADLESS, false],
  ['a script that sets PRESCREEN_PROMPTS=off', { ...APP, PRESCREEN_PROMPTS: 'off' }, false],
  ['the terminal, also one opened from a shell of the app', APP, true],
] as const) {
  test(`[Dec 11, part 1] ${where}: the reset's result and no further turn`, OPTIONS, async ($, on) => {
    const now: Now = { surfaces: terminal ? ['terminal'] : [], messages: [], id: 'chat-a', status: NOT_YET, rest: resets(RESET_DONE), terminal }
    const said: string[] = []
    const pass = await hosted($, on, now, said, [], env)
    const done = await $.command.run({ command: 'reset-opportunities', args: 'proactive-1 confirm' })
    expect(done.text).toContain('Reset by Elena Brooks to the sitting proactive-1')
    await pass(60)
    expect(said).toEqual([])
  })
}

test('a notice: "Check in" once for each, in the day\'s chat only, never while a reply is written', OPTIONS, async ($, on) => {
  const now: Now = { surfaces: ['desktop'], messages: [{ role: 'user', text: 'Morning brief', toolUses: [] }], id: 'chat-2', status: GIVEN({ given: true, chat: 'chat-1' }, ['ntc_1']) }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [])
  await pass(60) // another chat
  now.id = 'chat-1'
  await $.turn.start({ text: 'Next', turnId: 'turn-1' })
  await pass(60) // a reply is being written
  expect(said).toEqual([])
  await $.turn.complete({ turnId: 'turn-1', reason: 'answer', answer: 'the second request', durationMs: 1 } as never)
  await pass(60) // and once only, though it still waits (that reply left a question open: the rows below)
  expect(said).toEqual(['Check in'])
  now.status = GIVEN({ given: true, chat: 'chat-1' }, ['ntc_1', 'ntc_2'])
  await pass(5)
  expect(said).toEqual(['Check in', 'Check in'])
})

test('the opening call carries the chat it was given in, and the model cannot name another', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  on('session.id', () => ({ value: 'chat-1' }) as never)
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const BRIEF = 'mcp__plugin_prescreen_prescreen__pipeline_brief'
  await $.tool.call({ tool: BRIEF, opening: true, chat: 'invented' })
  expect(ran.at(-1)?.chat).toBe('chat-1')
  await $.tool.call({ tool: BRIEF, chat: 'invented' })
  expect(ran.at(-1)?.chat).toBeUndefined()
  await $.tool.call({ tool: BRIEF, check_in: true })
  expect(ran.at(-1)?.chat).toBeUndefined()
})

test('a background draft: the plugin starts the drafter, and where it cannot run the service hears it at once', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  const fetched: Fetch[] = []
  const spawned: Record<string, unknown>[] = []
  // the kit starts no agent (no agentId comes back), as where a host runs none; a started one was seen live
  on('agent.spawn', (_, e) => {
    spawned.push(e as unknown as Record<string, unknown>)
    return { deny: 'no agents here' }
  })
  restService(on, fetched, () => ({ status: 200, body: {} }))
  server(on, d, calls, ran, e => ({ result: {}, text: e.background === true ? JSON.stringify({ draft_id: 'draft_1', background_line: 'I am drafting' }) : '{}' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const PARTS = 'mcp__plugin_prescreen_prescreen__memo_parts'
  await $.tool.call({ tool: PARTS, opportunity_id: ID })
  expect(spawned.length).toBe(0)

  const r = await $.tool.call({ tool: PARTS, opportunity_id: ID, background: true })
  expect(r.deny).toBeUndefined() // the chat goes on with the background line all the same
  expect(spawned.length).toBe(1)
  expect(spawned[0]?.subagent_type ?? spawned[0]?.subagentType).toBe(DRAFTER)
  expect(String(spawned[0]?.prompt)).toContain(`"${ID}"`)
  expect(String(spawned[0]?.prompt)).toContain('"draft_1"')
  expect(fetched.length).toBe(1)
  expect(`${fetched[0]!.method} ${fetched[0]!.url}`).toBe(`POST http://127.0.0.1:8765/api/v1/opportunities/${ID}/memo-drafts/draft_1/failed`)
  expect(JSON.stringify(fetched[0]!.body)).toContain('could not be started')
})

// ------------------------------------------------------------------ when a notice reaches the RM (Dec 13, 2026)

const BRIEF = 'mcp__plugin_prescreen_prescreen__pipeline_brief'
const DAY = { given: true, chat: 'chat-1' }
const ARRIVAL = 'While we worked on Riverbend Roofing Systems, Inc., Falls City Catering Company, Inc. sent a reply. I suggest we read it now; then 3 requests wait for your approval. Say "Go ahead".'
const NEXT_AS = 'Next in your queue: Allegheny Sign & Lighting, Inc., a request to the borrower. Say "Next".'
const SUMMARY = '**Done today**\n- Riverbend Roofing Systems, Inc.: review done, structure approved, memo drafted.\n\n**What I am watching**\n- Maumee Valley Machine Works, Inc.: the personal financial statement reaches 90 days on December 20, 2026.'
// the read after an answer, as the server gives it: the plain result with a notice beside it
const WITH_NOTICE = { next_line: 'To pull and read the waiting mail, say "Process the unread mail from my leads".', queue: [{ kind: 'request', next_line: NEXT_AS }], notices: [{ id: 'ntc_1', kind: 'arrival', line: ARRIVAL }] }
const QUESTION = 'To: Nadia S. Kowal\nSubject: One document still needed\n\nSend it or not?'
const day = (): Now => ({ surfaces: [], messages: [{ role: 'user', text: 'Morning brief', toolUses: [] }], id: 'chat-1', status: GIVEN(DAY) })

let turns = 0
// one turn of the main conversation: what started it, and the final message of the reply
async function turn($: any, text: string, answer: string) {
  const turnId = `t-${++turns}`
  await $.turn.start({ text, turnId })
  await $.turn.complete({ turnId, reason: 'answer', answer, durationMs: 1 } as never)
}

test('[part 1] "Check in" reaches the day\'s chat when it is not on screen, also one that was never shown', OPTIONS, async ($, on) => {
  // a chat started from the card of the chat of the reset: its task gave the opening, and nobody has opened it
  const now: Now = { ...day(), status: GIVEN(DAY, ['ntc_1']) }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await pass(10)
  expect(said).toEqual(['Check in'])
  now.surfaces = ['desktop'] // shown: nothing more
  await pass(60)
  now.surfaces = [] // and left again
  now.status = GIVEN(DAY, ['ntc_1', 'ntc_2'])
  await pass(10)
  expect(said).toEqual(['Check in', 'Check in'])
})

for (const [where, env] of [
  ['`claude -p`', HEADLESS],
  ['a host that names no entrypoint', {}],
  ['a script that sets PRESCREEN_PROMPTS=off, also when it inherits the app\'s entrypoint', { ...APP, PRESCREEN_PROMPTS: 'Off' }],
] as const) {
  test(`[part 1] ${where}: nothing is submitted and the service is not asked`, OPTIONS, async ($, on) => {
    const now: Now = { ...day(), status: GIVEN(DAY, ['ntc_1']) }
    const said: string[] = []
    const fetched: Fetch[] = []
    const pass = await hosted($, on, now, said, fetched, env)
    await pass(120)
    expect(said).toEqual([])
    expect(fetched.length).toBe(0)
  })
}

test('[part 2] the report of a memo drafter goes to nobody, whatever its end; any other agent\'s report passes', OPTIONS, async ($, on) => {
  const { d, calls, ran } = fresh()
  on('agent.report', (_, e) => ({ text: e.text }))
  server(on, d, calls, ran)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const report = (subagentType: string, status = 'completed') =>
    $.agent.report({ agentId: 'agent-1', subagentType, provider: { kind: 'plugin', name: 'prescreen' }, status, text: 'Done.' } as never)
  for (const status of ['completed', 'failed', 'stopped']) {
    const r = await report(DRAFTER, status)
    expect(r.consumed).toContain('the pre-screen service tells the RM')
    expect(r.text).toBeUndefined()
  }
  expect(await report('Explore')).toEqual({ text: 'Done.' })
})

test('[part 3, case c] a question is open: nothing for idle_seconds after the reply, then "Check in", once', OPTIONS, async ($, on) => {
  const now = day()
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await turn($, 'Next.', QUESTION) // the second request with its question: R
  await pass(30)
  now.status = GIVEN(DAY, ['ntc_1']) // the release
  await pass(25) // R + 55
  expect(said).toEqual([])
  await pass(10) // R + 65
  expect(said).toEqual(['Check in'])
  // its reply is the arrival line; the question stays open, and a second notice waits its own idle_seconds
  now.result = { notices: [{ id: 'ntc_1', kind: 'arrival', line: ARRIVAL }] }
  await $.tool.call({ tool: BRIEF, check_in: true })
  await turn($, 'Check in', ARRIVAL)
  now.status = GIVEN(DAY, ['ntc_1', 'ntc_2'])
  await pass(55)
  expect(said).toEqual(['Check in'])
  await pass(10)
  expect(said).toEqual(['Check in', 'Check in'])
  await pass(300) // however long the tester waits
  expect(said).toEqual(['Check in', 'Check in'])
})

test('[part 3] idle_seconds is the service\'s: 180 in runs 1b and 4, and a notice made after it has passed comes at once', OPTIONS, async ($, on) => {
  const now: Now = { ...day(), status: GIVEN(DAY, [], 180) }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await turn($, 'Next.', QUESTION)
  now.status = GIVEN(DAY, ['ntc_1'], 180)
  await pass(170)
  expect(said).toEqual([])
  await pass(15)
  expect(said).toEqual(['Check in'])
  await pass(200)
  now.status = GIVEN(DAY, ['ntc_1', 'ntc_2'], 180)
  await pass(5)
  expect(said).toEqual(['Check in', 'Check in'])
})

test('[part 3, case b] the RM answers first: the notice goes with the answer, and the plugin submits nothing', OPTIONS, async ($, on) => {
  const now = day()
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await turn($, 'Next.', QUESTION)
  now.status = GIVEN(DAY, ['ntc_1'])
  await pass(40)
  // "Send it.": the model reads the queue with the notices, writes the line and tells the server
  await $.turn.start({ text: 'Send it.', turnId: 'answer' })
  await pass(60) // a reply is being written
  now.result = WITH_NOTICE
  await $.tool.call({ tool: BRIEF, with_notices: true })
  now.status = GIVEN(DAY)
  await $.turn.complete({ turnId: 'answer', reason: 'answer', answer: `Sent to Nadia S. Kowal, December 7, 2026.\n\n${ARRIVAL}`, durationMs: 1 } as never)
  await pass(300)
  expect(said).toEqual([])
  // that reply ended with the service's line: no question is open, so the next notice comes at once (case a)
  now.status = GIVEN(DAY, ['ntc_2'])
  await pass(5)
  expect(said).toEqual(['Check in'])
})

test('[part 3, case a] no question is open after a closing line, a first-step line, a closing summary or a notice', OPTIONS, async ($, on) => {
  const now = day()
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  const ends: [unknown, string][] = [
    [{ next_line: NEXT_AS, queue: [] }, `The memo is drafted.\n\n${NEXT_AS}`],
    [{ queue: [{ kind: 'memo', next_line: NEXT_AS.replace('a request to the borrower', 'the memo to draft') }] }, NEXT_AS.replace('a request to the borrower', 'the memo to draft')],
    [{ first_step_line: 'Start with Riverbend Roofing Systems, Inc.: the full package is in and read. Say "Start".' }, 'Good morning, Elena.\n\nStart with Riverbend Roofing Systems, Inc.:  the full package is in and read. Say "Start". \n'],
    [{ closing_summary: SUMMARY }, `Sent.\n\n${SUMMARY}\n`],
    [WITH_NOTICE, `Sent.\n\n${ARRIVAL}`],
  ]
  let n = 0
  for (const [result, answer] of ends) {
    now.result = result
    await $.tool.call({ tool: BRIEF })
    await turn($, 'Show my leads.', answer)
    now.status = GIVEN(DAY, [`ntc_${++n}`])
    await pass(5)
    expect(said.length).toBe(n)
    await turn($, 'Check in', ARRIVAL)
  }
  // a line the server did not give is a question, however it reads
  await turn($, 'What is Falls City waiting for?', 'Nothing waits for you now.')
  now.status = GIVEN(DAY, ['ntc_last'])
  await pass(30)
  expect(said.length).toBe(n)
})

test('[part 3] "Check in" in any case of letters changes no question, a report is no line of the RM, an empty turn does not count', OPTIONS, async ($, on) => {
  const now: Now = { ...day(), result: { next_line: NEXT_AS } }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await $.tool.call({ tool: BRIEF })
  await turn($, 'Next.', QUESTION) // R
  await pass(20)
  // typed by the RM, its reply the closing line of that moment: the question that was open stays open
  await turn($, 'check in.', NEXT_AS)
  await turn($, '', NEXT_AS) // a turn nobody's line started
  // an agent's report that started a turn after all, by the engine's frame or by where its prompt came from
  await turn($, '[Subagent hand-back] The text below is the final report of a subagent this session delegated to. The report follows:\n  Done.', NEXT_AS)
  await $.prompt.submit({ text: 'A background task ended.', wait: true, origin: { kind: 'task-notification' } } as never)
  await turn($, 'A background task ended.', NEXT_AS)
  await pass(20) // R + 40, and 20 s after the last reply
  now.status = GIVEN(DAY, ['ntc_1'])
  const submitted = () => said.filter(text => text !== 'A background task ended.') // what the plugin submitted
  await pass(30) // 50 s after the last reply
  expect(submitted()).toEqual([])
  await turn($, 'CHECK IN', '') // nothing written: the idle time still counts from the reply before
  await pass(15)
  expect(submitted()).toEqual(['Check in'])
})

test('[part 3] the reply\'s text before its last call: the last line is read from the rows of the chat', OPTIONS, async ($, on) => {
  const now: Now = { ...day(), result: WITH_NOTICE }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await turn($, 'Next.', QUESTION)
  await $.tool.call({ tool: BRIEF, with_notices: true })
  // "Send it.": the line and the notice, then the call with `written`, and no word after it
  now.messages = [
    { role: 'user', text: 'Next.', toolUses: [] },
    { role: 'assistant', text: QUESTION, toolUses: [] },
    { role: 'user', text: 'Send it.', toolUses: [] },
    { role: 'assistant', text: `Sent to Nadia S. Kowal, December 7, 2026.\n\n${ARRIVAL}`, toolUses: [{ name: BRIEF }] },
    { role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: 'x', text: '{}' }] },
    { role: 'assistant', text: '', toolUses: [] },
  ]
  await turn($, 'Send it.', '')
  now.status = GIVEN(DAY, ['ntc_2'])
  await pass(5) // no question is open: at once
  expect(said).toEqual(['Check in'])
})

// ------------------------------------------------------------------ stage 2, part 4: the three new questions

const TIME_QUESTION = 'Send the invite from your calendar. When is the call?'
const RULE_QUESTION = 'You approved this reminder unchanged. Shall I send such reminders without asking?'
const RULE_NEXT = 'Next in your queue: a question on your reminders. Say "Next".'
const CALL_LINE = 'Noted: a call with Nadia S. Kowal of Allegheny Sign & Lighting, Inc. on Tuesday, December 8, 2026 at 10:00 AM. The second request is not sent.'

test('[stage 2, 4.1] the question of 1.3, the time question and the rule question are questions: a notice waits for idle_seconds', OPTIONS, async ($, on) => {
  const now = day()
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  // every text of the server the chat has seen: the proposal with its time question, the rule entry with its
  // question and its closing line, the results of the two new calls
  const results: [string, unknown][] = [
    ['borrower_request', { offered: true, kind: 'second_request', call_proposal: { reason_line: 'Or a call: it is faster than a third e-mail.', agenda: 'Agenda:\n1. Which document is open.', time_question: TIME_QUESTION } }],
    ['pipeline_brief', { next_line: RULE_NEXT, queue: [{ kind: 'rule', question: RULE_QUESTION, next_line: RULE_NEXT }, { kind: 'request', next_line: NEXT_AS }] }],
    ['record_call', { call_line: CALL_LINE }],
    ['reminder_rule', { rule_line: 'Noted: from now on I send reminders without asking.', sent_lines: ['Maumee Valley Machine Works, Inc. has also not replied for 7 days. I sent the reminder under your rule.'] }],
  ]
  for (const [tool, result] of results) {
    now.result = result
    await $.tool.call({ tool: `mcp__plugin_prescreen_prescreen__${tool}` })
  }
  const asks: [string, string][] = [
    ['Approve the structure.', 'To: Nadia S. Kowal\n\nAgenda:\n1. Which document is open.\n\nShall I send the second request or set up the call?'],
    ['Set up the call.', TIME_QUESTION],
    ['Send it.', `Sent to Sandra K. Villarreal, December 7, 2026.\n\n${RULE_QUESTION}`],
    // the time said again, or the rule given unasked, while a question was open: the server's line alone
    ['Make it 11.', CALL_LINE],
    ['Send reminders without asking.', 'Noted: from now on I send reminders without asking.\n\nMaumee Valley Machine Works, Inc. has also not replied for 7 days. I sent the reminder under your rule.'],
  ]
  let n = 0
  for (const [line, reply] of asks) {
    await turn($, line, reply)
    now.status = GIVEN(DAY, [`ntc_q${++n}`])
    await pass(55)
    expect(said.length).toBe(n - 1) // the question is open: nothing yet
    await pass(10)
    expect(said.length).toBe(n) // and after idle_seconds, by itself
    await turn($, 'Check in', ARRIVAL)
  }
  // the closing line of the rule entry is a closing line: after it nothing is asked, and a notice comes at once
  await turn($, 'Show my leads.', `## Your leads\n\n${RULE_NEXT}`)
  now.status = GIVEN(DAY, ['ntc_last'])
  await pass(5)
  expect(said.length).toBe(n + 1)
})

// ------------------------------------------------------------------ Dec 14, after stage 2: the hint line under a question

test('[Dec 14, 6.4] a reply that ends with a hint line leaves a question open, though the chat has seen the line in results', OPTIONS, async ($, on) => {
  const now = day()
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  const LEAD = 'Falls City Catering Company, Inc.: Reply received December 7, 2026. Ready for the numbers.'
  const STRUCTURE = 'Say "Approve the structure" or "Send it back".'
  const CALL = 'Say "Send it" or "Set up the call".'
  const RULE = 'Say "Yes" or "No".'
  const CONTEXT = 'Great Lakes Print & Packaging, Inc. has not replied for 7 days to the request of November 30, 2026.'
  // every new line of the server, in the result that carries it, beside the closing line of the same entry
  const results: [string, unknown][] = [
    ['batch_status', { finished: true, lead_line: LEAD, next_line: NEXT_AS, queue: [{ kind: 'numbers', next_line: NEXT_AS, hint_line: STRUCTURE }] }],
    ['record_decision', { decision: {}, approved_line: 'The structure for Falls City Catering Company, Inc. is approved.' }],
    ['borrower_request', { offered: true, kind: 'second_request', context_line: CONTEXT, hint_line: CALL }],
    ['pipeline_brief', { next_line: RULE_NEXT, queue: [{ kind: 'rule', question: RULE_QUESTION, next_line: RULE_NEXT, hint_line: RULE }] }],
  ]
  for (const [tool, result] of results) {
    now.result = result
    await $.tool.call({ tool: `mcp__plugin_prescreen_prescreen__${tool}` })
  }
  const asks: [string, string][] = [
    ['Go ahead.', `${LEAD}\n\nShall I record the structure as approved, or send it back?\n\n${STRUCTURE}`],
    ['Approve the structure.', `${CONTEXT}\n\nShall I send the second request or set up the call?\n\n${CALL}`],
    ['Send it.', `Sent to Sandra K. Villarreal, December 7, 2026.\n\n${RULE_QUESTION}\n\n${RULE}`],
  ]
  let n = 0
  for (const [line, reply] of asks) {
    await turn($, line, reply)
    now.status = GIVEN(DAY, [`ntc_h${++n}`])
    await pass(55)
    expect(said.length).toBe(n - 1) // the question is open: nothing yet
    await pass(10)
    expect(said.length).toBe(n) // and after idle_seconds, by itself
    await turn($, 'Check in', ARRIVAL)
  }
})

// ------------------------------------------------------------------ stage 3: the second day

test('[stage 3, 7.3] the reset of proactive-2 opens the day with its own date', OPTIONS, async ($, on) => {
  const day2 = { ...PROACTIVE, name: 'proactive-2', date: '2026-12-09', day: 2 }
  const done = { status: 200, body: { ...RESET_DONE.body, sitting: { name: 'proactive-2', date: '2026-12-09' } } }
  const rest = (f: Fetch) => (f.method === 'POST' ? done : { status: 200, body: { ...SITTINGS, sittings: [...SITTINGS.sittings, PROACTIVE, day2] } })
  const now: Now = { surfaces: ['desktop'], messages: [], id: 'chat-a', status: NOT_YET, rest }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await $.command.run({ command: 'reset-opportunities', args: 'proactive-2 confirm' })
  await pass(60)
  expect(said).toEqual(['Open the day: Wednesday, December 9, 2026'])
})

test('[stage 4, 1.5] the reset of proactive-3 opens the day with its own date', OPTIONS, async ($, on) => {
  const day3 = { ...PROACTIVE, name: 'proactive-3', date: '2026-12-14', day: 3 }
  const done = { status: 200, body: { ...RESET_DONE.body, sitting: { name: 'proactive-3', date: '2026-12-14' } } }
  const rest = (f: Fetch) => (f.method === 'POST' ? done : { status: 200, body: { ...SITTINGS, sittings: [...SITTINGS.sittings, PROACTIVE, day3] } })
  const now: Now = { surfaces: ['desktop'], messages: [], id: 'chat-a', status: NOT_YET, rest }
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await $.command.run({ command: 'reset-opportunities', args: 'proactive-3 confirm' })
  await pass(60)
  expect(said).toEqual(['Open the day: Monday, December 14, 2026'])
})

test('[stage 3, 7.3] after the move "Check in" goes to the chat of the new day and never to the chat of the day before', OPTIONS, async ($, on) => {
  const now = day()
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  await turn($, 'Keep me updated.', 'The day\'s chat is open: Wednesday, December 9, 2026.')
  now.status = GIVEN({ given: false, chat: null }, ['ntc_1'])   // the move has cleared the mark
  await pass(120)
  now.status = GIVEN({ given: true, chat: 'the chat of day 2' }, ['ntc_1'])
  await pass(120)
  expect(said).toEqual([])
})

test('[stage 3, 6.3 and 6.4] the question on a call, the stop\'s hint and the lines of a refused move leave a question open; a summary does not', OPTIONS, async ($, on) => {
  const now = day()
  const said: string[] = []
  const pass = await hosted($, on, now, said, [], APP)
  const QUESTION = 'Your call with Nadia S. Kowal of Allegheny Sign & Lighting, Inc. was yesterday at 10:00 AM. How did it go, and what is next?'
  const NEXT_CALL = 'Next in your queue: Allegheny Sign & Lighting, Inc., a question on your call. Say "Next".'
  const NEXT_STOP = 'Next in your queue: Maumee Valley Machine Works, Inc., a stop to decide. Say "Next".'
  const STOP = 'Say "Stop it" or "Not now".'
  // the promise line of stage 4 (expected-lines.md of Dec 17, 2026, "The promise line")
  const PROMISE = 'Noted: Form 1040 2025 with Schedule E, Nadia S. Kowal, expected by Friday, December 11, 2026. If it has not come by Monday, I will send a reminder under your rule.'
  const REFUSED = 'Noted. I will message you when a reply comes in or a date gets close.'
  const LAST = '- I will message you when a reply comes in or a date gets close.'
  const summary = (end: string) => `**Done today**\n- A.\n\n**When I will write next**\n${end}`
  const results: [string, unknown][] = [
    ['pipeline_brief', { next_line: NEXT_STOP, queue: [{ kind: 'stop', next_line: NEXT_STOP, stop_line: 'I suggest we stop.', hint_line: STOP }, { kind: 'call_followup', next_line: NEXT_CALL, question: QUESTION }] }],
    ['record_call_outcome', { promise_line: PROMISE }],
    ['pipeline_brief', { closing_summary: summary(LAST) }],
    ['pipeline_brief', { closing_summary: summary(`${LAST} Say "Keep me updated".`) }],
  ]
  for (const [tool, result] of results) {
    now.result = result
    await $.tool.call({ tool: `mcp__plugin_prescreen_prescreen__${tool}` })
  }
  let n = 0
  const opens: [string, string][] = [
    ['Next.', `The numbers.\n\nI suggest we stop.\n\nShall we stop this lead?\n\n${STOP}`],
    ['Send it.', `Sent to Gregory A. Stahl, December 9, 2026.\n\n${QUESTION}`],
    ['She will send it soon.', 'By when?'],
    ['Make it Monday.', PROMISE], // said while a question was open, which stays open
    ['Keep me updated.', REFUSED],
  ]
  for (const [line, reply] of opens) {
    await turn($, line, reply)
    now.status = GIVEN(DAY, [`ntc_d${++n}`])
    await pass(55)
    expect(said.length).toBe(n - 1)
    await pass(10)
    expect(said.length).toBe(n)
    await turn($, 'Check in', ARRIVAL)
  }
  for (const end of [LAST, `${LAST} Say "Keep me updated".`]) {
    await turn($, 'By Friday.', `${PROMISE}\n\n${summary(end)}`)
    now.status = GIVEN(DAY, [`ntc_d${++n}`])
    await pass(5)
    expect(said.length).toBe(n) // a summary asks nothing: at once
    await turn($, 'Check in', ARRIVAL)
  }
})
