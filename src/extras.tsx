import { useState } from 'react'
import {
  ArrowLeftRight,
  ChevronDown,
  Calculator,
  ArrowDownUp,
  ChartNoAxesCombined,
} from 'lucide-react'
import { amount, codes, fmt, series, type Rate, type Point } from '../lib/rates'
import { Flag, useT, dateText } from './market'
export function Converter({ rates }: { rates: Rate[] }) {
  const t = useT(),
    [a, from] = useState('USD'),
    [b, to] = useState('UZS'),
    [input, setInput] = useState('100')
  const value = (code: string) => rates.find((r) => r.code === code)?.value ?? 1
  const ratio = value(a) / value(b),
    total = amount(input) * ratio
  function choose(v: string, first: boolean) {
    if (first) {
      if (v === b) to(a)
      from(v)
    } else {
      if (v === a) from(b)
      to(v)
    }
  }
  function picker(code: string, first: boolean) {
    return (
      <div className="picker">
        <Flag code={code as 'USD'} />
        {code}
        <ChevronDown size={17} />
        <select
          aria-label={first ? t('Из валюты', 'Qaysi valyutadan') : t('В валюту', 'Qaysi valyutaga')}
          value={code}
          onChange={(e) => choose(e.target.value, first)}
        >
          {[...codes, 'UZS'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
    )
  }
  return (
    <section className="panel converter" id="convert">
      <h2>
        <Calculator />
        {t('Конвертер валют', 'Valyuta konvertori')}
      </h2>
      <div className="exchange">
        <div className="input">
          {picker(a, true)}
          <input
            aria-label={t('Сумма', 'Miqdor')}
            value={input}
            inputMode="decimal"
            maxLength={18}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
        <button
          className="icon swap"
          aria-label={t('Поменять валюты', 'Almashtirish')}
          onClick={() => {
            from(b)
            to(a)
          }}
        >
          <ArrowLeftRight />
          <ArrowDownUp />
        </button>
        <div className="input">
          {picker(b, false)}
          <output>
            {Number.isFinite(total) ? fmt(total, total > 0 && total < 0.01 ? 6 : 2) : '—'}
          </output>
        </div>
      </div>
      <p>
        {input && !Number.isFinite(total)
          ? t('Введите сумму с точностью до сотых', 'Ikki kasr xonasigacha kiriting')
          : '1 ' + a + ' = ' + fmt(ratio, ratio < 0.1 ? 6 : ratio < 1 ? 4 : 2) + ' ' + b}
      </p>
    </section>
  )
}
export function Stats({ rate, history, days }: { rate: Rate; history: Point[]; days: number }) {
  const t = useT(),
    data = series(history, rate, days),
    vs = data.map((x) => x[1]),
    change = rate.value - vs[0]
  return (
    <section className="panel summary">
      <h2>
        <ChartNoAxesCombined />
        {t('За период', 'Davr davomida')}
      </h2>
      <p>
        {dateText(data[0][0])} — {dateText(rate.date)}
      </p>
      {[
        [t('Минимум', 'Eng past'), Math.min(...vs)],
        [t('Максимум', 'Eng yuqori'), Math.max(...vs)],
        [t('Среднее', 'O‘rtacha'), vs.reduce((s, n) => s + n, 0) / vs.length],
        [t('Изменение', 'O‘zgarish'), change],
      ].map(([label, n], i) => (
        <div className="stat" key={label}>
          <span>{label}</span>
          <b className={i === 3 ? (change < 0 ? 'negative' : 'positive') : ''}>
            {i === 3 && change > 0 ? '+' : ''}
            {fmt(Number(n))}
          </b>
        </div>
      ))}
    </section>
  )
}
export function HistoryList({
  rate,
  history,
  days,
}: {
  rate: Rate
  history: Point[]
  days: number
}) {
  const t = useT(),
    data = series(history, rate, days).reverse()
  const [count, more] = useState(10)
  return (
    <div className="panel history">
      <h2>
        {t('История курса', 'Kurs tarixi')} · {rate.code}
      </h2>
      <table>
        <thead>
          <tr>
            <th>{t('Дата', 'Sana')}</th>
            <th>{t('Курс, сум', 'Kurs, so‘m')}</th>
            <th>{t('Изменение', 'O‘zgarish')}</th>
          </tr>
        </thead>
        <tbody>
          {data.slice(0, count).map(([date, n], i) => {
            const j = history.findIndex((row) => row[0] === date)
            const diff = i === 0 ? rate.diff : j > 0 ? n - history[j - 1][1] : null
            return (
              <tr key={date}>
                <td>{dateText(date)}</td>
                <td>{fmt(n)}</td>
                <td className={diff ? (diff < 0 ? 'negative' : 'positive') : ''}>
                  {diff === null ? '—' : (diff > 0 ? '+' : '') + fmt(diff)}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {count < data.length && (
        <button className="secondary" onClick={() => more(count + 30)}>
          {t('Показать ещё', 'Yana ko‘rsatish')}
        </button>
      )}
    </div>
  )
}
