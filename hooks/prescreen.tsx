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
// - `/reset-opportunities` (Dec 2, 2026): typed by an RM, it puts every opportunity on the service back in its
//   start: "mail waiting", nothing pulled (Dec 3, 2026). The plugin's code sends it (the service's REST route, with the plugin's own token, under the
//   RM's configured name); there is no MCP tool for it, so the model cannot reset anything. Bare, it lists what
//   would go; `/reset-opportunities confirm` does it. (`/reset` itself is Claude Code's alias of `/clear`.)
//   With a sitting of the demo story (Dec 6, 2026): `/reset-opportunities day-1` lists what it sets up, and
//   `/reset-opportunities day-1 confirm` sets it: its leads, their mail, and the sitting's date as the service's
//   today. A sitting that does not exist or is not set up yet lists the sittings there are and resets nothing.
//   `day-2` (Dec 8, 2026) starts where day 1 ends, with two replies waiting: its texts say so instead of "mail
//   waiting, nothing pulled", in the words the service lists for it (`sets_up`). The end of day 1 is stored on
//   the service; where it is not stored yet, the listing says how long building it takes, the first confirm
//   starts the build, and the RM confirms again when it is stored. The build plays on the leads of every RM, and the
//   texts say so (Dec 17, 2026); one that failed is named with its whole reason and with what became of the leads: put
//   back as they were, or, where the service could not, the reset that is needed. `day-3` (Dec 10, 2026)
//   starts where day 2 ends, with one reply waiting, in the same way; on a service that has stored neither end,
//   the build plays both days (`plays`).
//
//   `proactive-1` (Dec 10, 2026, the proactive demo) is built on the end of day 1 and a short run of its own; its
//   texts are its own too, since no mail waits in it.
//
// - `process_mail` (the bulk run, Dec 6, 2026) carries the RM who gave the command: the configured name.
//
// - The assistant speaks first, in the sitting `proactive-1` and in the desktop app only (the block "the assistant
//   speaks first" below): the plugin submits "Open the day: <date>" in the chat of the reset, once the reset of that
//   sitting is done, and "Check in" in the day's chat when the service has a notice. It submits "Morning brief" in
//   no chat (taken back on Dec 11, 2026: the app starts a chat's engine with its first message, so a chat nobody
//   has typed in has no plugin running in it): the chat of the reset starts the day's chat with that task, on one
//   press of the RM. In any host it runs the drafter of a background memo, as an agent of the chat.
//   Since Dec 13, 2026 (when a notice reaches the RM): "Check in" also reaches a day's chat that is not on screen;
//   it waits while a question of the assistant is open, until the RM has typed nothing for `idle_seconds`; and the
//   drafter's report is taken before it reaches the chat, so its end starts no reply.
//
// - The follow-ups of the proactive demo (Dec 13, 2026, stage 2): `record_call` and `reminder_rule` are recorded under
//   the RM's configured name, as a decision is. The rule on reminders sends messages the RM has not read, so it is
//   stored (`accept`) and ended (`withdraw`) only in a reply to a line of the RM: a turn that the plugin's own
//   "Check in", a report of an agent or a task, or a prompt the engine stamps as another plugin's, a schedule's, a
//   peer session's or a channel's started is refused before it reaches the server; any other turn passes. A line the app hands in
//   from another chat as an ordinary turn of its host cannot be told from the RM's typing here: that stays with
//   the model, which goes by the app's mark on it. A reminder under the rule is the service's send: once it is sent
//   the service no longer offers it, so a send of it by the model is refused by the check on
//   `send_borrower_request`, as before.
//
// - The second day of that demo (Dec 14, 2026, stage 3): `next_day`, `stop_opportunity` and `record_call_outcome` are
//   recorded under the RM's configured name and only in a reply to a line of the RM, by the same test as the rule on
//   reminders (OWN_WORD). The plugin submits nothing for the move of the day: the chat of day 1 starts the chat of
//   day 2 on the RM's typed words (the pipeline skill, "Keep me updated"), and the opening given there makes that one
//   the day's chat. `proactive-2`, a start for tests, is reset like `proactive-1`, with texts of its own.
//
// - The third day (Dec 17, 2026, stage 4): only the day's chat moves the day, so `next_day` carries the id of the chat
//   the call is made in, set here as it is set on the opening, whatever the model passed; the service refuses any
//   other chat. `proactive-3`, a start for tests, is reset like `proactive-2`. Nothing new is submitted: no notice is
//   made on day 3, and a reminder under the RM's rule is the service's send, in the move.
//
// A weaker model changes none of it.
//
// Requires Claude Code 2.1.345 or later (since plugin 0.15.0): `agent.report` is an event 2.1.310 does not know, and
// an engine refuses a module whole for one event it does not know, the guard included.
import type { CommandRunInput, CommandRunResult, EngineInterface, PluginOptions, Register } from 'claude-code'

// the server's tools, under either name the session may list them by: the plugin's own server
// (mcp__plugin_prescreen_prescreen__*) or one added with `claude mcp add prescreen`
const TOOL = /^mcp__(?:plugin_prescreen_)?prescreen__([a-z_]+)$/
const SETS_ACTOR = new Set(['record_decision', 'update_opportunity', 'draft_memo', 'review_link', 'send_borrower_request', 'process_mail', 'record_call', 'reminder_rule', 'next_day', 'stop_opportunity', 'record_call_outcome'])
// what is done on the RM's own line in this chat and on nothing else, each in the words of a refusal (OWN_WORD.has also
// decides that a guard that broke lets none of them through). A no to the rule question may come in any turn
const OWN_WORD = new Map([
  ['reminder_rule', 'the rule on reminders is stored and taken back'],
  ['next_day', 'the day moves on'],
  ['stop_opportunity', 'a lead is stopped'],
  ['record_call_outcome', 'a report on a call is recorded'],
])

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
// one more try after a short pause: a read that fails once (the server busy with an IDP read, a dropped
// connection) refused an approved request on the VM (final run of Dec 1, 2026). Two failures still refuse.
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

