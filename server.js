// Asks clothing stores for products, for the Fitted app: a web page may not ask them itself. Gets a few words, never photos, and keeps no log of them.
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

/** Stores with a public product search. `her`: mostly for women. */
export const SHOPS = [
  ['www.dtlr.com'], ['www.shoepalace.com'], ['kith.com'], ['www.culturekings.com'], ['feature.com'], ['undefeated.com'], ['sneakerpolitics.com'], ['www.socialstatuspgh.com'], ['cncpts.com'], ['bdgastore.com'],
  ['us.princesspolly.com', 'her'], ['www.stevemadden.com', 'her'], ['edikted.com', 'her'], ['www.whitefoxboutique.com', 'her'], ['www.petalandpup.com', 'her'], ['www.jaxxon.com', 'jewel'], ['www.hatclub.com', 'hat'],
]
/** Stores that photograph clothes without a person in them. Those look best on the model, so they come first among equals. */
const ALONE = ['kith.com', 'feature.com', 'undefeated.com', 'sneakerpolitics.com', 'bdgastore.com', 'cncpts.com', 'www.socialstatuspgh.com']
const ORIGINS = ['https://samuelclark04.github.io', 'http://localhost:8317'], KIDS = /\b(kids?|toddlers?|infants?|baby|grade[- ]school|pre[- ]?school|little|big kids|boys|girls|gs|ps|td|crib)\b/i
const wordsOf = t => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
const kept = new Map(), HOURS = 12 * 36e5
async function once(key, make) {
  const had = kept.get(key)
  if (had && had.until > Date.now()) return had.value
  const value = await make()
  if (kept.size > 500) kept.delete(kept.keys().next().value)
  kept.set(key, { value, until: Date.now() + HOURS })
  return value
}
async function ask(url) {
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'fitted-search/1.0' }, signal: AbortSignal.timeout(6000), redirect: 'follow' })
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`)
  return r.json()
}
/** Pictures come from the stores' shared picture server only, which web pages may read. */
export const picture = u => { try { const p = new URL(u, 'https://cdn.shopify.com'); if (p.pathname.startsWith('/cdn/shop/') && p.host !== 'cdn.shopify.com') return null; return p.protocol === 'https:' && p.host === 'cdn.shopify.com' ? p.href.split('?')[0] : null } catch { return null } }
/** How many of the words a title has. Whole words count, and a year or size does not have to be there. */
export function score(title, words) {
  const has = new Set(wordsOf(title)), hit = words.filter(w => has.has(w) || has.has(w + 's') || has.has(w.replace(/s$/, ''))).length
  return hit / Math.max(words.length, 1) - Math.min(has.size, 20) * 0.002
}
export function shopsFor(words, her) {
  const t = ` ${words.join(' ')} `, want = / (chains?|necklace|bracelet|earrings?|pendant|ring) /.test(t) ? 'jewel' : / (cap|hat|beanie|snapback|fitted) /.test(t) ? 'hat' : her ? 'her' : null
  return SHOPS.filter(([, only]) => !only || only === want).map(s => s[0])
}
export async function search(q, her) {
  const words = wordsOf(q), isKids = KIDS.test(q)
  const lists = await Promise.allSettled(shopsFor(words, her).map(async shop => {
    const j = await ask(`https://${shop}/search/suggest.json?` + new URLSearchParams({ q, 'resources[type]': 'product', 'resources[limit]': '8', 'resources[options][unavailable_products]': 'show' }))
    return (j?.resources?.results?.products ?? []).map(p => ({ title: String(p.title ?? '').slice(0, 140), brand: String(p.vendor ?? '').slice(0, 60), shop, page: `https://${shop}${String(p.url ?? '').split('?')[0]}`, picture: picture(p.featured_image?.url ?? p.image) }))
  }))
  const seen = new Set(), items = lists.flatMap(l => l.status === 'fulfilled' ? l.value : []).filter(i => i.picture && /^https:\/\/[^/]+\/products\/[^/]+$/.test(i.page) && (isKids || !KIDS.test(i.title)) && !seen.has(i.picture) && seen.add(i.picture))
  const failed = lists.filter(l => l.status === 'rejected').map(l => l.reason?.message)
  if (failed.length) console.warn('no answer:', failed.join('; '))
  if (failed.length === lists.length) throw new Error('No store answered. Try again in a minute.')
  return { items: items.map(i => ({ ...i, score: score(`${i.brand} ${i.title}`, words) + (ALONE.includes(i.shop) ? 0.1 : 0) })).filter(i => i.score > 0.2).sort((a, b) => b.score - a.score).slice(0, 24) }
}
/** All pictures of one product, usually the front and the back. */
export async function item(page) {
  const u = new URL(page)
  if (u.protocol !== 'https:' || !SHOPS.some(s => s[0] === u.host) || !/^\/products\/[^/]+$/.test(u.pathname)) throw Object.assign(new Error('Unknown page'), { status: 400 })
  const p = await ask(`https://${u.host}${u.pathname}.js`)
  return { title: String(p.title ?? '').slice(0, 140), pictures: [...new Set((p.images ?? []).map(picture).filter(Boolean))].slice(0, 12) }
}

const asked = new Map()
setInterval(() => asked.clear(), 60000).unref()
export const server = createServer(async (q, r) => {
  const origin = q.headers.origin, send = (code, body) => { r.writeHead(code, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff', vary: 'Origin', ...(ORIGINS.includes(origin) && { 'access-control-allow-origin': origin }) }); r.end(JSON.stringify(body)) }
  try {
    const u = new URL(q.url, 'http://x'), who = String(q.headers['x-forwarded-for'] ?? q.socket.remoteAddress).split(',')[0], n = (asked.get(who) ?? 0) + 1
    if (q.method !== 'GET') return send(405, { error: 'Only GET' })
    if (u.pathname === '/') return send(200, { ok: true })
    asked.set(who, n)
    if (n > 40) return send(429, { error: 'Too many searches. Wait a minute.' })
    if (u.pathname === '/search') {
      const text = (u.searchParams.get('q') ?? '').trim().slice(0, 100), her = u.searchParams.get('her') === '1'
      if (wordsOf(text).length === 0) return send(400, { error: 'What are you looking for?' })
      return send(200, await once(`s ${her} ${text.toLowerCase()}`, () => search(text, her)))
    }
    if (u.pathname === '/item') { const page = u.searchParams.get('page') ?? ''; return send(200, await once('i ' + page, () => item(page))) }
    send(404, { error: 'Nothing here' })
  } catch (e) { send(e.status ?? 502, { error: e.status ? e.message : e.message?.startsWith('No store') ? e.message : 'The store did not answer.' }) }
})
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) server.listen(process.env.PORT ?? 8318, () => console.log('ready'))
