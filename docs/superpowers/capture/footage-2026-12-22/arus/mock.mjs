// Local mock of the two Supabase endpoints Arus uses (PostgREST + GoTrue), serving the
// fictional data from the repo's supabase/seed.sql, plus the scratch copy of dist/.
// ponytail: in-memory, only the query shapes Arus sends; not a PostgREST.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const PORT = 4610
const DIST = path.join(path.dirname(new URL(import.meta.url).pathname), 'dist')
const RINA = '11111111-1111-4111-8111-111111111111'
const BUDI = '22222222-2222-4222-8222-222222222222'
const WS_P = 'aaaaaaaa-0000-4000-8000-000000000001'
const WS = 'aaaaaaaa-0000-4000-8000-000000000002'
const now = () => new Date().toISOString()
const T0 = '2026-10-01T03:00:00.000Z'
const month = '2026-12-01'
const day = (n) => `2026-12-${String(1 + n).padStart(2, '0')}`

const db = {
  workspaces: [
    { id: WS_P, name: 'Personal', kind: 'personal', created_by: RINA, created_at: T0, updated_at: T0 },
    { id: WS, name: 'Household', kind: 'shared', created_by: RINA, created_at: T0, updated_at: T0 },
  ],
  workspace_members: [
    { workspace_id: WS_P, user_id: RINA, role: 'owner', created_at: T0, updated_at: T0 },
    { workspace_id: WS, user_id: RINA, role: 'owner', created_at: T0, updated_at: T0 },
    { workspace_id: WS, user_id: BUDI, role: 'editor', created_at: T0, updated_at: T0 },
  ],
  profiles: [
    { id: RINA, email: 'rina@demo.invalid', display_name: 'Rina Demo', avatar_url: null, created_at: T0, updated_at: T0 },
    { id: BUDI, email: 'budi@demo.invalid', display_name: 'Budi Demo', avatar_url: null, created_at: T0, updated_at: T0 },
  ],
  categories: [],
  accounts: [],
  transactions: [],
  budgets: [],
  invitations: [],
  audit_events: [],
  quick_add_tokens: [],
  quick_add_layouts: [],
}
const row = (o) => ({ id: randomUUID(), created_at: T0, updated_at: T0, ...o })
for (const ws of [WS_P, WS])
  for (const [name, kind, icon] of [
    ['Salary', 'income', 'banknote'], ['Freelance', 'income', 'laptop'], ['Other Income', 'income', 'circle-plus'],
    ['Food', 'expense', 'utensils'], ['Transport', 'expense', 'bus'], ['Shopping', 'expense', 'shopping-bag'],
    ['Bills', 'expense', 'receipt'], ['Health', 'expense', 'heart-pulse'], ['Education', 'expense', 'graduation-cap'],
    ['Entertainment', 'expense', 'clapperboard'], ['Other', 'expense', 'ellipsis'],
  ])
    db.categories.push(row({ workspace_id: ws, name, kind, icon, color: null, archived_at: null, created_by: RINA }))
const acct = (name, type, opening_balance, by) =>
  db.accounts.push(row({ workspace_id: WS, name, type, opening_balance, opening_date: '2026-10-02', currency: 'IDR', archived_at: null, created_by: by }))
acct('BCA', 'bank', 12500000, RINA); acct('Cash', 'cash', 450000, RINA); acct('GoPay', 'ewallet', 200000, BUDI)
const A = (n) => db.accounts.find((a) => a.name === n).id
const C = (n) => db.categories.find((c) => c.workspace_id === WS && c.name === n).id
const tx = (type, amount, d, acc, to, cat, payee, note, by) =>
  db.transactions.push(row({ workspace_id: WS, type, amount, occurred_on: day(d), account_id: A(acc), transfer_account_id: to && A(to),
    category_id: cat && C(cat), payee, note, client_request_id: randomUUID(), created_by: by, updated_by: by,
    created_at: `${day(d)}T05:00:00.000Z`, updated_at: `${day(d)}T05:00:00.000Z` }))
tx('income', 14000000, 0, 'BCA', null, 'Salary', 'PT Contoh Nusantara', 'Monthly salary', RINA)
tx('expense', 185000, 1, 'BCA', null, 'Food', 'Warung Tegal', null, RINA)
tx('expense', 62000, 2, 'GoPay', null, 'Food', 'Kopi Kenangan', 'Coffee run', BUDI)
tx('transfer', 1000000, 2, 'BCA', 'Cash', null, null, 'Weekly cash', RINA)
tx('expense', 320000, 5, 'Cash', null, 'Food', 'Pasar Minggu', 'Groceries', BUDI)
db.budgets.push(row({ workspace_id: WS, category_id: C('Food'), month, amount: 2500000, created_by: RINA }))