async function offeredRequest($: Engine, id: string): Promise<Json | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await pause(1000)
    const server = await findServer($)
    if (!server) continue
    try {
      return await ask($, server.name, 'borrower_request', { opportunity_id: id })
    } catch {
      // try once more
    }
  }
  return null
}

// the address in "Name <a@b.example.com>" or a bare address
const address = (v: unknown): string => {
  const s = String(v ?? '').trim()
  const m = /<([^>]+)>/.exec(s)
  return (m?.[1] ?? s).trim().toLowerCase()
}

// ------------------------------------------------------------------ the assistant speaks first (Dec 10, 2026)

// after the reset of a sitting where the assistant speaks first, in the chat of the reset: the pipeline skill starts
// the day's chat on it (its block "Open the day"). The date is the sitting's, as the reset's result gives it
// The app starts a chat by itself only on the user's own typed words: for this prompt of the plugin it refuses the
// skill's first call and accepts the card, whatever `consent` says (seen Dec 11, 2026 on 2.1.345). The model cannot
// tell the plugin's prompt from the RM's typing, and the plugin cannot tell it either: a note beside the prompt
// would have to be attached at `prompt.submit`, and the engine does not raise that event to the plugin whose code
// submitted the prompt ("re-entry", seen Dec 14, 2026 on 2.1.345). So the chat of the reset shows one refused call
// before the card, as the request says it may.
const OPEN_THE_DAY = 'Open the day'
const CHECK_IN = 'Check in'
// "Check in" as a person may type it: with or without a full stop, in any case of letters
const IS_CHECK_IN = /^\s*check in\.?\s*$/i
// the frames the engine puts around a report it delivers as a prompt: an agent's hand-back, a background task's end
const IS_REPORT = /^\s*(?:\[Subagent hand-back\]|<task-notification>)/
export const DRAFTER = 'prescreen:memo-drafter'
// The desktop app starts the engine itself and says so in the engine's environment, whether the chat is on screen
// or not (its surface `desktop` is attached only while the chat is shown: seen Dec 13, 2026). `claude -p` says
// `sdk-cli` there, unless it was started from a shell of the app, which hands its own value down: a script that
// must stay silent sets PRESCREEN_PROMPTS=off, and then the plugin submits nothing in any host. (The engine wants
// the names of the variables a module reads spelled at the call.)
const DESKTOP_APP = 'claude-desktop'
// how long the plugin waits for the RM's answer to an open question, where the service names no `idle_seconds`
const IDLE_SECONDS = 60
// how often the timer looks: in the day's chat; in a host where the plugin submits nothing (no request is made
// then); in any other chat, which can only become the day's chat by an opening
const WATCH_MS = 4000
const OPEN_AFTER_MS = 300 // "Open the day" after the reset command has ended, where it cannot be queued from its hook
const UNSEEN_MS = 2000
const ELSEWHERE_MS = 20000

type Draft = { opportunity: string; id: string }
type Chat = {
  terminal: boolean // a person is at the engine's own prompt (the REPL): nothing is ever submitted there
  writing: boolean // a reply of the main conversation is being written
  told: Set<string> // the notices the plugin has submitted a "Check in" for
  drafts: Map<string, Draft> // the drafters this chat runs, by the agent's id
  host?: 'app' | 'other' | 'silent' // what the engine's environment says, read once (it does not change)
  // when a notice may speak (Dec 13, 2026, part 3): only at a break
  lines: Set<string> // the service's lines after which nothing is asked, as the results in this chat gave them
  reports: Set<string> // prompts that are an agent's or a task's report, not a line of the RM
  foreign: Set<string> // prompts the engine stamped as not a person's: another plugin, a schedule, a peer session
  notRm: boolean // the turn being written is known not to answer a line of the RM (the rule on reminders, stage 2)
  rmTurn: boolean // the reply being written answers a line of the RM
  question: boolean // a question of the assistant is open: its last reply to the RM ended with none of `lines`
  repliedAt: number // when the last reply in this chat ended (ms since the epoch); 0: none yet
}
const newChat = (): Chat => ({
  terminal: false, writing: false, told: new Set(), drafts: new Map(),
  lines: new Set(), reports: new Set(), foreign: new Set(), notRm: false, rmTurn: false, question: false, repliedAt: 0,
})

