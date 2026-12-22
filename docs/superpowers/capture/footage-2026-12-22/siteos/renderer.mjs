// Runs the renderer's built Cloudflare worker in Node, with cloudflare:workers stubbed.
import { register } from 'node:module'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
register(new URL('./cf-hooks.mjs', import.meta.url))
const dir = path.dirname(new URL(import.meta.url).pathname)
const worker = (await import('./rdist/server/entry.mjs')).default
const CLIENT = path.join(dir, 'rdist/client')
const types = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' }
const ASSETS = { fetch: async (req) => { const p = path.join(CLIENT, decodeURIComponent(new URL(req.url).pathname)); if (p.startsWith(CLIENT) && fs.existsSync(p) && fs.statSync(p).isFile()) return new Response(fs.readFileSync(p), { headers: { 'content-type': types[path.extname(p)] ?? 'application/octet-stream' } }); return new Response('nf', { status: 404 }) } }
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c)
  const url = 'http://localhost:4621' + req.url
  const st = await ASSETS.fetch(new Request(url)); if (st.status === 200) { res.writeHead(200, Object.fromEntries(st.headers)); return res.end(Buffer.from(await st.arrayBuffer())) }
  try {
    const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), { ASSETS }, { waitUntil() {}, passThroughOnException() {} })
    console.log(req.method, req.url, r.status)
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()))
  } catch (e) { console.error(req.url, e); res.writeHead(500); res.end(String(e)) }
}).listen(4621, '127.0.0.1', () => console.log('renderer on 4621'))
