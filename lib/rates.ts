export const codes = ['USD', 'EUR', 'RUB', 'GBP', 'CNY', 'KZT'] as const
export type Code = (typeof codes)[number]
export type Rate = { code: Code; date: string; value: number; diff: number }
export type Point = [string, number]
export type Goal = {
  id: string
  code: Code
  direction: 'lte' | 'gte'
  value: number
  enabled: boolean
}
export const source = 'https://cbu.uz/ru/arkhiv-kursov-valyut/json/'
export const archive = 'https://cbu.uz/common/json/amcharts.php?rate='
export function parseRates(raw: unknown): Rate[] {
  if (!Array.isArray(raw)) throw Error('CBU')
  return codes.map((code) => {
    const row = raw.find((r) => r.Ccy === code)
    const date = row.Date.split('.').reverse().join('-')
    const value = Number(row.Rate) / Number(row.Nominal)
    const diff = Number(row.Diff) / Number(row.Nominal)
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(value) ||
      value <= 0 ||
      !Number.isFinite(diff)
    )
      throw Error('Invalid rate')
    return { code, date, value, diff }
  })
}
export function parseArchive(raw: unknown): Point[] {
  if (!Array.isArray(raw)) throw Error('Archive')
  const points = raw
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number(p.value) > 0)
    .slice(-310)
  if (points.length < 2) throw Error('Empty archive')
  return points.map((p) => [p.date, Number(p.value)])
}
export function reached(goal: Goal, rate: number) {
  return goal.direction === 'gte' ? rate >= goal.value : rate <= goal.value
}
export function series(points: Point[], rate: Rate, days: number): Point[] {
  const lo = Date.parse(rate.date) - (days - 1) * 86400000
  return [
    ...points.filter(([date]) => date < rate.date && Date.parse(date) >= lo),
    [rate.date, rate.value],
  ]
}
export function amount(s: string) {
  const clean = s.replace(/\s/g, '').replace(',', '.')
  return /^\d{1,12}(\.\d{0,2})?$/.test(clean) ? Number(clean) : NaN
}
export function fmt(n: number, precision = 2) {
  return n
    .toLocaleString('ru-RU', { minimumFractionDigits: precision, maximumFractionDigits: precision })
    .replace(/^(\d)(\d{3})(?=,|$)/, '$1 $2')
}