// the last line of a text that says something, its blanks as one: what a reply ends with
const lastLine = (text: unknown): string => {
  const lines = String(text ?? '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  return lines[lines.length - 1] ?? ''
}

// The lines of the service after which nothing is asked (README of Dec 13, 3.2): every closing line (of a result and
// of each entry of its queue), the first-step line, the last line of a closing summary, the line of every notice.
// Kept as the tool results of this chat give them; a reply that ends with one of them leaves no question open.
function learn(chat: Chat, r: { deny?: unknown; isError?: unknown; text?: unknown }): void {
  const out = r.deny === undefined && !r.isError ? answered(r) : null
  if (!out) return
  const keep = (v: unknown) => {
    const line = typeof v === 'string' ? lastLine(v) : ''
    if (line) chat.lines.add(line)
  }
  for (const v of [out.next_line, out.first_step_line, out.closing_summary]) keep(v)
  for (const q of Array.isArray(out.queue) ? out.queue : []) keep(q?.next_line)
  for (const n of Array.isArray(out.notices) ? out.notices : []) keep(n?.line)
}

// What the reply that just ended closes with. `answer` is the turn's final message alone: where the model wrote its
// text and then made its last call (the notices, then `written`), that message is empty and the text stands in the
// rows before it. '' when nothing was written in the turn.
async function replyEnd($: Engine, answer: unknown): Promise<string> {
  const end = lastLine(answer)
  if (end) return end
  const rows = await $.session.messages().catch(() => [])
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!
    if (row.role === 'assistant' && lastLine(row.text)) return lastLine(row.text)
    if (row.role === 'user' && row.text.trim() && !row.toolResults?.length) break // the line the turn began with
  }
  return ''
}

// Whether this engine runs a chat of the desktop app, on screen or not, and the plugin may speak by itself in it:
// the one test for both of its prompts. Never at the engine's own prompt (a `claude` typed in a shell of the app
// inherits the app's entrypoint), and never where a script said so.
async function inApp($: Engine, chat: Chat): Promise<boolean> {
  if (chat.terminal) return false
  if (chat.host === undefined) {
    const off = String((await $.env.get('PRESCREEN_PROMPTS').catch(() => undefined)) ?? '').trim().toLowerCase() === 'off'
    const entry = off ? '' : await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)
    chat.host = off ? 'silent' : entry === DESKTOP_APP ? 'app' : 'other'
  }
  if (chat.host === 'silent') return false
  return chat.host === 'app' || (await $.session.surfaces()).includes('desktop') // a host that shows the app's surface
}

const drafterPrompt = (d: Draft): string =>
  `Draft the pre-screen memo for the lead with opportunity_id "${d.opportunity}" in the background, by the prescreen-memo skill. draft_id: "${d.id}". Pass this draft_id with memo_parts, draft_memo and memo_draft_failed.`

// One look. What it finds decides the one prompt it may submit, and when to look again (ms). The read marks nothing.
async function look($: Engine, options: PluginOptions, chat: Chat): Promise<number> {
  // a notice reaches the day's chat on screen or not (Dec 13, 2026, part 1). Under `claude -p` nothing is
  // submitted and the service is not asked
  if (!(await inApp($, chat))) return UNSEEN_MS
  if (chat.writing) return UNSEEN_MS
  const r = await service($, options, 'GET', '/api/v1/proactive')
  const now: Json = r.status === 200 && r.body ? r.body : {}
  // the day's chat is the chat the opening was last given in. The plugin gives no opening itself (Dec 11, 2026,
  // part 2): "Morning brief" is the task the day's chat was started with, or what the RM typed
  if (now.active !== true || now.opening?.given !== true) return ELSEWHERE_MS
  if (now.opening.chat !== (await $.session.id())) return ELSEWHERE_MS
  const fresh = (Array.isArray(now.notices) ? now.notices : []).map((n: Json) => String(n.id)).filter((id: string) => !chat.told.has(id))
  if (!fresh.length || chat.writing) return WATCH_MS
  if (chat.question) {
    // the assistant speaks first only at a break: while its question is open, when the RM has typed nothing for
    // idle_seconds since the last reply ended. An answer before that carries the notice itself, and the next look
    // finds none
    const idle = Number(now.idle_seconds)
    const left = chat.repliedAt + (Number.isFinite(idle) && idle >= 0 ? idle : IDLE_SECONDS) * 1000 - (await $.clock.now())
    if (left > 0) return Math.max(250, Math.min(WATCH_MS, left))
    if (chat.writing) return WATCH_MS // the RM answered meanwhile
  }
  for (const id of fresh) chat.told.add(id) // once for a notice, written or not
  void $.prompt.submit({ text: CHECK_IN, asUser: true }).catch(() => undefined)
  return WATCH_MS
}

function watch($: Engine, options: PluginOptions, chat: Chat, ms: number): void {
  $.clock.after(ms, async () => {
    let next = ELSEWHERE_MS // the service did not answer: later
    try {
      next = await look($, options, chat)
    } catch {
      // a look that failed is one look less
    }
    watch($, options, chat, next)
  })
}

// The service has started a background draft: an agent of this chat writes the memo. Where none can run, the service
// hears it at once and the RM is told, rather than after the limit. Its report ("Done.", or why it stopped) is taken
// at `agent.report` before it reaches the chat: in the desktop app it started a turn and a reply of its own there
// (seen Dec 13, 2026 on 2.1.345; under `claude -p` it starts none). The RM hears of the memo by the notice alone.
async function startDrafter($: Engine, options: PluginOptions, chat: Chat, d: Draft): Promise<void> {
  let why = ''
  try {
    const r = await $.agent.spawn({ subagentType: DRAFTER, description: 'Drafting the memo', prompt: drafterPrompt(d) })
    if (r.agentId) {
      chat.drafts.set(r.agentId, d)
      return
    }
    why = String(r.deny ?? 'no agent was started')
  } catch (err) {
    why = String(err)
  }
  await draftOver($, options, d, `the drafter could not be started: ${why}`)
}

