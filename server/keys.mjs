import { createECDH } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const key = createECDH('prime256v1')
key.generateKeys()
const privateKey = key.getPrivateKey().toString('hex').padStart(64, '0')
writeFileSync(
  '.dev.vars',
  'VAPID_PUBLIC=' +
    key.getPublicKey('base64url') +
    '\nVAPID_PRIVATE=' +
    Buffer.from(privateKey, 'hex').toString('base64url') +
    '\n',
  { flag: 'wx', mode: 0o600 }
)
console.log('Локальные ключи сохранены в .dev.vars. Не публикуйте файл и не отправляйте его в чат.')
