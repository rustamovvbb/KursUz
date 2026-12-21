import { API_URL } from './config'
import { useEffect, useState, createContext, useContext, useRef } from 'react'
import seed from '../data/seed.json'
import {
  codes,
  source,
  archive,
  parseRates,
  parseArchive,
  series,
  fmt,
  type Point,
  type Code,
  type Rate,
} from '../lib/rates'
import { ChevronDown, RefreshCw } from 'lucide-react'

export const strings = createContext((ru: string, uz: string) => ru)
export const useT = () => useContext(strings)
export const flags = { USD: 'us', EUR: 'eu', RUB: 'ru', GBP: 'gb', CNY: 'cn', KZT: 'kz', UZS: 'uz' }
export const titles = {
  USD: ['Доллар США', 'AQSH dollari'],
  EUR: ['Евро', 'Yevro'],
  GBP: ['Фунт стерлингов', 'Funt sterling'],
  RUB: ['Российский рубль', 'Rossiya rubli'],
  CNY: ['Китайский юань', 'Xitoy yuani'],
  KZT: ['Казахстанский тенге', 'Qozog‘iston tengesi'],
  UZS: ['Узбекский сум', 'O‘zbek so‘mi'],
}
export function read<T>(key: string, other: T): T {
  try {
    const val = localStorage.getItem('kurs3:' + key)
    return val ? JSON.parse(val) : other
  } catch {
    return other
  }
}
export function save(key: string, val: unknown) {
  try {
    localStorage.setItem('kurs3:' + key, JSON.stringify(val))
    return true
  } catch {
    return false
  }
}
export function useSaved<T>(key: string, initial: T) {
  const [state, set] = useState<T>(() => read(key, initial))
  useEffect(() => {
    save(key, state)
  }, [state, key])
  return [state, set] as const
}
export async function get<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url.startsWith('/api/') ? API_URL + url : url, {
    signal: AbortSignal.timeout(11000),
    cache: 'no-store',
    ...init,
  })
  if (!res.ok) throw Error(String(res.status))
  return res.json() as Promise<T>
}
type Market = { data: Rate[]; checked: number; stale: boolean }
type History = Record<Code, Point[]>
const snapshot: Market = { data: parseRates(seed.all), checked: 0, stale: true }
export function useMarket() {
  const [market, setMarket] = useState<Market>(() => read('rates', snapshot))
  const [history, setHistory] = useState<History>(
    () => Object.fromEntries(codes.map((k) => [k, read(k, seed[k])])) as History
  )
  const [busy, setBusy] = useState(true)
  const running = useRef(false)
  async function refresh() {
    if (running.current) return
    running.current = true
    setBusy(true)
    let result: Market | undefined
    try {
      result = await get<Market>('/api/rates')
      if (!result?.data?.length || result.stale) throw Error()
    } catch {
      try {
        result = { data: parseRates(await get(source)), checked: Date.now(), stale: false }
      } catch {}
    }
    const next = result
    setMarket((old) => {
      if (!next?.data?.length || old.data[0].date > next.data[0].date)
        return { ...old, stale: true }
      save('rates', next)
      return next
    })
    setBusy(false)
    running.current = false
    if (!next?.data?.length || next.stale) return
    await Promise.allSettled(
      codes.map(async (code) => {
        if (read<Point[]>(code, []).at(-1)?.[0] === next.data.find((r) => r.code === code)?.date)
          return
        let points: Point[]
        try {
          const h = await get<{ stale: boolean; data: Point[] }>('/api/history?code=' + code)
          if (h.stale) throw Error()
          points = h.data
        } catch {
          points = parseArchive(await get(archive + code))
        }
        if (points?.length > 1 && points.at(-1)![0] >= seed[code].at(-1)![0]) {
          save(code, points)
          setHistory((old) => ({ ...old, [code]: points }))
        }
      })
    )
  }
  useEffect(() => {
    refresh()
    const run = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const timer = setInterval(run, 300000)
    const retry = setTimeout(() => {
      if (!read<Market>('rates', snapshot).checked) run()
    }, 30000)
    window.addEventListener('online', run)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearInterval(timer)
      clearTimeout(retry)
      window.removeEventListener('online', run)
      document.removeEventListener('visibilitychange', run)
    }
  }, [])
  return { market, history, busy, refresh }
}
export function Flag({ code }: { code: keyof typeof flags }) {
  return <img className="flag" src={'./flags/' + flags[code] + '.svg'} alt="" />
}
export function Pair({ code, onPick }: { code: Code; onPick?: (v: Code) => void }) {
  const t = useT(),
    names = titles[code]
  return (
    <div className="pair">
      <Flag code={code} />
      <div className="pairtext">
        <strong>
          {code} / UZS {onPick && <ChevronDown size={18} />}
        </strong>
        <span>
          {t(names[0], names[1])}
          <span className="uzname"> / {t(titles.UZS[0], titles.UZS[1])}</span>
        </span>
      </div>
      {onPick && (
        <select
          aria-label={t('Выбрать валюту', 'Valyutani tanlash')}
          value={code}
          onChange={(e) => onPick(e.target.value as Code)}
        >
          {codes.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
    </div>
  )
}
export function Change({ rate }: { rate: Rate }) {
  const p = (rate.diff / (rate.value - rate.diff)) * 100
  return (
    <span className={'delta ' + (p < 0 ? 'red' : '')}>
      {p > 0 ? '+' : ''}
      {fmt(p)}%
    </span>
  )
}
export function Spark({ data, id }: { data: Point[]; id: string }) {
  const vs = data.map((v) => v[1]),
    lo = Math.min(...vs),
    span = Math.max(...vs) - lo || 1
  const path = vs
    .map(
      (v, i) =>
        (i ? 'L' : 'M') +
        (100 * i) / Math.max(1, vs.length - 1) +
        ' ' +
        (40 - ((v - lo) * 36) / span)
    )
    .join(' ')
  return (
    <svg className="spark" viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".28" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' L100 50H0Z'} fill={'url(#' + id + ')'} />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
export function dateText(iso: string) {
  return iso.split('-').reverse().join('.')
}
export function Chart({
  rate,
  points,
  days,
  setDays,
  target,
  onPick,
  market,
  busy,
  refresh,
}: {
  rate: Rate
  points: Point[]
  days: number
  setDays: (n: number) => void
  target?: number
  onPick: (c: Code) => void
  market: Market
  busy: boolean
  refresh: () => void
}) {
  const t = useT(),
    [hover, setHover] = useState<number | null>(null)
  const data = series(points, rate, days),
    vals = data.map((d) => d[1])
  const min = Math.min(...vals),
    max = Math.max(...vals),
    delta = Math.max(max - min, rate.value * 0.001)
  const show = target && target > min - delta * 1.5 && target < max + delta * 1.5 ? target : null
  const lo = Math.min(min, show ?? min) - delta * 0.13,
    hi = Math.max(max, show ?? max) + delta * 0.16
  const start = Date.parse(data[0][0]),
    end = Date.parse(rate.date)
  const x = (date: string) =>
    end === start ? 100 : ((Date.parse(date) - start) / (end - start)) * 100
  const y = (v: number) => ((hi - v) / (hi - lo)) * 100
  const path = data.map(([d, v], i) => (i ? 'L' : 'M') + x(d) * 10 + ' ' + y(v) * 3).join(' ')
  const tick = (i: number) => {
    const d = new Date(start + ((end - start) * i) / 6)
    const month = t(
      'янв фев мар апр май июн июл авг сен окт ноя дек',
      'yan fev mar apr may iyn iyl avg sen okt noy dek'
    ).split(' ')[d.getUTCMonth()]
    return days < 366 ? d.getUTCDate() + ' ' + month : month
  }
  const dot = hover !== null ? data[hover] : undefined
  const percent = y(rate.value)
  return (
    <section className="panel chart">
      <div className="charthead">
        <Pair code={rate.code} onPick={onPick} />
        <button
          className={'datebtn ' + (market.stale && !busy ? 'old' : '')}
          onClick={refresh}
          disabled={busy}
          title={t('Обновить курс', 'Yangilash')}
        >
          <RefreshCw className={busy ? 'spin' : ''} size={14} />
          {market.stale && !busy ? t('Архив', 'Arxiv') : t('ЦБ', 'MB')} · {dateText(rate.date)}
        </button>
      </div>
      <div className="price">
        <b>
          {fmt(rate.value)} {t('сум', 'so‘m')}
        </b>
        <Change rate={rate} />
      </div>
      {data.length < 2 ? (
        <div className="missing">{t('Нет истории за период', 'Davr uchun tarix yo‘q')}</div>
      ) : (
        <div className="graph">
          <div
            className="plot"
            role="slider"
            tabIndex={0}
            aria-label={t('График курса', 'Kurs grafigi')}
            aria-valuemin={0}
            aria-valuemax={data.length - 1}
            aria-valuenow={dot ? hover! : data.length - 1}
            aria-valuetext={dateText(dot?.[0] ?? rate.date) + ' ' + fmt(dot?.[1] ?? rate.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                setHover(
                  Math.min(
                    data.length - 1,
                    Math.max(0, (hover ?? data.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1))
                  )
                )
              }
              if (e.key === 'Escape') setHover(null)
            }}
            onBlur={() => setHover(null)}
            onPointerMove={locate}
            onPointerDown={locate}
            onPointerLeave={() => setHover(null)}
            onPointerCancel={() => setHover(null)}
          >
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="gridrow" style={{ top: (i / 6) * 100 + '%' }}>
                <span>{fmt(hi - ((hi - lo) * i) / 6, hi - lo > 20 ? 0 : 2)}</span>
              </div>
            ))}
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="gridcol" style={{ left: (i / 6) * 100 + '%' }}>
                <span>{tick(i)}</span>
              </div>
            ))}
            <svg className="line" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".48" />
                  <stop offset="1" stopColor="currentColor" stopOpacity=".018" />
                </linearGradient>
              </defs>
              <path d={path + ' L1000 300H0Z'} fill="url(#area)" />
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {show && (
              <div className="goalrule" style={{ top: y(show) + '%' }}>
                {Math.abs(y(show) - percent) > 13 && <span>{fmt(show)}</span>}
              </div>
            )}
            <span className="lastdot" style={{ top: percent + '%' }} />
            <span className="lastprice" style={{ top: percent + '%' }}>
              {fmt(rate.value)}
            </span>
            {dot && (
              <div className="cross" style={{ left: x(dot[0]) + '%' }}>
                <i style={{ top: y(dot[1]) + '%' }} />
                <span
                  style={{
                    left: x(dot[0]) > 70 ? -94 : x(dot[0]) < 25 ? -16 : -52,
                    top: y(dot[1]) > 47 ? '4%' : '62%',
                  }}
                >
                  {dateText(dot[0])}
                  <b>{fmt(dot[1])}</b>
                </span>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="ranges">
        {[7, 30, 366].map((d, i) => (
          <button
            key={d}
            aria-pressed={days === d}
            onClick={() => {
              setDays(d)
              setHover(null)
            }}
          >
            {[t('7Д', '7K'), t('1М', '1O'), t('1Г', '1Y')][i]}
          </button>
        ))}
      </div>
    </section>
  )
  function locate(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const at = (100 * (e.clientX - rect.left)) / rect.width
    setHover(
      data.reduce(
        (best, item, i) => (Math.abs(x(item[0]) - at) < Math.abs(x(data[best][0]) - at) ? i : best),
        0
      )
    )
  }
}