// The drafter has stopped. Where the memo is on record this changes nothing; else the draft has failed.
async function draftOver($: Engine, options: PluginOptions, d: Draft, why: string): Promise<void> {
  await service($, options, 'POST', `/api/v1/opportunities/${encodeURIComponent(d.opportunity)}/memo-drafts/${encodeURIComponent(d.id)}/failed`, { reason: why.slice(0, 300) }).catch(() => undefined)
}

// the text a tool call answered with, as JSON: the service's result
const answered = (r: { text?: unknown }): Json | null => {
  try {
    return JSON.parse(String(r.text ?? '')) as Json
  } catch {
    return null
  }
}

// ------------------------------------------------------------------ /reset-opportunities

export const RESET = 'reset-opportunities'
// a person's own message: typed (composer), from the phone or web (bridge), the desktop app's or an SDK host's
// turn (sdk), or one the engine could not stamp. Never another plugin, a schedule, a peer session or a relay.
const PERSON = new Set(['composer', 'bridge', 'sdk', 'unclassified'])
// the stamps that are known not to be a person's: what the rule on reminders is never stored or taken back on
const NOT_A_PERSON = new Set(['plugin', 'scheduled-trigger', 'peer', 'channel'])

type Reply = { status: number; body: Json | null }

async function service($: Engine, options: PluginOptions, method: 'GET' | 'POST', path: string, body?: Json): Promise<Reply> {
  const base = String(options.service_url ?? '').replace(/\/+$/, '')
  const r = await $.http.fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${String(options.api_token ?? '')}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  let parsed: Json | null = null
  try {
    parsed = JSON.parse(r.text) as Json
  } catch {
    parsed = null
  }
  return { status: r.status, body: parsed }
}

const refused = (r: Reply): string => {
  const err = r.body?.error ?? {}
  if (r.status === 404) return 'This service has no reset of every lead yet (it needs service 0.7.1): nothing was reset. Redeploy the service first.'
  if (r.status === 401) return 'The service refused the plugin\'s token: check "Service token" in the plugin\'s settings.'
  if (r.status === 403 && err.code === 'reset_disabled') return 'Reset is off on this service (DEMO_RESET_ENABLED). The operator turns it on in the service\'s .env.'
  if (r.status === 409 && err.code === 'operation_running') {
    const busy = Object.keys(err.opportunities ?? {})
    return `Nothing was reset: a collection or an IDP read is running${busy.length ? ` (${busy.join(', ')})` : ''}. Wait until it ends, then run /${RESET} confirm again.`
  }
  if (r.status === 409 && err.code === 'sitting_preparing') {
    const name = String(err.sitting ?? 'a sitting')
    return `This reset was not made: the start of the sitting ${name} is being built on this service${minutes(err.start) ? ` (${minutes(err.start)} in all)` : ''}. ${PLAYS_ON} /${RESET} ${name} shows when it is stored.`
  }
  return `${err.message ?? `The service answered ${r.status}`}${err.code ? ` (${err.code})` : ''}.`
}

// "2026-11-30" -> "Monday, November 30, 2026"
const dayText = (iso: unknown): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''))
  if (!m) return String(iso ?? '')
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

// "day-1" -> "day 1": a sitting's name inside a sentence
const dayName = (name: unknown): string => String(name ?? '').replace(/-/g, ' ')

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const word = (n: number): string => WORDS[n] ?? String(n)

// how long building a stored start takes, as the service estimates it: "about 6 minutes"
const minutes = (start: Json | null | undefined): string => {
  const n = Number(start?.estimate_minutes)
  return Number.isFinite(n) && n > 0 ? `about ${n} minute${n === 1 ? '' : 's'}` : ''
}

// what a build does to the leads (Dec 17, 2026, part 4): said before it, while it is going and to the model
const PLAYS_ON = 'The build plays on the leads of every RM, and what they hold now is lost once it is stored.'

// the days a build plays by script: "day 1"; "day 1 and day 2" when the end of day 1 is not stored either. The start
// of proactive-1 takes a run of its own: "the early run of the day"; that of proactive-2 the whole first day, and that
// of proactive-3 the second day too, each named by its number
const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth']
const played = (start: Json, sitting: unknown): string => {
  const proactiveDay = (name: unknown): string => {
    const n = Number(/^proactive-(\d+)$/.exec(String(name))?.[1])
    return `the ${ORDINALS[n] ?? `${n}th`} day of the proactive demo`
  }
  const days: string[] = (Array.isArray(start.plays) && start.plays.length ? start.plays : [start.after])
    .map((name: unknown) => (!/^proactive-/.test(String(name)) ? dayName(name) : name === sitting ? 'the early run of the day' : proactiveDay(name)))
  return days.length > 1 ? `${days.slice(0, -1).join(', ')} and ${days[days.length - 1]}` : days[0] ?? ''
}

