// Test-only entrypoint. Never referenced by production Wrangler configuration.
// Provider requests are intercepted inside workerd, including Durable Objects.
import app from '../../worker/index'
export { SetterAgent } from '../../worker/agents/SetterAgent'
const networkFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  const headers = new Headers(init?.headers)
  if (url.hostname === 'api.anthropic.com') {
    const body = JSON.parse(String(init?.body))
    if (headers.get('x-api-key') !== 'test-anthropic-key' || headers.get('anthropic-version') !== '2023-06-01' || body.model !== 'claude-sonnet-4-6' || !body.system.includes('Marca Test')) return Response.json({ error: 'Invalid provider request' }, { status: 400 })
    const last = body.messages.at(-1).content
    if (last === 'provider-error') return Response.json({ error: 'Unavailable' }, { status: 529 })
    if (body.tools) {
      return Response.json({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'prepare_reply', input: { text: `Respuesta: ${last}`, handoff: last.includes('persona') } }] })
    }
    return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Respuesta de Claude para la prueba.' }] })
  }
  if (url.hostname === 'graph.facebook.com' || url.hostname === 'graph.instagram.com') {
    if (headers.get('Authorization') !== 'Bearer test-meta-token-valid-123456789') return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)), text = body.text?.body ?? body.message?.text
      if (!text || (url.hostname === 'graph.facebook.com' && (body.messaging_product !== 'whatsapp' || !body.to)) || (url.hostname === 'graph.instagram.com' && !body.recipient?.id)) return Response.json({}, { status: 400 })
      if (text === 'reject-send') return Response.json({ error: 'Rejected' }, { status: 400 })
      if (text === 'uncertain-send') throw new Error('Simulated lost provider response')
      return Response.json(url.hostname === 'graph.facebook.com' ? { messages: [{ id: 'wamid.outgoing.test' }] } : { message_id: 'ig.outgoing.test' })
    }
    return Response.json(url.hostname === 'graph.instagram.com' ? { user_id: '178414000000001', username: 'marca_test' } : { id: url.pathname.split('/').at(-1), display_phone_number: '+34 600 000 001', verified_name: 'Marca Test' })
  }
  return networkFetch(input, init)
}) as typeof fetch
export default app