const balances = () =>
  db.accounts.map((a) => {
    let b = Number(a.opening_balance)
    for (const t of db.transactions) {
      if (t.account_id === a.id) b += t.type === 'income' ? Number(t.amount) : -Number(t.amount)
      if (t.type === 'transfer' && t.transfer_account_id === a.id) b += Number(t.amount)
    }
    return { account_id: a.id, workspace_id: a.workspace_id, balance: String(b) }
  })

const inRange = (t, p) => t.workspace_id === p.p_workspace && (!p.p_from || t.occurred_on >= p.p_from) && (!p.p_to || t.occurred_on <= p.p_to)
const monthEnd = (m) => { const d = new Date(m + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10) }
const rpc = {
  bootstrap_me: () => ({ approved: true, email: 'rina@demo.invalid' }),
  report_totals: (p) => {
    const ts = db.transactions.filter((t) => inRange(t, p) && (!p.p_type || t.type === p.p_type) &&
      (!p.p_account || t.account_id === p.p_account || t.transfer_account_id === p.p_account) && (!p.p_category || t.category_id === p.p_category))
    const sum = (k) => ts.filter((t) => t.type === k).reduce((s, t) => s + Number(t.amount), 0)
    return [{ income: String(sum('income')), expense: String(sum('expense')), net: String(sum('income') - sum('expense')), txn_count: ts.length }]
  },
  spending_by_category: (p) => {
    const m = new Map()
    for (const t of db.transactions.filter((t) => inRange(t, p) && t.type === 'expense')) m.set(t.category_id, (m.get(t.category_id) ?? 0) + Number(t.amount))
    return [...m].map(([id, total]) => { const c = db.categories.find((c) => c.id === id); return { category_id: id, category_name: c.name, color: c.color, total: String(total) } })
  },
  monthly_series: (p) => {
    const n = p.p_months ?? 6, anchor = p.p_anchor ?? month, out = []
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(anchor.slice(0, 7) + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - i)
      const m = d.toISOString().slice(0, 10), ts = db.transactions.filter((t) => inRange(t, { p_workspace: p.p_workspace, p_from: m, p_to: monthEnd(m) }))
      const sum = (k) => String(ts.filter((t) => t.type === k).reduce((s, t) => s + Number(t.amount), 0))
      out.push({ month: m, income: sum('income'), expense: sum('expense') })
    }
    return out
  },
  budget_progress: (p) => db.budgets.filter((b) => b.workspace_id === p.p_workspace && b.month === p.p_month).map((b) => {
    const c = db.categories.find((c) => c.id === b.category_id)
    const spent = db.transactions.filter((t) => inRange(t, { p_workspace: b.workspace_id, p_from: b.month, p_to: monthEnd(b.month) }) && t.type === 'expense' && t.category_id === b.category_id).reduce((s, t) => s + Number(t.amount), 0)
    return { budget_id: b.id, category_id: b.category_id, category_name: c.name, color: c.color, amount: String(b.amount), spent: String(spent), updated_at: b.updated_at }
  }),
  copy_budgets: () => 0,
}