// A sitting that starts where another ends (day-2, day-3): what the listing says about its stored start. Nothing when
// it is stored: the reset puts it back in seconds.
function startLines(found: Json): string[] {
  const start: Json | undefined = found.start && typeof found.start === 'object' ? found.start : undefined
  if (!start || start.state === 'stored') return []
  // what is stored: the end of the day before, or the start of a sitting that follows no played day
  const what = found.proactive ? `The start of ${String(found.name)}` : `The end of ${dayName(start.after)}`
  const confirm = `/${RESET} ${String(found.name)} confirm`
  const long = minutes(start) || 'some minutes'
  if (start.state === 'preparing') {
    return ['', `${what} is being built on this service now${start.step ? ` (${String(start.step)})` : ''}: ${long} in all. ${PLAYS_ON} Until then no lead can be worked on. Type ${confirm} when it is done.`]
  }
  const failed = start.state === 'failed' ? `The last build of ${what.charAt(0).toLowerCase()}${what.slice(1)} failed${start.error ? `: ${String(start.error).replace(/\.$/, '')}` : ''}.${afterFailure(start)}` : ''
  if (start.would === 'capture') {
    return ['', `${failed || `${what} is not stored on this service yet.`} The leads stand there now, so the confirm keeps them as the stored start and resets at once.`]
  }
  const why = failed ? failed
    : start.state === 'stale' ? `${what} stored on this service was made from other inputs.`
      : `${what} is not stored on this service yet.`
  return ['', `${why} The first confirm builds it: the service plays ${played(start, found.name)} by script, ${long}. ${PLAYS_ON} Until then no lead can be worked on. Then type ${confirm} again; from then on the reset takes seconds.`]
}

// What became of the leads when a build failed: put back (nothing more to do), or not (the reset the service names). An
// older service does not say, and neither does the text
const afterFailure = (start: Json): string =>
  start.leads === 'restored' ? ' The leads are as they were before it.'
    : start.leads === 'left' ? ` The leads stand where the build stopped: before anyone works on them, type /${RESET} ${String(start.reset_with ?? 'day-1')} confirm.`
      : ''

// A day with a next one (proactive-1): the move to it is quick only where the replies it brings have been read here once
const nextDayLines = (found: Json): string[] =>
  found.next_day?.stored === false
    ? ['', `The replies of the next day are not read on this service yet, so "Keep me updated" will wait for IDP, some minutes. To have them read before, type /${RESET} ${String(found.next_day.name)} confirm once and then set up this sitting.`]
    : []

const sittingLines = (sittings: Json[]): string[] =>
  sittings.map(s => `- ${String(s.name)}: ${dayText(s.date)}${s.title ? `, ${String(s.title)}` : ''}${s.in_force ? '' : ' (not set up on this service yet)'}`)

