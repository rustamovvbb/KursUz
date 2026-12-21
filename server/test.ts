import { api } from './api'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createECDH, randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import data from '../data/seed.json'
const db = new DatabaseSync(':memory:')
db.exec(readFileSync('schema.sql', 'utf8'))
let count = 0
globalThis.fetch = async (url, init) => {
  if (String(url).includes('cbu.uz')) return Response.json(data.all)
  assert.equal(init.body.length, 4096)
  count++
  return new Response(null, { status: 201 })
}
const key = createECDH('prime256v1'),
  client = createECDH('prime256v1')
const env = {
  VAPID_PUBLIC: key.generateKeys('base64url'),
  VAPID_PRIVATE: key.getPrivateKey('base64url'),
  DB: {
    prepare(sql) {
      const stmt = db.prepare(sql)
      return {
        bind(...values) {
          return {
            first() {
              return stmt.get(...values)
            },
            run() {
              return { meta: stmt.run(...values) }
            },
            all() {
              return { results: stmt.all(...values) }
            },
          }
        },
        first() {
          return stmt.get()
        },
        all() {
          return { results: stmt.all() }
        },
      }
    },
  },
}
const device = crypto.randomUUID()
const body = {
  lang: 'ru',
  subscription: {
    endpoint: 'https://web.push.apple.com/example',
    keys: { p256dh: client.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') },
  },
  goals: [
    { id: crypto.randomUUID(), code: 'USD', value: 12118.67, direction: 'lte', enabled: true },
  ],
}
const run = async (method, path, payload?) => {
  const response = await api(
    new Request('https://example.org/api/' + path, {
      method,
      headers: { 'x-kurs-device': device },
      body: JSON.stringify(payload),
    }),
    env,
    {}
  )
  assert.equal(response.status, 200)
  return response.json()
}
const check = async () => {
  db.exec('DELETE FROM updates')
  return run('POST', 'check?scheduled=1')
}
await run('PUT', 'watch?test', body)
assert.equal(count, 1)
assert.equal((await check()).delivered, 1)
assert.equal((await check()).delivered, 0)
data.all[0].Rate = '12120.00'
assert.equal((await check()).delivered, 0)
data.all[0].Rate = '12117.00'
assert.equal((await check()).delivered, 1)
await run('DELETE', 'watch')
assert.equal((await run('GET', 'watch')).registered, false)
assert.equal(count, 3)
console.log(
  'PASS: mock delivery, threshold equality, duplicate suppression, second crossing, unsubscribe'
)
