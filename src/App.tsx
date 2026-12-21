import { useState, useEffect, useRef } from 'react'
import { HashRouter, NavLink, Routes, Route, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  ChartNoAxesCombined,
  House,
  Sun,
  Moon,
  ChevronDown,
  Check,
  Trash2,
  Pencil,
  Plus,
  X,
  BellOff,
  Info,
  TriangleAlert,
} from 'lucide-react'
import {
  strings,
  Chart,
  Pair,
  Spark,
  Change,
  useSaved,
  useMarket,
  read,
  save,
  get,
  dateText,
} from './market'
import { Stats, HistoryList, Converter } from './extras'
import { series, fmt, reached, amount, type Goal, type Code } from '../lib/rates'
import { localTest, enable, disable, upload, possible, device, iosBrowser } from './notify'

export default function Page() {
  const [mounted, set] = useState(false)
  useEffect(() => set(true), [])
  return mounted ? (
    <HashRouter>
      <App />
    </HashRouter>
  ) : (
    <div className="loading">
      <img src="./favicon.svg" alt="KursUz" />
    </div>
  )
}
function App() {
  const [lang, language] = useSaved('lang', 'ru'),
    [light, theme] = useSaved('light', false)
  const t = (ru: string, uz: string) => (lang === 'ru' ? ru : uz)
  const [code, pick] = useSaved<Code>('code', 'USD')
  const [days, period] = useState(30)
  const [goals, setGoals] = useSaved<Goal[]>('goals', [])
  const [push, setPush] = useSaved('push', false)
  const [working, work] = useState(false)
  const [editing, edit] = useState(''),
    [target, type] = useState(''),
    [direction, dir] = useState<Goal['direction']>('lte')
  const [problem, issue] = useState(''),
    [toast, message] = useState(''),
    [help, show] = useState(''),
    [remove, confirm] = useState('')
  const [background, setBackground] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const { market, history, busy, refresh } = useMarket()
  const { pathname } = useLocation(),
    nav = useNavigate()
  const rate = market.data.find((r) => r.code === code)!
  const unit = t('сум', 'so‘m')
  const current = goals.find((g) => g.code === code && g.enabled)
  const hint = fmt(
    Math.max(0.01, Math.round(rate.value * (direction === 'lte' ? 0.99 : 1.01) * 100) / 100)
  )
  const condition = (d: string) =>
    d === 'lte' ? t('Ниже или равно', 'Past yoki teng') : t('Выше или равно', 'Yuqori yoki teng')
  const reset = () => {
    edit('')
    type('')
    dir('lte')
    issue('')
  }
  function choose(c: Code) {
    pick(c)
    reset()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const items = [
    ['/', t('Главная', 'Asosiy'), House],
    ['/analytics', t('Аналитика', 'Tahlil'), ChartNoAxesCombined],
    ['/alerts', t('Уведомления', 'Bildirishnomalar'), Bell],
  ] as const
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
  }, [lang, light])
  useEffect(() => {
    window.scrollTo(0, 0)
    if (pathname !== '/') reset()
  }, [pathname])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => message(''), 4500)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    if (help || remove) dialog.current?.showModal()
    else dialog.current?.close()
  }, [help, remove])
  useEffect(() => {
    get<{ active: boolean }>('/api/background')
      .then((r) => setBackground(r.active === true))
      .catch(() => {})
    if (push) {
      if (!possible() || Notification.permission !== 'granted') {
        setPush(false)
        return
      }
      Promise.all([
        get<{ registered: boolean }>('/api/watch', { headers: device() }),
        navigator.serviceWorker.getRegistration().then((reg) => reg?.pushManager.getSubscription()),
      ])
        .then(([r, sub]) => {
          if (!r.registered || !sub) setPush(false)
        })
        .catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (market.stale || busy) return
    const active = goals.filter(
      (g) => g.enabled && reached(g, market.data.find((r) => r.code === g.code)!.value)
    )
    const old = read<string[]>('met', [])
    const fresh = active.filter((g) => !old.includes(g.id))
    save(
      'met',
      active.map((g) => g.id)
    )
    if (fresh.length)
      message(
        t('Цель достигнута · ', 'Maqsadga yetildi · ') +
          fresh.map((g) => g.code + ' ' + fmt(g.value)).join(', ')
      )
  }, [goals, market, busy])
  async function persist(list: Goal[]) {
    if (working) return false
    work(true)
    try {
      if (push) await upload(list, lang)
      if (!save('goals', list)) throw Error('storage')
      setGoals(list)
      return true
    } catch (e) {
      if (e instanceof Error && e.message === 'subscription') {
        setPush(false)
        show('410')
      } else show('sync')
      return false
    } finally {
      work(false)
    }
  }
  async function testDevice() {
    work(true)
    try {
      await localTest(lang)
      message(
        t(
          'Локальный тест запущен. Для фона включите push.',
          'Mahalliy sinov boshlandi. Fon uchun pushni yoqing.'
        )
      )
    } catch (e) {
      show(e instanceof Error ? e.message : 'error')
    } finally {
      work(false)
    }
  }
  async function activate(list: Goal[]) {
    work(true)
    try {
      await enable(list, lang)
      setPush(true)
      show('')
      message(t('Проверочное уведомление отправлено', 'Sinov xabari yuborildi'))
    } catch (e) {
      show(e instanceof Error ? e.message : 'error')
    } finally {
      work(false)
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const price = amount(target)
    if (!(price > 0)) {
      issue(
        t(
          'Введите курс больше нуля, до двух цифр после запятой',
          'Musbat kurs kiriting, verguldan keyin ko‘pi bilan ikki raqam'
        )
      )
      return
    }
    if (!editing && goals.length >= 20) {
      issue(t('Можно сохранить до 20 целей', '20 tagacha maqsad saqlash mumkin'))
      return
    }
    if (
      goals.some(
        (g) => g.id !== editing && g.value === price && g.code === code && g.direction === direction
      )
    ) {
      issue(t('Такая цель уже есть в уведомлениях', 'Bu maqsad allaqachon mavjud'))
      return
    }
    const goal: Goal = {
      id: editing || crypto.randomUUID(),
      code,
      direction,
      value: price,
      enabled: true,
    }
    const list = editing ? goals.map((g) => (g.id === editing ? goal : g)) : [goal, ...goals]
    if (!(await persist(list))) return
    const wasEdit = !!editing
    reset()
    message(t('Цель сохранена · ', 'Maqsad saqlandi · ') + code + ' ' + fmt(price))
    if (wasEdit) nav('/alerts')
    if (!push && !wasEdit) await activate(list)
  }
  const chart = (
    <Chart
      {...{
        rate,
        points: history[code],
        days,
        setDays: period,
        onPick: choose,
        market,
        busy,
        refresh,
      }}
      target={pathname === '/' && amount(target) > 0 ? amount(target) : current?.value}
    />
  )
  const home = (
    <>
      <div className="dashboard">
        {chart}
        <form className="panel follow" onSubmit={submit}>
          <h2>
            <Bell />
            {editing
              ? t('Изменить цель', 'Maqsadni o‘zgartirish')
              : t('Следить за курсом', 'Kursni kuzatish')}
          </h2>
          <label>
            {t('Условие', 'Shart')}
            <div className="input selectbox">
              <select value={direction} onChange={(e) => dir(e.target.value as Goal['direction'])}>
                <option value="lte">{condition('lte')}</option>
                <option value="gte">{condition('gte')}</option>
              </select>
              <ChevronDown size={21} />
            </div>
          </label>
          <label>
            {t('Целевой курс', 'Maqsadli kurs')}
            <div className="input target">
              <input
                required
                inputMode="decimal"
                placeholder={hint}
                maxLength={18}
                value={target}
                onChange={(e) => {
                  type(e.target.value)
                  issue('')
                }}
              />
              <span>{unit}</span>
            </div>
          </label>
          {problem && (
            <p className="negative" role="alert">
              {problem}
            </p>
          )}
          <p className="explain">
            {t('Сообщим, когда курс достигнет цели.', 'Kurs maqsadga yetganda xabar beramiz.')}{' '}
            {background
              ? t('Включите push для работы при закрытом сайте.', 'Fon uchun pushni yoqing.')
              : t('Пока сайт должен быть открыт.', 'Hozircha tekshiruv sayt ochiqligida ishlaydi.')}
          </p>
          <button className="primary" disabled={working}>
            {working
              ? t('Сохраняем…', 'Saqlanmoqda…')
              : editing
                ? t('Сохранить изменения', 'Saqlash')
                : push
                  ? t('Добавить цель', 'Maqsad qo‘shish')
                  : t('Включить уведомления', 'Bildirishnomalarni yoqish')}
          </button>
          {editing ? (
            <button
              className="text"
              type="button"
              onClick={() => {
                reset()
                nav('/alerts')
              }}
            >
              {t('Отмена', 'Bekor qilish')}
            </button>
          ) : goals.length > 0 ? (
            <button className="text" type="button" onClick={() => nav('/alerts')}>
              {t('Мои цели', 'Maqsadlarim')} · {goals.length}
            </button>
          ) : null}
        </form>
      </div>
      <section className="others">
        <h2>{t('Другие валюты', 'Boshqa valyutalar')}</h2>
        <div className="currencies">
          {market.data
            .filter((r) => r.code !== code)
            .map((r) => (
              <button key={r.code} className="panel currency" onClick={() => choose(r.code)}>
                <Pair code={r.code} />
                <div className="smallprice">
                  <b>
                    {fmt(r.value)} {unit}
                  </b>
                  <Change rate={r} />
                </div>
                <Spark data={series(history[r.code], r, 30)} id={r.code} />
              </button>
            ))}
          <button className="panel currency browse" onClick={() => nav('/analytics')}>
            <ChartNoAxesCombined />
            {t('Аналитика курса', 'Kurs tahlili')} · {code}
          </button>
        </div>
      </section>
      <Converter rates={market.data} />
    </>
  )
  const alerts = (
    <section className="alerts">
      <div className="heading">
        <h1>{t('Уведомления', 'Bildirishnomalar')}</h1>
        <button
          className="primary"
          onClick={() => {
            reset()
            nav('/')
          }}
        >
          <Plus />
          {t('Добавить цель', 'Maqsad qo‘shish')}
        </button>
      </div>
      <div className="panel setup">
        <div>
          <h2>
            {push ? <Bell /> : <BellOff />}
            {t('На этом устройстве', 'Ushbu qurilmada')}
          </h2>
          <p>
            {push
              ? t('Push-уведомления включены.', 'Push-xabarlar yoqilgan.')
              : t(
                  'Цели сохранены в браузере. Тест на устройстве проверяет разрешение. Для уведомлений при закрытом сайте включите push.',
                  'Maqsadlar brauzerda. Qurilma sinovi ruxsatni tekshiradi. Fon uchun pushni yoqing.'
                )}
          </p>
          <p>
            {background
              ? t(
                  'Фоновая проверка по Ташкенту в 00:15, 09:15, 16:15 и 18:15.',
                  'Toshkent vaqti bilan 00:15, 09:15, 16:15 va 18:15 da tekshiriladi.'
                )
              : t(
                  'Фоновая проверка не подключена. Пока KursUz проверяет курс при открытом сайте.',
                  'Fon tekshiruvi ulanmagan. Hozircha KursUz sayt ochiqligida kursni tekshiradi.'
                )}
          </p>
          {iosBrowser() && (
            <p>
              {t(
                'На iPhone добавьте сайт на экран «Домой» через меню «Поделиться» в Safari и откройте с иконки.',
                'Safari orqali «Ulashish» menyusidan bosh ekranga qo‘shing va belgidan oching.'
              )}
            </p>
          )}
        </div>
        <div className="actions">
          <button type="button" className="secondary" disabled={working} onClick={testDevice}>
            {t('Тест на устройстве', 'Qurilma sinovi')}
          </button>
          <button disabled={working} className="secondary" onClick={() => activate(goals)}>
            {push ? t('Проверить push', 'Pushni tekshirish') : t('Включить push', 'Pushni yoqish')}
          </button>
          {push && (
            <button
              className="text"
              disabled={working}
              onClick={async () => {
                try {
                  work(true)
                  await disable()
                  setPush(false)
                } catch {
                  show('sync')
                } finally {
                  work(false)
                }
              }}
            >
              {t('Отключить', 'O‘chirish')}
            </button>
          )}
        </div>
      </div>
      <h2>
        {t('Мои цели', 'Maqsadlarim')} · {goals.length}
      </h2>
      {!goals.length && (
        <div className="panel empty">
          <Bell />
          <h3>{t('Вы пока не выбрали курс', 'Hali kurs tanlamadingiz')}</h3>
          <p>
            {t(
              'Укажите валюту, условие и цену на главной странице.',
              'Asosiy sahifada valyuta, shart va narxni tanlang.'
            )}
          </p>
        </div>
      )}
      {goals.map((g) => {
        const r = market.data.find((x) => x.code === g.code)!,
          met = reached(g, r.value)
        return (
          <article className="panel goal" key={g.id}>
            <Pair code={g.code} />
            <div>
              <b>
                {g.direction === 'gte' ? '≥' : '≤'} {fmt(g.value)} {unit}
              </b>
              <p>
                {t('Курс ЦБ', 'MB kursi')} · {fmt(r.value)}
              </p>
            </div>
            <span className={g.enabled && met ? 'positive' : ''}>
              {!g.enabled
                ? t('На паузе', 'Pauza')
                : market.stale
                  ? t('Архив', 'Arxiv')
                  : met
                    ? t('Цель достигнута', 'Erishildi')
                    : t('Отслеживается', 'Kuzatilmoqda')}
            </span>
            <div className="controls">
              <button
                className="toggle"
                role="switch"
                aria-checked={g.enabled}
                aria-label={t('Следить за курсом', 'Kuzatish')}
                disabled={working}
                onClick={() =>
                  persist(
                    goals.map((item) =>
                      item.id === g.id ? { ...item, enabled: !item.enabled } : item
                    )
                  )
                }
              >
                <i />
              </button>
              <button
                aria-label={t('Изменить', 'Tahrirlash')}
                className="icon"
                onClick={() => {
                  pick(g.code)
                  dir(g.direction)
                  type(String(g.value).replace('.', ','))
                  edit(g.id)
                  nav('/')
                }}
              >
                <Pencil />
              </button>
              <button
                aria-label={t('Удалить', 'O‘chirish')}
                className="icon trash"
                onClick={() => confirm(g.id)}
              >
                <Trash2 />
              </button>
            </div>
          </article>
        )
      })}
    </section>
  )
  function close() {
    show('')
    confirm('')
  }
  const errorText =
    help === '410'
      ? t('Подписка устарела. Включите push ещё раз.', 'Obuna eskirgan. Pushni qayta yoqing.')
      : ['400', '502', '503', 'setup', 'worker', 'send', 'encode', 'provider'].includes(help)
        ? t(
            'Сервер не подтвердил отправку. Цели хранятся в браузере. В разделе «Уведомления» нажмите «Тест на устройстве», затем «Включить push». Код ',
            'Server yuborishni tasdiqlamadi. «Qurilma sinovi» va «Pushni yoqish»ni bosing. Kod '
          ) + help
        : help === 'ios'
          ? t(
              'В Safari нажмите «Поделиться» → «На экран Домой». Откройте KursUz с иконки, добавьте цель и разрешите уведомления. Нужна iOS 16.4 или новее.',
              'Safari brauzerida «Ulashish» → «Bosh ekranga qo‘shish»ni tanlang. KursUzni belgidan oching, maqsad qo‘shing va bildirishnomalarga ruxsat bering. iOS 16.4 yoki keyingi versiya kerak.'
            )
          : help === 'permission'
            ? t(
                'Разрешите уведомления для KursUz в настройках устройства или браузера. Повторить попытку можно в разделе «Уведомления».',
                'KursUz uchun bildirishnomalarni brauzer yoki qurilma sozlamalarida yoqing.'
              )
            : help === 'unsupported'
              ? t(
                  'Этот браузер не поддерживает push. Цели можно проверять на странице «Уведомления».',
                  'Bu brauzer pushni qo‘llamaydi. Maqsadlarni «Bildirishnomalar» bo‘limidan tekshiring.'
                )
              : help === 'sync'
                ? t(
                    'Не удалось сохранить изменение. Проверьте подключение и повторите попытку.',
                    'O‘zgarish saqlanmadi. Internetni tekshirib qayta urining.'
                  )
                : t(
                    'Не удалось подключить push. Проверьте разрешения и интернет. Повторите попытку в разделе «Уведомления».',
                    'Push ulanmagan. Ruxsat va internetni tekshiring, «Bildirishnomalar» bo‘limida qayta urining.'
                  )
  return (
    <strings.Provider value={t}>
      <header>
        <div className="wrap bar">
          <NavLink className="logo" to="/">
            <img alt="" src="./favicon.svg" />
            KursUz
          </NavLink>
          <nav>
            {items.map(([url, name, Icon]) => (
              <NavLink end key={url} to={url}>
                <Icon />
                {name}
              </NavLink>
            ))}
          </nav>
          <div className="tools">
            <button
              className="language"
              aria-label={t('Выбрать узбекский язык', 'Rus tilini tanlash')}
              onClick={async () => {
                const next = t('uz', 'ru')
                language(next)
                if (push) await upload(goals, next).catch(() => show('sync'))
              }}
            >
              {t('UZ', 'RU')}
            </button>
            <button
              className="icon sun"
              aria-label={t('Сменить тему', 'Mavzuni almashtirish')}
              onClick={() => theme(!light)}
            >
              {light ? <Moon /> : <Sun />}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {market.stale && !busy && (
          <div className="warning">
            <TriangleAlert size={20} />
            {t('ЦБ не ответил. Сохранённые курсы за ', 'MB javob bermadi. Saqlangan kurslar · ') +
              dateText(rate.date)}
            <button className="text" onClick={refresh}>
              {t('Обновить', 'Yangilash')}
            </button>
          </div>
        )}
        <Routes>
          <Route path="/" element={home} />
          <Route
            path="/analytics"
            element={
              <>
                <div className="dashboard">
                  {chart}
                  <Stats {...{ rate, history: history[code], days }} />
                </div>
                <HistoryList key={code + days} rate={rate} history={history[code]} days={days} />
              </>
            }
          />
          <Route path="/alerts" element={alerts} />
          <Route path="*" element={home} />
        </Routes>
        <footer>
          <a href="https://cbu.uz/ru/arkhiv-kursov-valyut/" target="_blank" rel="noreferrer">
            {t('Источник · Центральный банк Узбекистана', 'Manba · O‘zbekiston Markaziy banki')}
          </a>
          <span>
            {t('Официальный курс на ', 'Rasmiy kurs · ')}
            {dateText(rate.date)}
            {market.checked > 0
              ? ' · ' +
                t('Проверено в ', 'Tekshirildi ') +
                new Date(market.checked).toLocaleTimeString('ru', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Asia/Tashkent',
                }) +
                ' (UTC+5)'
              : ''}
          </span>
        </footer>
      </main>
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
      <dialog ref={dialog} onCancel={close}>
        <button className="icon close" aria-label={t('Закрыть', 'Yopish')} onClick={close}>
          <X />
        </button>
        <h2>
          {remove ? <Trash2 /> : <Info />}
          {remove
            ? t('Удалить цель?', 'Maqsad o‘chirilsinmi?')
            : help === 'sync'
              ? t('Проверьте связь', 'Aloqani tekshiring')
              : t('Уведомления', 'Bildirishnomalar')}
        </h2>
        <p>
          {remove
            ? t('Это действие нельзя отменить.', 'Ushbu amalni bekor qilib bo‘lmaydi.')
            : errorText}
        </p>
        {remove ? (
          <div className="controls">
            <button className="secondary" onClick={close}>
              {t('Отмена', 'Bekor qilish')}
            </button>
            <button
              className="secondary negative"
              disabled={working}
              onClick={async () => {
                confirm('')
                if (await persist(goals.filter((g) => g.id !== remove)))
                  message(t('Цель удалена', 'Maqsad o‘chirildi'))
              }}
            >
              {t('Удалить', 'O‘chirish')}
            </button>
          </div>
        ) : (
          <button className="primary" onClick={close}>
            {t('Понятно', 'Tushunarli')}
          </button>
        )}
      </dialog>
    </strings.Provider>
  )
}