// /reset-opportunities <sitting> [confirm] (Dec 6, 2026): a sitting of the demo story
// `opened`: told the day (its date text) when the reset of a sitting where the assistant speaks first is done
async function sittingCommand($: Engine, options: PluginOptions, rm: string, words: string[], opened: (day: string) => void): Promise<CommandRunResult> {
  const name = words[0] ?? ''
  const confirm = words.length === 2 && words[1] === 'confirm'
  let list: Reply
  try {
    list = await service($, options, 'GET', '/api/v1/admin/sittings')
  } catch (err) {
    return { text: `prescreen: the service at ${String(options.service_url)} did not answer (${String(err).slice(0, 120)}). Nothing was reset.`, isTextDisplayOnly: true }
  }
  if (list.status === 404) {
    return { text: 'prescreen: this service has no sittings (it needs service 0.9.0): nothing was reset. Redeploy the service first.', isTextDisplayOnly: true }
  }
  if (list.status !== 200 || !Array.isArray(list.body?.sittings)) {
    return { text: `prescreen: ${refused(list)} Nothing was reset.`, isTextDisplayOnly: true }
  }
  const sittings: Json[] = list.body!.sittings
  const found = sittings.find(s => String(s.name).toLowerCase() === name)
  const usage = words.length > 2 || (words.length === 2 && !confirm)
  if (!found || !found.in_force || usage) {
    const why = usage ? `"/${RESET} ${words.join(' ')}" is not a reset this command knows.`
      : !found ? `There is no sitting "${name}" on this service.` : `The sitting "${name}" is not set up on this service yet.`
    return {
      text: [
        `${why} Nothing was reset. The sittings there are:`,
        ...sittingLines(sittings),
        '',
        `/${RESET} <sitting> lists what a sitting sets up; /${RESET} <sitting> confirm sets it. /${RESET} confirm resets the leads of the per-lead runs, at the real date.`,
      ].join('\n'),
      isTextDisplayOnly: true,
    }
  }
  if (!confirm) {
    return {
      text: [
        `This sets up the sitting ${String(found.name)} for every RM: ${dayText(found.date)} becomes the service's today, until the next reset.`,
        ...(found.leads ?? []).map((l: unknown) => `- ${String(l)}`),
        '',
        // a sitting says in its own words what it sets up (day-3: the end of day 2, one reply waiting); one that
        // says nothing begins with the mail waiting, as day-1 does
        typeof found.sets_up === 'string' && found.sets_up
          ? found.sets_up
          : 'Each of these leads goes back to "mail waiting", with nothing pulled, no decision, no request and no memo; the mail of the sitting is in the mailbox. A request recorded as sent places no reply. Every other lead is emptied; a lead that exists only in a sitting goes.',
        ...startLines(found),
        ...nextDayLines(found),
        '',
        `Type /${RESET} ${String(found.name)} confirm to go ahead.`,
      ].join('\n'),
      isTextDisplayOnly: true,
    }
  }
  let r: Reply
  try {
    r = await service($, options, 'POST', '/api/v1/admin/opportunities/reset', { actor: rm || 'RM', sitting: String(found.name) })
  } catch (err) {
    return { text: `prescreen: the service did not answer in time (${String(err).slice(0, 120)}). The opportunities may be partly reset: run /${RESET} ${String(found.name)} confirm again.`, isTextDisplayOnly: true }
  }
  if (r.status === 202 && r.body?.reset === false && r.body?.preparing) {
    // the stored start is not there yet: the service builds it first (it plays the day before by script, on the leads)
    const start: Json = r.body.preparing
    const what = found.proactive ? `The start of ${String(found.name)}` : `The end of ${dayName(start.after)}`
    const long = minutes(start) || 'some minutes'
    return {
      text: `The sitting is not set up yet. ${what} is not stored on this service, so the service is building it now: it plays ${played(start, found.name)} by script, ${long} in all${start.step ? ` (now: ${String(start.step)})` : ''}. ${PLAYS_ON} Until then no lead can be worked on. /${RESET} ${String(found.name)} shows where it stands; when it is stored, type /${RESET} ${String(found.name)} confirm again, and the reset takes seconds.`,
      context: [
        `The RM ran /${RESET} ${String(found.name)}, and the sitting is not set up yet: the pre-screen service is building its start by playing ${played(start, found.name)} by script on the leads of every RM, ${long}; what the leads held before is lost once it is stored. Until the RM has run the reset again, the leads change under that script and the service refuses pulls, runs and decisions: do not read or work on a lead, and say so if the RM asks for one.`,
      ],
      isTextDisplayOnly: true,
    }
  }
  if (r.status !== 200 || r.body?.reset !== true) {
    return { text: `prescreen: ${refused(r)}`, isTextDisplayOnly: true }
  }
  const done: Json[] = r.body.opportunities ?? []
  const day = dayText(r.body.sitting?.date ?? found.date)
  const still = 'Everything earlier in this conversation about any lead (documents, checks, decisions, figures, requests, the memo) no longer holds. Use the service\'s date as today, not the date you know from elsewhere. Read the leads again before saying anything about them.'
  const mailLine = (o: Json): string =>
    `- ${String(o.borrower)}${o.mail_placed ? (o.mail_kind === 'reply' ? ': its reply is in the mailbox' : ': its first mail is in the mailbox') : ''}`
  if (found.proactive) {
    // a day of the proactive demo: no mail waits. On the first, two leads were read before the RM came in; a later one
    // stands where the days before it and the moves leave the leads (Dec 14, 2026, stage 3, 1.8, and Dec 17, 2026,
    // stage 4, 1.5: starts for tests)
    opened(day)
    const n = Number(found.day)
    const later = n > 1
    // day 2: "the main day 1 and the move"; day 3: "the main days 1 and 2 and the moves"
    const before = n > 2 ? `the main days ${Array.from({ length: n - 1 }, (_, i) => i + 1).join(' and ')} and the moves` : 'the main day 1 and the move'
    const stand = n > 2 ? `the first ${word(n - 1)} days of the proactive demo and the moves up to this day` : 'the first day of the proactive demo and the move to this day'
    return {
      text: [
        later
          ? `Reset by ${String(r.body.actor)} to the sitting ${String(found.name)}, ${day}: day ${String(found.day)} of the proactive demo, a start for tests. ${done.length} leads as ${before} leave them, none with mail waiting.`
          : `Reset by ${String(r.body.actor)} to the sitting ${String(found.name)}, ${day}: ${done.length} leads, 2 of them read this morning, none with mail waiting.`,
        ...done.map(mailLine),
      ].join('\n'),
      context: [
        `The RM ran /${RESET} ${String(found.name)}: the pre-screen service is at the start of the sitting ${String(found.name)}, and its today is ${day}. ${later ? `The leads stand where ${stand} leave them` : 'Two leads were read this morning, four requests are on record'}, and no lead has mail waiting. ${still}`,
      ],
      isTextDisplayOnly: true,
    }
  }
  const start: Json | undefined = r.body.start && typeof r.body.start === 'object' ? r.body.start : undefined
  if (start) {
    // a sitting that starts where another ends (day-2, day-3): the leads stand there, some with mail waiting
    const before = dayName(start.after)
    const waiting = Number(r.body.mail_waiting ?? done.filter(o => o.mail_placed).length)
    return {
      text: [
        `Reset by ${String(r.body.actor)} to the sitting ${String(found.name)}, ${day}: ${done.length} leads at the end of ${before}, ${waiting} of them with mail waiting.`,
        ...done.map(mailLine),
      ].join('\n'),
      context: [
        `The RM ran /${RESET} ${String(found.name)}: the pre-screen service is at the start of the sitting ${String(found.name)}, and its today is ${day}. The leads stand where ${before} left them, and ${word(waiting)} of them ${waiting === 1 ? 'has' : 'have'} mail waiting. ${still}`,
      ],
      isTextDisplayOnly: true,
    }
  }
  return {
    text: [
      `Reset by ${String(r.body.actor)} to the sitting ${String(found.name)}, ${day}: ${done.length} leads with mail waiting, nothing pulled.`,
      ...done.map(mailLine),
    ].join('\n'),
    context: [
      `The RM ran /${RESET} ${String(found.name)}: the pre-screen service is at the start of the sitting ${String(found.name)}, and its today is ${day}. Every lead is back to "mail waiting", with nothing pulled. ${still}`,
    ],
    isTextDisplayOnly: true,
  }
}

