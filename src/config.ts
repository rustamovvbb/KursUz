// URL общедоступного сервера. Ключи подписания push на клиент не передаются.
export const API_URL = (
  import.meta.env.VITE_API_URL || 'https://kursuz-rate.bentrhubarb4.chatgpt.site'
).replace(/\/$/, '')
