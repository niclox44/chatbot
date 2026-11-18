import { Hono } from 'hono'
import type { Integration, MetaChannel } from '../../shared/integrations'
import { findProfile, type WorkerContext } from '../db/schema'
import { requireSession } from '../middleware/require-session'
import { requireRole } from '../middleware/require-role'
import { claudeAvailable } from '../providers/claude'
import { credentialsAvailable, decryptCredentials, encryptCredentials, secretMatches, validSignature } from '../providers/credentials'
import { parseMetaMessages, verifyMetaAccount, type IntegrationRow, type MetaCredentials } from '../providers/meta'
import { object } from '../providers/http'

function channel(value: string): value is MetaChannel { return value === 'instagram' || value === 'whatsapp' }
function publicIntegration(env: Env, row: IntegrationRow): Integration {
  return { id: row.id, channel: row.channel, externalId: row.external_id, label: row.label, version: row.version,
    webhookUrl: `${new URL(env.BETTER_AUTH_URL).origin}/api/webhooks/meta/${row.id}`, verifiedAt: row.verified_at, receivedAt: row.received_at }
}

export const integrationRoutes = new Hono<WorkerContext>()
integrationRoutes.use('*', requireSession, requireRole('client'))
integrationRoutes.get('/', async c => {
  const rows = await c.env.DB.prepare('SELECT * FROM meta_integrations WHERE client_id = ?').bind(c.get('identity').user.id).all<IntegrationRow>()
  return c.json({ integrations: rows.results.map(row => publicIntegration(c.env, row)), available: credentialsAvailable(c.env), aiAvailable: claudeAvailable(c.env), aiModel: c.env.ANTHROPIC_MODEL })
})
integrationRoutes.put('/:channel', async c => {
  const selected = c.req.param('channel'), clientId = c.get('identity').user.id
  if (!channel(selected)) return c.json({ error: 'Canal no válido.' }, 400)
  if (!credentialsAvailable(c.env)) return c.json({ error: 'El administrador debe configurar la clave de cifrado de integraciones en el servidor.' }, 503)
  let input: Record<string, unknown>
  try { input = object(await c.req.json()) } catch { return c.json({ error: 'Datos no válidos.' }, 400) }
  const { externalId, accessToken, appSecret, verifyToken, version } = input
  if (typeof externalId !== 'string' || !/^\d{1,40}$/.test(externalId) || typeof accessToken !== 'string' || accessToken.length < 20 || accessToken.length > 4096 || /\s/.test(accessToken)
    || typeof appSecret !== 'string' || !/^[a-f0-9]{32}$/i.test(appSecret) || typeof verifyToken !== 'string' || !/^[a-zA-Z0-9_-]{24,128}$/.test(verifyToken) || !Number.isInteger(version) || Number(version) < 0) {
    return c.json({ error: 'Revisa el ID, el token de acceso, el App Secret (32 caracteres hexadecimales) y el token de verificación (24–128 letras, números, guiones o guiones bajos).' }, 400)
  }
  const existing = await c.env.DB.prepare('SELECT * FROM meta_integrations WHERE client_id = ? AND channel = ?').bind(clientId, selected).first<IntegrationRow>()
  if ((existing?.version ?? 0) !== version) return c.json({ error: 'La conexión cambió. Actualiza la página antes de guardar.' }, 409)
  if (existing && existing.external_id !== externalId) return c.json({ error: 'Desconecta la cuenta actual antes de añadir otra.' }, 409)
  let label: string
  try { label = await verifyMetaAccount(c.env, selected, externalId, accessToken) }
  catch (error) { return c.json({ error: error instanceof Error ? error.message : 'No se pudo verificar la cuenta en Meta.' }, 400) }
  const id = existing?.id ?? crypto.randomUUID()
  const encrypted = await encryptCredentials(c.env, { accessToken, appSecret, verifyToken }, `${clientId}:${selected}:${id}`)
  try {
    const saved = await c.env.DB.prepare(`INSERT INTO meta_integrations (id, client_id, channel, external_id, label, credentials, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(client_id, channel) DO UPDATE SET label = excluded.label, credentials = excluded.credentials,
      version = meta_integrations.version + 1, verified_at = NULL, received_at = NULL WHERE meta_integrations.version = ? AND meta_integrations.id = excluded.id RETURNING *`)
      .bind(id, clientId, selected, externalId, label, encrypted, new Date().toISOString(), version).first<IntegrationRow>()
    if (!saved) return c.json({ error: 'La conexión cambió. Actualiza la página.' }, 409)
    return c.json(publicIntegration(c.env, saved))
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/.test(error.message)) return c.json({ error: 'Esta cuenta de Meta ya está vinculada a otro espacio.' }, 409)
    throw error
  }
})
integrationRoutes.delete('/:channel', async c => {
  const selected = c.req.param('channel')
  if (!channel(selected)) return c.json({ error: 'Canal no válido.' }, 400)
  let input: Record<string, unknown>
  try { input = object(await c.req.json()) } catch { return c.json({ error: 'Datos no válidos.' }, 400) }
  if (!Number.isInteger(input.version)) return c.json({ error: 'Versión no válida.' }, 400)
  const result = await c.env.DB.prepare('DELETE FROM meta_integrations WHERE client_id = ? AND channel = ? AND version = ?')
    .bind(c.get('identity').user.id, selected, input.version).run()
  if (!result.meta.changes) return c.json({ error: 'La conexión cambió. Actualiza la página.' }, 409)
  return c.json({ deleted: true })
})