export async function resetCommand($: Engine, e: CommandRunInput, options: PluginOptions, rm: string, opened: (day: string) => void = () => undefined): Promise<CommandRunResult> {
  // the engine stamps every run's origin; the test kit's $.command.run leaves it out
  const origin = (e as Partial<CommandRunInput>).origin?.kind
  if (origin !== undefined && !PERSON.has(origin)) {
    return { text: `prescreen: /${RESET} runs only when an RM types it.`, isTextDisplayOnly: true }
  }
  // bare: the listing; "confirm": every lead, the real date; "<sitting> [confirm]": a sitting (Dec 6, 2026)
  const words = String(e.args ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length && !(words.length === 1 && words[0] === 'confirm')) {
    return sittingCommand($, options, rm, words, opened)
  }
  if (!words.length) {
    let list: Reply
    try {
      list = await service($, options, 'GET', '/api/v1/opportunities')
    } catch (err) {
      return { text: `prescreen: the service at ${String(options.service_url)} did not answer (${String(err).slice(0, 120)}). Nothing was reset.`, isTextDisplayOnly: true }
    }
    if (list.status !== 200 || !Array.isArray(list.body?.opportunities)) {
      return { text: `prescreen: ${refused(list)} Nothing was reset.`, isTextDisplayOnly: true }
    }
    const opps: Json[] = list.body!.opportunities
    return {
      text: [
        `This resets every opportunity on the pre-screen service (${opps.length}):`,
        ...opps.map(o => `- ${String(o.borrower)} (${String(o.opportunity_id)}), now "${String(o.state)}"`),
        '',
        'For every RM: the documents pulled, the decisions, the requests to the borrowers and the memos go, and each lead goes back to "mail waiting" with nothing pulled, until an RM pulls its mail. A demo reply already released is taken out of the mailbox. A lead that exists only in a sitting of the demo story goes, with its mail, and the service is back at the real date.',
        '',
        `Type /${RESET} confirm to go ahead. A sitting of the demo story instead: /${RESET} day-1, /${RESET} day-2, /${RESET} day-3 or /${RESET} proactive-1; as starts for tests, /${RESET} proactive-2 and /${RESET} proactive-3.`,
      ].join('\n'),
      isTextDisplayOnly: true,
    }
  }
  let r: Reply
  try {
    r = await service($, options, 'POST', '/api/v1/admin/opportunities/reset', { actor: rm || 'RM' })
  } catch (err) {
    return {
      text: `prescreen: the service did not answer in time (${String(err).slice(0, 120)}). The opportunities may be partly reset: run /${RESET} confirm again.`,
      isTextDisplayOnly: true,
    }
  }
  if (r.status !== 200 || r.body?.reset !== true) {
    return { text: `prescreen: ${refused(r)}`, isTextDisplayOnly: true }
  }
  const done: Json[] = r.body.opportunities ?? []
  const removed: Json[] = r.body.removed ?? []
  return {
    text: [
      `Reset by ${String(r.body.actor)}: all ${done.length} opportunities are back to "mail waiting", nothing pulled.`,
      ...done.map(o => `- ${String(o.borrower)}${o.reply_withdrawn ? ': the released reply was taken out of the mailbox' : ''}`),
      ...(removed.length ? [`Removed with their mail (they exist only in a sitting): ${removed.map(o => String(o.borrower ?? o.opportunity_id)).join(', ')}.`] : []),
    ].join('\n'),
    context: [
      `The RM ran /${RESET}: every opportunity on the pre-screen service is back to "mail waiting", with nothing pulled. Everything earlier in this conversation about any lead (documents, checks, decisions, figures, requests, the memo) no longer holds. Read a lead again (opportunity_status, or workbench_view with compact: true) before saying anything about it.`,
    ],
    isTextDisplayOnly: true,
  }
}

