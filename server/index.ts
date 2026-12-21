import { api, type Bindings } from './api'

export default {
  fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    if (new URL(request.url).pathname === '/api/check') return new Response(null, { status: 404 })
    return api(request, env, ctx)
  },
  async scheduled(_event: ScheduledController, env: Bindings, ctx: ExecutionContext) {
    const response = await api(
      new Request('https://internal.invalid/api/check?scheduled=1', { method: 'POST' }),
      env,
      ctx
    )
    if (!response.ok) throw Error('CBU check failed')
  },
}
