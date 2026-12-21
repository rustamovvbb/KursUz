import { buildPushPayload, type PushSubscription } from '@block65/webcrypto-web-push'
import { z } from 'zod'
import {
  source,
  archive,
  parseRates,
  parseArchive,
  codes,
  reached,
  fmt,
  type Rate,
} from '../lib/rates'

export type Bindings = {
  DB?: D1Database
  VAPID_PUBLIC?: string
  VAPID_PRIVATE?: string
  VAPID_SUBJECT?: string
  FRONTEND?: string
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
const subscription = z.object({
  endpoint: z
    .string()
    .max(2048)
    .url()
    .refine((s) => {
      const u = new URL(s)
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
          u.hostname
        )
      )
    }),
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z.string().regex(/^[\w-]{87}$/),
  }),
  expirationTime: z.number().nullable().default(null),
})
const config = z.object({
  lang: z.enum(['ru', 'uz']),
  subscription,
  goals: z
    .array(
      z.object({
        id: z.string().uuid(),
        code: z.enum(codes),
        value: z.number().positive().max(1e12),
        enabled: z.boolean(),
        direction: z.enum(['lte', 'gte']),
      })
    )
    .max(20),
})
type Watch = z.infer<typeof config> & { sent: string[] }
type Row = { device: string; config: string; revision: number }
async function cached<T>(
  db: D1Database,
  name: string,
  lifetime: number,
  url: string,
  parse: (raw: unknown) => T
) {
  const prior = await db
    .prepare('SELECT * FROM updates WHERE name=?')
    .bind(name)
    .first<{ content: string; checked: number }>()
  if (prior && Date.now() - prior.checked < lifetime)
    return { data: JSON.parse(prior.content) as T, checked: prior.checked, stale: false }
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(9500),
    })
    if (!res.ok) throw Error('CBU')
    const data = parse(await res.json())
    const checked = Date.now()
    await db
      .prepare('INSERT OR REPLACE INTO updates(name,content,checked) VALUES(?,?,?)')
      .bind(name, JSON.stringify(data), checked)
      .run()
    return { data, checked, stale: false }
  } catch {
    if (prior) return { data: JSON.parse(prior.content) as T, checked: prior.checked, stale: true }
    throw Error('CBU unavailable')
  }
}
async function push(env: Bindings, sub: PushSubscription, data: Record<string, string>) {
  if (!env.VAPID_PRIVATE || !env.VAPID_PUBLIC) throw Error('no vapid')
  let stage = 'encode'
  try {
    const payload = await buildPushPayload({ data, options: { ttl: 21600 } }, sub, {
      subject: env.VAPID_SUBJECT || 'https://kursuz-rate.bentrhubarb4.chatgpt.site/',
      publicKey: env.VAPID_PUBLIC,
      privateKey: env.VAPID_PRIVATE,
    })
    stage = 'send'
    const headers = new Headers(payload.headers)
    headers.delete('content-length')
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers,
      body: payload.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    })
    return res.status
  } catch (e) {
    const name = e instanceof Error ? e.name : 'error'
    const detail =
      e instanceof Error
        ? e.message.replace(/https?:[^ ]+|[A-Za-z0-9_-]{20,}/g, '…').slice(0, 110)
        : ''
    console.error('Push', stage, name, detail)
    return stage === 'encode' ? -1 : -2
  }
}
async function check(db: D1Database, env: Bindings, rates: Rate[]) {
  const now = Date.now()
  const lock = await db
    .prepare(
      "INSERT INTO updates VALUES('lock','',?) ON CONFLICT(name) DO UPDATE SET checked=excluded.checked WHERE updates.checked<?"
    )
    .bind(now, now - 60000)
    .run()
  if (!lock.meta.changes) return { skipped: true }
  const { results } = await db
    .prepare('SELECT device,config,revision FROM watchers ORDER BY updated ASC LIMIT 12')
    .all<Row>()
  let delivered = 0,
    failed = 0
  for (const row of results) {
    const w: Watch = JSON.parse(row.config)
    const active = w.goals.filter(
      (g) => g.enabled && reached(g, rates.find((r) => r.code === g.code)!.value)
    )
    const pending = active.filter((g) => !w.sent.includes(g.id))
    w.sent = active.filter((g) => w.sent.includes(g.id)).map((g) => g.id)
    if (pending.length) {
      const uz = w.lang === 'uz'
      const lines = pending.map((g) => {
        const r = rates.find((r) => r.code === g.code)!
        return (
          g.code +
          ' ' +
          fmt(r.value) +
          (g.direction === 'gte' ? ' ≥ ' : ' ≤ ') +
          fmt(g.value) +
          (uz ? ' so‘m' : ' сум')
        )
      })
      const status = await push(env, w.subscription, {
        title: uz ? 'KursUz · Maqsadga yetildi' : 'KursUz · Цель достигнута',
        body: lines.join('\n'),
        tag: 'kurs-' + pending[0].id,
      }).catch(() => 0)
      if (status === 404 || status === 410) {
        await db
          .prepare('DELETE FROM watchers WHERE device=? AND revision=?')
          .bind(row.device, row.revision)
          .run()
        continue
      }
      if (status >= 200 && status < 300) {
        w.sent.push(...pending.map((g) => g.id))
        delivered++
      } else failed++
    }
    await db
      .prepare(
        'UPDATE watchers SET config=?,updated=?,revision=revision+1 WHERE device=? AND revision=?'
      )
      .bind(JSON.stringify(w), now, row.device, row.revision)
      .run()
  }
  const stats = { checked: now, rateDate: rates[0].date, delivered, failed }
  await db
    .prepare("INSERT OR REPLACE INTO updates VALUES('last',?,?)")
    .bind(JSON.stringify(stats), now)
    .run()
  return stats
}
export async function api(req: Request, env: Bindings, ctx: ExecutionContext) {
  const url = new URL(req.url),
    origin = req.headers.get('origin')
  const other = origin && origin !== url.origin
  if (
    other &&
    !(env.FRONTEND
      ? origin === env.FRONTEND
      : /^(https:\/\/[a-z0-9-]+\.github\.io|http:\/\/(localhost|127\.0\.1):\d{1,5})$/.test(origin))
  )
    return json({}, 403)
  let res: Response
  try {
    res =
      req.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await route(req, env, ctx)
  } catch (e) {
    console.error(
      'API',
      url.pathname,
      e instanceof Error ? e.name : 'error',
      e instanceof Error
        ? e.message.replace(/https?:[^ ]+|[A-Za-z0-9_-]{20,}/g, '…').slice(0, 110)
        : ''
    )
    res = json({ error: 'unavailable' }, 503)
  }
  if (other) {
    res.headers.set('Access-Control-Allow-Origin', origin)
    res.headers.set('Vary', 'Origin')
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type,X-Kurs-Device')
    res.headers.set('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS')
    res.headers.set('Access-Control-Max-Age', '600')
  }
  return res
}
async function route(req: Request, env: Bindings, ctx: ExecutionContext) {
  const u = new URL(req.url),
    path = u.pathname
  const db = env.DB
  if (!db) return json({ error: 'storage' }, 503)

  if (path === '/api/background') {
    const job = await db
      .prepare("SELECT checked FROM updates WHERE name='schedule'")
      .first<{ checked: number }>()
    return json({ active: !!job && Date.now() - job.checked < 26 * 3600000 })
  }
  if (path === '/api/push-key') return json({ key: env.VAPID_PRIVATE ? env.VAPID_PUBLIC : null })
  if (path === '/api/history') {
    const code = u.searchParams.get('code') || ''
    if (!codes.some((c) => c === code)) return json({}, 400)
    return json(await cached(db, code, 3600000, archive + code, parseArchive))
  }
  if (path === '/api/rates' || (path === '/api/check' && req.method === 'POST')) {
    const rates = await cached(db, 'rates', 300000, source, parseRates)
    if (path === '/api/check') {
      if (rates.stale) return json({ error: 'stale' }, 503)
      const result = await check(db, env, rates.data)
      if (u.searchParams.get('scheduled') === '1') {
        await db
          .prepare("INSERT OR REPLACE INTO updates VALUES('schedule','ok',?)")
          .bind(Date.now())
          .run()
      }
      return json(result)
    }
    if (!rates.stale) ctx.waitUntil(check(db, env, rates.data))
    return json(rates)
  }
  if (path === '/api/status') {
    const last = await db
      .prepare("SELECT content FROM updates WHERE name='last'")
      .first<{ content: string }>()
    return json(last ? JSON.parse(last.content) : null)
  }
  if (path !== '/api/watch') return json({}, 404)
  const token = req.headers.get('x-kurs-device') || ''
  if (!/^[a-f0-9-]{36}$/.test(token)) return json({}, 403)
  const key = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))
  ).join('.')
  if (req.method === 'DELETE') {
    await db.prepare('DELETE FROM watchers WHERE device=?').bind(key).run()
    return json({ ok: true })
  }
  const prior = await db
    .prepare('SELECT config FROM watchers WHERE device=?')
    .bind(key)
    .first<{ config: string }>()
  if (req.method === 'GET') return json({ registered: !!prior })
  if (req.method !== 'PUT' || Number(req.headers.get('content-length')) > 16000)
    return json({}, 400)
  const body = config.safeParse(await req.json())
  if (!body.success || !env.VAPID_PRIVATE || !env.VAPID_PUBLIC) return json({}, 400)
  const old: Watch | null = prior ? JSON.parse(prior.config) : null
  const sent =
    old?.sent.filter((id) =>
      body.data.goals.some(
        (g) =>
          g.enabled &&
          g.id === id &&
          JSON.stringify(old.goals.find((o) => o.id === id)) === JSON.stringify(g)
      )
    ) ?? []
  // При добавлении цели учитываем уже опубликованный курс без ожидания следующего опроса.
  const recent = await db
    .prepare('SELECT content,checked FROM updates WHERE name=?')
    .bind('rates')
    .first<{ content: string; checked: number }>()
  const rates: Rate[] =
    recent && Date.now() - recent.checked < 600000 ? JSON.parse(recent.content) : []
  const hits = body.data.goals.filter(
    (g) =>
      g.enabled &&
      !sent.includes(g.id) &&
      rates.some((r) => r.code === g.code && reached(g, r.value))
  )
  const test = u.searchParams.has('test')
  let tested = 0
  if (test || hits.length) {
    const ru = body.data.lang === 'ru'
    const lines = hits.map(
      (g) =>
        g.code +
        ' ' +
        fmt(rates.find((r) => r.code === g.code)!.value) +
        (g.direction === 'gte' ? ' ≥ ' : ' ≤ ') +
        fmt(g.value) +
        (ru ? ' сум' : ' so‘m')
    )
    const status = await push(env, body.data.subscription, {
      title: hits.length
        ? ru
          ? 'KursUz · Цель достигнута'
          : 'KursUz · Maqsadga yetildi'
        : 'KursUz',
      body: hits.length
        ? lines.join('\n')
        : ru
          ? 'Уведомления включены'
          : 'Bildirishnomalar yoqildi',
      tag: hits.length ? 'kurs-' + hits[0].id : 'kurs-test',
    })
    tested = status
    if (status === 404 || status === 410) return json({ error: 'expired' }, 410)
    if (status >= 200 && status < 300) sent.push(...hits.map((g) => g.id))
    else if (test) {
      console.warn('Push service status', status)
      return json(
        { error: status === -1 ? 'encode' : status === -2 ? 'send' : 'provider', status },
        502
      )
    }
  }
  await db
    .prepare(
      'INSERT INTO watchers VALUES(?,?,1,?) ON CONFLICT(device) DO UPDATE SET config=excluded.config,revision=revision+1,updated=excluded.updated'
    )
    .bind(key, JSON.stringify({ ...body.data, sent }), Date.now())
    .run()
  return json({ ok: true, tested })
}