export const register: Register = (on, options) => {
  const rm = typeof options.rm_name === 'string' ? options.rm_name.trim() : ''
  const chat = newChat()

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: RESET,
      description: 'Put the pre-screen leads back to "mail waiting", nothing pulled, for every RM; or set up a sitting of the demo story (day-1, day-2, day-3, proactive-1; proactive-2 and proactive-3 for tests). Asks to confirm',
      argumentHint: '[day-1|day-2|day-3|proactive-1|proactive-2|proactive-3] [confirm]',
    })
    // the terminal has a person at its prompt and no timer; the desktop app runs the engine as a host does
    chat.terminal = e.isInteractive === true
    if (!chat.terminal) watch($, options, chat, UNSEEN_MS)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: RESET }, async ($, e) => {
    let day = ''
    const result = await resetCommand($, e, options, rm, d => {
      day = d
    })
    // The reset of the proactive sitting is done: in the desktop app this chat, the chat of the reset, opens the
    // day's chat (Dec 11, 2026, part 1). The prompt stands under the reset's result, as the RM's own words would;
    // it is not awaited, since it waits for this command to end. Not after a listing, a build, a refusal, another
    // sitting or the plain reset; not in the terminal or under `claude -p`.
    if (day && (await inApp($, chat).catch(() => false))) {
      const text = `${OPEN_THE_DAY}: ${day}`
      // As the answer to the RM's typed command (`consent`) the engine queues it from here (seen in the app on
      // 2.1.345, Dec 11, 2026). Where it does not take that (a command no person typed, the test kit), a prompt
      // from this hook would wait on the command it is holding and is refused: then right after the command
      const later = () => $.clock.after(OPEN_AFTER_MS, () => void $.prompt.submit({ text, asUser: true }).catch(() => undefined))
      void $.prompt.submit({ text, asUser: true, consent: `Typed /${RESET} ${String(e.args ?? '').trim()}` }).catch(later)
    }
    return result
  })

  // a report of a task or an agent that enters as a prompt is not a line of the RM ("Check in" is known by its text
  // at `turn.start`, whoever sent it: it arrives there bare, the plugin's own too, seen on 2.1.345)
  on('prompt.submit', ($, e, next) => {
    const kind = e.origin?.kind
    if (kind === 'task-notification' || kind === 'observer') chat.reports.add(String(e.text))
    // stamped by the engine as another plugin's, a schedule's, a peer session's or a channel's: never the RM's own
    // line. Any other stamp, and none, is taken as the RM's: a line with no mark is hers
    else if (kind !== undefined && NOT_A_PERSON.has(kind)) chat.foreign.add(String(e.text))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    chat.writing = true
    // a line of the RM: anything that starts a turn but a "Check in" (whoever sent it), a report (by where its
    // prompt came from, or by the engine's frame around it), or no text at all
    const text = String(e.text ?? '')
    const report = chat.reports.delete(text) || IS_REPORT.test(text)
    const foreign = chat.foreign.has(text)
    chat.foreign.clear() // a mark is for the turn its prompt starts: none outlives it to meet the RM's own words
    chat.rmTurn = text.trim() !== '' && !IS_CHECK_IN.test(text) && !report
    // what the rule on reminders goes by: only what is known. A turn whose start carried no text is not known
    chat.notRm = IS_CHECK_IN.test(text) || report || foreign
    if (chat.rmTurn) chat.question = false // the RM's next line: the question that was open is answered or passed
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const end = await replyEnd($, e.answer).catch(() => lastLine(e.answer))
      if (end) {
        // the idle time counts from the end of the last reply, whatever started its turn; a turn in which nothing
        // was written does not count. Only a reply to a line of the RM opens a question: a "Check in" changes none
        chat.repliedAt = await $.clock.now()
        if (chat.rmTurn) chat.question = !chat.lines.has(end)
      }
      chat.writing = false
    }
    const draft = e.agentId === undefined ? undefined : chat.drafts.get(e.agentId)
    if (draft) await draftOver($, options, draft, `the drafter ended (${e.reason}) without a memo`)
    return next(e)
  })

  // the end of a memo drafter, whatever its end: the report goes to nobody. No turn of the main conversation starts
  // on it and the model writes no reply to it (Dec 13, 2026, part 2). By the agent's type, not by the drafters this
  // module started: a reload of the module forgets those while one may still be writing
  on('agent.report', { subagentType: DRAFTER }, () => ({ consumed: 'the pre-screen service tells the RM about the memo' }))

  on('tool.call', async ($, e, next) => {
    const m = TOOL.exec(String(e.tool))
    if (!m) return next(e)
    const tool = m[1] ?? ''
    const args = e as unknown as Json
    const id = typeof args.opportunity_id === 'string' ? args.opportunity_id : ''
    // the call goes on to the server; from what it answers in this chat the plugin keeps the service's lines
    const run = async (input: typeof e) => {
      const r = await next(input)
      if (e.agentId === undefined) learn(chat, r)
      return r
    }

    // the drafter of a background memo: its draft's id on its calls, should it leave it out. What else it may call is
    // the list in agents/memo-drafter.md. 2.1.310 does not show a plugin the calls of an agent it started: there the
    // id in the drafter's task has to do; the service sets the RM's name on the memo on every version
    const draft = e.agentId === undefined ? undefined : chat.drafts.get(e.agentId)
    if (draft && ['memo_parts', 'draft_memo', 'memo_draft_failed'].includes(tool)) {
      return run({ ...e, draft_id: draft.id } as typeof e)
    }
    // the opening marks the chat it was given in; only the plugin knows which one this is
    if (tool === 'pipeline_brief' && (args.opening === true || args.chat !== undefined)) {
      return run({ ...e, chat: args.opening === true ? await $.session.id() : undefined } as typeof e)
    }
    if (tool === 'memo_parts' && args.background === true) {
      const r = await run(e)
      const started = r.deny === undefined && !r.isError ? answered(r) : null
      if (started?.draft_id) await startDrafter($, options, chat, { opportunity: id, id: String(started.draft_id) })
      return r
    }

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
    const own = OWN_WORD.get(tool)
    if (own && e.agentId !== undefined) {
      return { deny: `prescreen: ${own} only in the RM's chat, on the RM's own word: never by an agent.` }
    }
    if (own && chat.notRm && !(tool === 'reminder_rule' && args.decision === 'decline')) {
      return { deny: `prescreen: ${own} only on the RM's own line in this chat, and this reply does not answer one (a "Check in", a report, or a line that came in from elsewhere). Record nothing: say in one line that you need the RM's own word in this chat.` }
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
    // only the day's chat moves the day (Dec 17, 2026, stage 4, 1.1): the service tests the chat this call is made
    // in, and only the plugin knows which one that is. After the checks above, whatever the model passed. Where the
    // engine gives no id the call goes without one, and the service refuses it unless the day's opening named no chat
    if (tool === 'next_day') return run({ ...input, chat: await $.session.id().catch(() => undefined) } as typeof e)
    return run(input)
  }).catch(($, e, next) => {
    if (next.called) return next(e)
    // a guard that broke must not wave a decision through
    const tool = TOOL.exec(String(e.tool))?.[1] ?? ''
    return ['record_decision', 'run_checks', 'send_borrower_request'].includes(tool) || OWN_WORD.has(tool)
      ? { deny: 'prescreen: the decision guard failed, so nothing was recorded. Try again in a moment.' }
      : next(e)
  })
}
