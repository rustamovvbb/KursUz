import { get, read, save } from './market'
import type { Goal } from '../lib/rates'

export function device() {
  let id = read('device', '')
  if (!id) {
    id = crypto.randomUUID()
    if (!save('device', id)) throw Error('storage')
  }
  return { 'x-kurs-device': id }
}
export function iosBrowser() {
  return (
    (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
    !matchMedia('(display-mode: standalone)').matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone
  )
}
export function possible() {
  return (
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    window.isSecureContext
  )
}
async function registration() {
  if (iosBrowser()) throw Error('ios')
  if (!('Notification' in window && 'serviceWorker' in navigator && window.isSecureContext))
    throw Error('unsupported')
  if (
    Notification.permission !== 'granted' &&
    (await Notification.requestPermission()) !== 'granted'
  )
    throw Error('permission')
  await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(Error('worker')), 10000)),
  ])
}
export async function localTest(lang: string) {
  const reg = await registration()
  await reg.showNotification('KursUz', {
    body:
      lang === 'ru'
        ? 'Устройство показывает уведомления. Это локальный тест.'
        : 'Qurilmada bildirishnomalar ishlayapti. Bu mahalliy sinov.',
    icon: './icon-192.png',
    tag: 'local-test',
  })
}
export async function enable(goals: Goal[], lang: string) {
  const reg = await registration()
  if (!possible()) throw Error('unsupported')
  const { key } = await get<{ key: string }>('/api/push-key')
  if (!key) throw Error('setup')
  const raw = Uint8Array.from(
    atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4)),
    (c) => c.charCodeAt(0)
  )
  let subscription = await reg.pushManager.getSubscription()
  if (subscription?.options.applicationServerKey) {
    const old = new Uint8Array(subscription.options.applicationServerKey)
    if (old.length !== raw.length || old.some((b, i) => b !== raw[i])) {
      await subscription.unsubscribe()
      subscription = null
    }
  }
  for (let tries = 0; tries < 2; tries++) {
    subscription =
      subscription ||
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }))
    try {
      await upload(goals, lang, subscription, true)
      return
    } catch (e) {
      if (!(e instanceof Error) || e.message !== '410' || tries) throw e
      await subscription.unsubscribe()
      subscription = null
    }
  }
}
export async function upload(goals: Goal[], lang: string, sub?: PushSubscription, test = false) {
  const subscription =
    sub || (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())
  if (!subscription) throw Error('subscription')
  await get('/api/watch' + (test ? '?test=1' : ''), {
    method: 'PUT',
    headers: { ...device(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ goals, lang, subscription }),
  })
}
export async function disable() {
  await get('/api/watch', { method: 'DELETE', headers: device() })
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  if (sub) await sub.unsubscribe()
}