// This router is mounted BEFORE browser CSRF middleware. Every POST instead
// authenticates the exact raw body using Meta's HMAC signature.
export const metaWebhookRoutes = new Hono<WorkerContext>()
metaWebhookRoutes.on(['GET', 'POST'], '/:id', async c => {
  const row = await c.env.DB.prepare('SELECT * FROM meta_integrations WHERE id = ?').bind(c.req.param('id')).first<IntegrationRow>()
  if (!row) return c.json({ error: 'Conexión no encontrada.' }, 404)
  if (!credentialsAvailable(c.env)) return c.json({ error: 'Servicio no disponible.' }, 503)
  const credentials = await decryptCredentials<MetaCredentials>(c.env, row.credentials, `${row.client_id}:${row.channel}:${row.id}`)
  if (c.req.method === 'GET') {
    const challenge = c.req.query('hub.challenge')
    if (c.req.query('hub.mode') !== 'subscribe' || !challenge || challenge.length > 256 || !await secretMatches(c.req.query('hub.verify_token') ?? '', credentials.verifyToken)) return c.json({ error: 'Verificación rechazada.' }, 403)
    await c.env.DB.prepare('UPDATE meta_integrations SET verified_at = ? WHERE id = ? AND version = ?').bind(new Date().toISOString(), row.id, row.version).run()
    return c.text(challenge)
  }
  const raw = await c.req.text()
  if (!await validSignature(raw, c.req.header('X-Hub-Signature-256') ?? '', credentials.appSecret)) return c.json({ error: 'Firma no válida.' }, 403)
  let payload: unknown
  try { payload = JSON.parse(raw) } catch { return c.json({ error: 'JSON no válido.' }, 400) }
  const profile = await findProfile(c.env.DB, row.client_id)
  if (!profile || profile.status !== 'active' || profile.platform_role !== 'client') return c.json({ received: true })
  const messages = parseMetaMessages(payload, row.channel, row.external_id)
  if (messages.length) {
    // Await durable persistence before acknowledging; provider failures are
    // handled by the DO alarm, never by a best-effort background fetch.
    await c.env.SETTER_AGENTS.getByName(row.client_id).receiveMessages(row.client_id, row.id, row.channel, messages)
    await c.env.DB.prepare('UPDATE meta_integrations SET received_at = ? WHERE id = ? AND version = ?').bind(new Date().toISOString(), row.id, row.version).run()
  }
  return c.json({ received: true })
})

export const inboxRoutes = new Hono<WorkerContext>()
inboxRoutes.use('*', requireSession, requireRole('client'))
inboxRoutes.get('/', async c => {
  const id = c.get('identity').user.id
  return c.json(await c.env.SETTER_AGENTS.getByName(id).getConversations(id))
})
inboxRoutes.get('/:id', async c => {
  const id = c.get('identity').user.id
  return c.json(await c.env.SETTER_AGENTS.getByName(id).getMessages(id, c.req.param('id')))
})
inboxRoutes.patch('/:id', async c => {
  let input: Record<string, unknown>
  try { input = object(await c.req.json()) } catch { return c.json({ error: 'Datos no válidos.' }, 400) }
  if (typeof input.paused !== 'boolean') return c.json({ error: 'Estado no válido.' }, 400)
  const id = c.get('identity').user.id
  const updated = await c.env.SETTER_AGENTS.getByName(id).pauseConversation(id, c.req.param('id'), input.paused)
  return updated ? c.json({ updated: true }) : c.json({ error: 'Conversación no encontrada.' }, 404)
})
inboxRoutes.post('/:id/reply', async c => {
  let input: Record<string, unknown>
  try { input = object(await c.req.json()) } catch { return c.json({ error: 'Datos no válidos.' }, 400) }
  if (typeof input.messageId !== 'string' || typeof input.text !== 'string' || !input.text.trim() || input.text.length > 2000) return c.json({ error: 'Escribe una respuesta de hasta 2000 caracteres.' }, 400)
  const id = c.get('identity').user.id
  const result = await c.env.SETTER_AGENTS.getByName(id).replyToMessage(id, c.req.param('id'), input.messageId, input.text.trim())
  return result.error ? c.json({ error: result.error }, 409) : c.json({ sent: true })
})
