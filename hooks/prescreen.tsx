// The decision guard: code, not a prompt. The chat carries the pre-screen (the plugin has no pane since
// 0.4.0); what stays here checks the model's calls before they reach the server.
//
// - `record_decision` on a document or a figure runs only when its target is one the server is asking about
//   now, with one of its options, and a confirmed figure equals the one on record. A target the RM already
//   settled (on the review page, say) is refused, so nothing is recorded twice.
// - `run_checks` with `force_new` is refused: a second upload to IDP is the RM's call, not the assistant's.
// - Decisions and changes are recorded under the RM's configured name, whatever the model typed.
// - `send_borrower_request` runs only for the request the server offers now, with its text unchanged and the
//   recipient the server named; anything else is refused before it reaches the server (Dec 1, 2026).
//
// A weaker model changes none of it.
import type { EngineInterface, Register } from 'claude-code'

// the server's tools, under either name the session may list them by: the plugin's own server
// (mcp__plugin_prescreen_prescreen__*) or one added with `claude mcp add prescreen`
const TOOL = /^mcp__(?:plugin_prescreen_)?prescreen__([a-z_]+)$/
const SETS_ACTOR = new Set(['record_decision', 'update_opportunity', 'draft_memo', 'review_link', 'send_borrower_request'])

type Engine = EngineInterface
type Json = Record<string, any>
type Target = Record<string, string>
type Offer = { target: Target; options: string[]; value: number | string | null }
type Offers = { offers: Offer[]; figuresKnown: boolean }

const figure = (v: unknown): string =>
  typeof v === 'number' ? v.toLocaleString('en-US') : v === null || v === undefined ? 'not available' : String(v)

// one figure, as the server holds it and as a confirmation carries it: numbers as numbers (224500 and
// "224500" agree), anything else (the PFS date "2026-10-30") as text. Number() alone made every date NaN,
// and NaN equals nothing, so a date could never be confirmed.
const sameFigure = (a: unknown, b: unknown): boolean => {
  const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
  const x = num(a)
  const y = num(b)
  if (x !== null && y !== null) return x === y
  return String(a ?? '').trim() === String(b ?? '').trim() && a !== null && a !== undefined
}

const sameTarget = (a: unknown, b: Target): boolean => {
  if (typeof a !== 'object' || a === null) return false
  const left = Object.entries(a as Json).filter(([, v]) => v !== null && v !== undefined)
  return left.length === Object.keys(b).length && left.every(([k, v]) => b[k] === v)
}

// ------------------------------------------------------------------ the server

async function findServer($: Engine): Promise<{ name: string; hasWorkbench: boolean } | null> {
  const names = (await $.tool.list()).map(t => t.name)
  for (const suffix of ['workbench_view', 'opportunity_status']) {
    for (const name of names) {
      const m = TOOL.exec(name)
      if (m && m[1] === suffix) return { name: name.slice('mcp__'.length, -(`__${suffix}`.length)), hasWorkbench: suffix === 'workbench_view' }
    }
  }
  return null
}

// `server` is the name inside the tool's own name (plugin_prescreen_prescreen); a build that wants the
// name as /mcp lists it gets that on the second try
async function mcpCall($: Engine, server: string, tool: string, args: Json) {
  return $.mcp.call(server, tool, args).catch(err => {
    if (server !== 'plugin_prescreen_prescreen') throw err
    return $.mcp.call('plugin:prescreen:prescreen', tool, args)
  })
}

async function ask($: Engine, server: string, tool: string, args: Json): Promise<Json> {
  const r = await mcpCall($, server, tool, args)
  const text = r.content.map(c => ('text' in c && typeof c.text === 'string' ? c.text : '')).join(' ').trim()
  if (r.isError) throw new Error(text || `${tool} failed`)
  if (r.structuredContent && typeof r.structuredContent === 'object') return r.structuredContent as Json
  try {
    return JSON.parse(text) as Json
  } catch {
    // e.g. Claude Code's "Error: result (n characters) exceeds maximum allowed tokens", which is not flagged isError
    throw new Error(text ? text.slice(0, 160) : `${tool} returned nothing`)
  }
}

// What the server is asking the RM about now: the document questions, the figures waiting for a
// confirmation and, so a slip can be undone, every checklist document already decided. Read from the
// compact workbench; a server without it gives the documents only, and figures are not checked here.
async function offered($: Engine, id: string): Promise<Offers | null> {
  const server = await findServer($)
  if (!server) return null
  try {
    const data = server.hasWorkbench
      ? await ask($, server.name, 'workbench_view', { opportunity_id: id, compact: true })
      : { opportunity: await ask($, server.name, 'opportunity_status', { opportunity_id: id }) }
    const o: Json = data.opportunity ?? {}
    const offers: Offer[] = [
      ...(o.exceptions ?? []).map((x: Json) => ({ target: x.decision_target, options: x.options ?? [], value: null })),
      ...(data.check_run?.review?.pending_confirmations ?? []).map((p: Json) => ({ target: p.decision_target, options: ['confirm', 'dispute'], value: p.value ?? null })),
      ...(o.documents ?? [])
        .filter((d: Json) => d.checklist_item && ['accepted', 'rejected', 'needs_review'].includes(String(d.status)))
        .map((d: Json) => ({ target: { type: 'document', document_id: String(d.document_id) }, options: ['accept', 'reject'], value: null })),
    ]
    return { offers, figuresKnown: server.hasWorkbench }
  } catch {
    return null
  }
}

