import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRates, series, amount, reached } from './lib/rates.ts'
import seed from './data/seed.json' with { type: 'json' }
test('CBU rates and chart agree', () => {
  const rates = parseRates(seed.all)
  assert.equal(rates.length, 6)
  for (const r of rates) {
    assert.deepEqual(seed[r.code].at(-1), [r.date, r.value])
    for (const range of [7, 30, 366]) {
      const shown = series(seed[r.code], r, range)
      assert.ok(shown.length >= 2)
      assert.ok(shown.every(([date], i) => !i || shown[i - 1][0] < date))
      assert.ok(Date.parse(shown.at(-1)[0]) - Date.parse(shown[0][0]) < range * 86400000)
    }
  }
})
test('reject invalid input and support localized decimal values', () => {
  for (const price of ['1..2', '-5', '1e4', '0,001', '']) assert.ok(Number.isNaN(amount(price)))
  assert.equal(amount('12 300,15'), 12300.15)
})
test('both directions include target and handle skipped prices', () => {
  for (const direction of ['gte', 'lte']) {
    const goal = { direction, value: 12000 }
    assert.equal(reached(goal, 12000), true)
    assert.equal(reached(goal, 12010), direction === 'gte')
    assert.equal(reached(goal, 11990), direction === 'lte')
  }
})