const cast = (v) => (v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : v)
function filterRows(rows, params) {
  for (const [k, raw] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue
    const i = raw.indexOf('.'), op = raw.slice(0, i), v = raw.slice(i + 1)
    const f = {
      eq: (x) => String(x) === v, neq: (x) => String(x) !== v, gte: (x) => x >= v, lte: (x) => x <= v, gt: (x) => x > v, lt: (x) => x < v,
      is: (x) => x === cast(v), in: (x) => v.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/"/g, '')).includes(String(x)),
      ilike: (x) => new RegExp('^' + v.replace(/\*/g, '.*').replace(/%/g, '.*') + '$', 'i').test(x ?? ''),
    }[op]
    if (f) rows = rows.filter((r) => f(r[k]))
  }
  return rows
}
function orderRows(rows, order) {
  if (!order) return rows
  const keys = order.split(',').map((s) => { const [c, dir, nulls] = s.split('.'); return { c, desc: dir === 'desc', nf: nulls === 'nullsfirst' } })
  return [...rows].sort((a, b) => {
    for (const { c, desc, nf } of keys) {
      const x = a[c], y = b[c]
      if (x === y) continue
      if (x == null) return nf ? -1 : 1
      if (y == null) return nf ? 1 : -1
      const r = typeof x === 'number' ? x - y : String(x).localeCompare(String(y))
      return desc ? -r : r
    }
    return 0
  })
}
function embed(table, rows, select) {
  if (!select) return rows
  return rows.map((r) => {
    const o = { ...r }
    if (/workspaces!?/.test(select) && table === 'workspace_members') o.workspaces = db.workspaces.find((w) => w.id === r.workspace_id)
    if (/profiles!?/.test(select)) o.profiles = db.profiles.find((p) => p.id === r.user_id)
    return o
  })
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': 'Content-Range', ...headers })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

const USER = { id: RINA, aud: 'authenticated', role: 'authenticated', email: 'rina@demo.invalid', email_confirmed_at: T0, app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: { full_name: 'Rina Demo', email_verified: true }, created_at: T0, updated_at: T0 }

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let body = ''
  for await (const c of req) body += c
  const json = body ? JSON.parse(body) : undefined
  if (req.method === 'OPTIONS') return send(res, 204)
  if (url.pathname.startsWith('/auth/v1/')) {
    if (url.pathname === '/auth/v1/user') return send(res, 200, USER)
    if (url.pathname === '/auth/v1/logout') return send(res, 204)
    return send(res, 400, { error: 'mock: not supported' })
  }
  const m = url.pathname.match(/^\/rest\/v1\/(rpc\/)?(\w+)$/)
  if (m) {
    console.log(req.method, url.pathname + url.search)
    if (m[1]) return rpc[m[2]] ? send(res, 200, rpc[m[2]](json ?? Object.fromEntries(url.searchParams))) : send(res, 404, { message: 'mock: no rpc ' + m[2] })
    const table = m[2], P = url.searchParams, prefer = req.headers.prefer ?? '', single = (req.headers.accept ?? '').includes('vnd.pgrst.object')
    const src = table === 'account_balances' ? balances() : (db[table] ??= [])
    let out
    if (req.method === 'GET' || req.method === 'HEAD') {
      out = orderRows(filterRows(src, P), P.get('order'))
      const total = out.length, off = Number(P.get('offset') ?? 0)
      const rng = (req.headers.range ?? '').match(/(\d+)-(\d+)/)
      if (rng) out = out.slice(+rng[1], +rng[2] + 1)
      else if (P.get('limit')) out = out.slice(off, off + Number(P.get('limit')))
      out = embed(table, out, P.get('select'))
      const h = prefer.includes('count=') ? { 'Content-Range': `${off}-${off + out.length - 1}/${total}` } : {}
      if (req.method === 'HEAD') return send(res, 200, undefined, h)
      if (single) return out.length === 1 ? send(res, 200, out[0], h) : send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${out.length} rows` })
      return send(res, 200, out, h)
    }
    if (req.method === 'POST') {
      out = []
      for (const r of [].concat(json)) {
        const key = r.client_request_id ? (x) => x.client_request_id === r.client_request_id : table === 'budgets' ? (x) => x.workspace_id === r.workspace_id && x.category_id === r.category_id && x.month === r.month : null
        const hit = prefer.includes('resolution') && key && src.find(key)
        if (hit) { if (prefer.includes('merge')) Object.assign(hit, r, { updated_at: now() }); out.push(hit); continue }
        const n = { id: randomUUID(), created_at: now(), updated_at: now(), archived_at: null, ...r }
        src.push(n); out.push(n)
      }
    } else if (req.method === 'PATCH') {
      out = filterRows(src, P)
      for (const r of out) Object.assign(r, json, { updated_at: now() })
    } else if (req.method === 'DELETE') {
      out = filterRows(src, P)
      db[table] = src.filter((r) => !out.includes(r))
    }
    if (!prefer.includes('return=representation')) return send(res, 204)
    return single ? send(res, 200, out[0]) : send(res, 200, out)
  }
  // static dist with SPA fallback
  let f = path.join(DIST, decodeURIComponent(url.pathname))
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html')
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.html': 'text/html', '.webmanifest': 'application/manifest+json' }[path.extname(f)] ?? 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(f).pipe(res)
}).listen(PORT, '127.0.0.1', () => console.log('mock on', PORT))
