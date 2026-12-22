// Local mock of the two Supabase endpoints the SiteOS Studio uses (PostgREST + GoTrue), starting empty;
// pages come from the Studio's own business packs. Also serves the scratch copy of studio dist/.
// ponytail: in-memory, only the query shapes the Studio sends; not a PostgREST.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const PORT = 4620
const DIST = path.join(path.dirname(new URL(import.meta.url).pathname), 'sdist')
const USER_ID = '33333333-3333-4333-8333-333333333333'
const now = () => new Date().toISOString()
const db = { sites: [], site_members: [], pages: [], page_drafts: [], page_versions: [], globals: [], forms: [], content_entries: [], assets: [], asset_usages: [], redirects: [], form_submissions: [], audit_logs: [] }
const rpc = {
  create_site: (p) => { const id = randomUUID(); db.sites.push({ id, name: p.p_name, slug: p.p_slug, theme: p.p_theme, business_type: p.p_business_type, settings: {}, created_at: now(), updated_at: now() }); db.site_members.push({ site_id: id, user_id: USER_ID, role: 'owner' }); return id },
  update_site_theme: (p) => { Object.assign(db.sites.find((s) => s.id === p.p_site), { theme: p.p_theme }); return null },
  update_site_settings: (p) => { const s = db.sites.find((s) => s.id === p.p_site); s.settings = p.p_settings ?? s.settings; if (p.p_lang) s.lang = p.p_lang; return null },
  create_page: (p) => { const id = randomUUID(); db.pages.push({ id, site_id: p.p_site, slug: p.p_slug, title: p.p_title, sort_order: db.pages.length, published_version_id: null, published_at: null, created_at: now() }); db.page_drafts.push({ page_id: id, document: p.p_document, revision: 1, updated_at: now() }); return id },
  save_page_draft: (p) => { const d = db.page_drafts.find((d) => d.page_id === p.p_page); d.document = p.p_document; d.revision += 1; d.updated_at = now(); return d.revision },
  save_global: (p) => { const g = db.globals.find((g) => g.id === (p.p_global ?? p.p_id)); if (g) { Object.assign(g, { section: p.p_section ?? g.section, revision: g.revision + 1, updated_at: now() }); return g.revision } return 1 },
  page_refs: () => [], global_refs: () => [], content_entry_refs: () => [],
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
    if (table === 'sites') o.site_members = db.site_members.filter((m) => m.site_id === r.id)
    if (/pages\(/.test(select) && r.page_id) o.pages = db.pages.find((p) => p.id === r.page_id)
    return o
  })
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': 'Content-Range', ...headers })
  res.end(body === undefined ? '' : JSON.stringify(body))
}

const USER = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'owner@demo.invalid', email_confirmed_at: now(), app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: now(), updated_at: now() }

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
    const src = (db[table] ??= [])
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
        const key = null
        const hit = prefer.includes('resolution') && key && src.find(key)
        if (hit) { if (prefer.includes('merge')) Object.assign(hit, r, { updated_at: now() }); out.push(hit); continue }
        const n = { id: randomUUID(), created_at: now(), updated_at: now(), revision: 1, ...r }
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
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.html': 'text/html', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(f).pipe(res)
}).listen(PORT, '127.0.0.1', () => console.log('mock on', PORT))