// The request to the borrower the server offers now (its exact text), or why there is none. null: unreadable.
async function offeredRequest($: Engine, id: string): Promise<Json | null> {
  const server = await findServer($)
  if (!server) return null
  try {
    return await ask($, server.name, 'borrower_request', { opportunity_id: id })
  } catch {
    return null
  }
}

// the address in "Name <a@b.example.com>" or a bare address
const address = (v: unknown): string => {
  const s = String(v ?? '').trim()
  const m = /<([^>]+)>/.exec(s)
  return (m?.[1] ?? s).trim().toLowerCase()
}

export const register: Register = (on, options) => {
  const rm = typeof options.rm_name === 'string' ? options.rm_name.trim() : ''

  on('tool.call', async ($, e, next) => {
    const m = TOOL.exec(String(e.tool))
    if (!m) return next(e)
    const tool = m[1] ?? ''
    const args = e as unknown as Json
    const id = typeof args.opportunity_id === 'string' ? args.opportunity_id : ''

    if (tool === 'run_checks' && args.force_new === true) {
      return { deny: 'prescreen: force_new uploads the dossier to IDP a second time. The RM starts that, not the assistant: leave force_new out.' }
    }
    if (tool === 'record_decision' && id) {
      const kind = args.target?.type
      if (kind === 'document' || kind === 'field') {
        const now = await offered($, id)
        if (!now) {
          return { deny: 'prescreen: the deal could not be read, so the decision was not checked and nothing was recorded. Try again in a moment.' }
        }
        const offer = now.offers.find(o => sameTarget(args.target, o.target))
        if (!offer && (kind === 'document' || now.figuresKnown)) {
          return {
            deny: `prescreen: that decision_target is not one the server is asking about now. It may be settled already (on the review page, say): read ${kind === 'field' ? 'workbench_view (compact: true) again, for the figures still in check_run.review.pending_confirmations[]' : 'opportunity_status again'}, record only what is still open, and copy each target exactly; do not build one.`,
          }
        }
        if (offer && !offer.options.includes(String(args.decision))) {
          return { deny: `prescreen: this target takes ${offer.options.join(' or ')}, not ${String(args.decision)}.` }
        }
        if (offer && kind === 'field' && args.decision === 'confirm' && !sameFigure(args.value, offer.value)) {
          return { deny: `prescreen: the figure on record is ${figure(offer.value)}. Confirm that figure, after the RM saw it on its page, or dispute it.` }
        }
      }
    }
    if (tool === 'send_borrower_request' && id) {
      const offer = await offeredRequest($, id)
      if (!offer) {
        return { deny: 'prescreen: the request could not be read back from the server, so it was not recorded as sent. Try again in a moment.' }
      }
      if (offer.offered !== true || String(args.request_id ?? '') !== String(offer.request_id ?? '')) {
        return { deny: 'prescreen: that is not the request the server offers now. Read borrower_request again and show the RM its text as returned; record it as sent only after the RM approves that text.' }
      }
      const changed = (['subject', 'body'] as const).filter(k => args[k] !== undefined && args[k] !== null && args[k] !== offer[k])
      if (changed.length) {
        return { deny: `prescreen: the ${changed.join(' and ')} differ${changed.length > 1 ? '' : 's'} from the text the server returned. The RM approves the text as returned, unchanged.` }
      }
      if (args.to !== undefined && args.to !== null && address(args.to) !== address(offer.to?.email)) {
        return { deny: `prescreen: a request goes to the borrower on record (${String(offer.to?.email)}) only.` }
      }
    }
    // decisions and changes are recorded under the RM's configured name, whatever the model typed
    const input = rm && SETS_ACTOR.has(tool) && args.actor !== rm ? ({ ...e, actor: rm } as typeof e) : e
    return next(input)
  }).catch(($, e, next) => {
    if (next.called) return next(e)
    // a guard that broke must not wave a decision through
    return /__(record_decision|run_checks|send_borrower_request)$/.test(String(e.tool)) && TOOL.test(String(e.tool))
      ? { deny: 'prescreen: the decision guard failed, so nothing was recorded. Try again in a moment.' }
      : next(e)
  })
}
