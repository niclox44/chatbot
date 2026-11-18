import { Hono } from 'hono'
import { validateConfig, validateOpportunity, validateVersion } from '../workspace-validation'
import { claudeAvailable, claudeReply } from '../providers/claude'
import type { TestMessage } from '../../shared/workspace'
import type { WorkerContext } from '../db/schema'
import { requireSession } from '../middleware/require-session'
import { requireRole } from '../middleware/require-role'

export const clientRoutes = new Hono<WorkerContext>()
clientRoutes.use('*', requireSession, requireRole('client'))
clientRoutes.get('/assistant', async (c) => {
  const clientId = c.get('identity').user.id
  return c.json(await c.env.SETTER_AGENTS.getByName(clientId).getSnapshot(clientId))
})

clientRoutes.get('/workspace', async (c) => {
  const id = c.get('identity').user.id, agent = c.env.SETTER_AGENTS.getByName(id)
  const [config, opportunities] = await Promise.all([agent.getConfig(id), agent.getOpportunities(id)])
  const integrations = await c.env.DB.prepare('SELECT channel FROM meta_integrations WHERE client_id = ? AND verified_at IS NOT NULL').bind(id).all<{ channel: string }>()
  return c.json({ ...config, opportunities, aiAvailable: claudeAvailable(c.env), aiModel: c.env.ANTHROPIC_MODEL, channels: { instagram: integrations.results.some(row => row.channel === 'instagram'), whatsapp: integrations.results.some(row => row.channel === 'whatsapp') } })
})

clientRoutes.put('/config', async (c) => {
  let config, version
  try { const body = await c.req.json(); config = validateConfig(body.config); version = validateVersion(body.version) }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Datos no válidos.' }, 400) }
  const id = c.get('identity').user.id
  const saved = await c.env.SETTER_AGENTS.getByName(id).saveConfig(id, config, version)
  if (!saved) return c.json({ error: 'La configuración cambió en otra sesión. Recarga antes de guardar.', code: 'CONFLICT' }, 409)
  return c.json(saved)
})

clientRoutes.put('/opportunities/:id', async (c) => {
  const opportunityId = c.req.param('id')
  if (!/^[0-9a-f-]{36}$/i.test(opportunityId)) return c.json({ error: 'Identificador no válido.' }, 400)
  let input, version
  try { const body = await c.req.json(); input = validateOpportunity(body); version = validateVersion(body.version) }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Datos no válidos.' }, 400) }
  const id = c.get('identity').user.id
  const result = await c.env.SETTER_AGENTS.getByName(id).saveOpportunity(id, opportunityId, input, version)
  if (result.error) return c.json({ error: result.error === 'limit' ? 'Has alcanzado el límite de 500 oportunidades.' : 'El contacto cambió en otra sesión. Recarga los datos.', code: result.error === 'limit' ? 'LIMIT' : 'CONFLICT' }, 409)
  return c.json(result.opportunity)
})

clientRoutes.delete('/opportunities/:id', async (c) => {
  let version
  try { version = validateVersion((await c.req.json()).version) }
  catch { return c.json({ error: 'Versión no válida.' }, 400) }
  const id = c.get('identity').user.id
  if (!await c.env.SETTER_AGENTS.getByName(id).deleteOpportunity(id, c.req.param('id'), version)) return c.json({ error: 'El contacto ya no existe o ha cambiado. Recarga los datos.' }, 409)
  return c.json({ deleted: true })
})

clientRoutes.post('/preview', async (c) => {
  let messages: TestMessage[]
  try {
    const body = await c.req.json()
    if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length > 16) throw new Error()
    messages = body.messages.map((m: unknown, index: number) => {
      if (!m || typeof m !== 'object' || !('role' in m) || !('content' in m) || m.role !== (index % 2 ? 'assistant' : 'user') || typeof m.content !== 'string' || !m.content.trim() || m.content.length > 2000) throw new Error()
      return { role: m.role, content: m.content.trim() }
    })
    if (messages.at(-1)?.role !== 'user') throw new Error()
  } catch { return c.json({ error: 'La conversación no es válida. Reinicia la prueba.' }, 400) }
  if (!claudeAvailable(c.env)) return c.json({ code: 'AI_UNAVAILABLE', error: 'Claude todavía no está configurado en este entorno. Tu configuración está guardada.' }, 503)
  const id = c.get('identity').user.id, agent = c.env.SETTER_AGENTS.getByName(id)
  const { config } = await agent.getConfig(id)
  if (!config.brandName || !config.description) return c.json({ error: 'Guarda el nombre y la descripción de tu marca antes de probar el asistente.' }, 400)
  if (!await agent.consumePreview(id)) return c.json({ error: 'Has alcanzado el límite de pruebas: 5 por minuto y 100 al día. Inténtalo más tarde.' }, 429)
  try {
    const response = await claudeReply(c.env, config, messages)
    return c.json({ message: response.text })
  } catch {
    return c.json({ code: 'AI_UNAVAILABLE', error: 'El motor de IA no está disponible ahora. Reintenta la prueba en unos minutos.' }, 503)
  }
})
