import type { MetaChannel } from '../../shared/integrations'
import { array, object, readJson } from './http'

export type MetaCredentials = { accessToken: string; appSecret: string; verifyToken: string }
export type IntegrationRow = {
  id: string; client_id: string; channel: MetaChannel; external_id: string; label: string; credentials: string
  version: number; verified_at: string | null; received_at: string | null; created_at: string
}
export type IncomingMessage = { id: string; peer: string; text: string; timestamp: number; supported: boolean }
export class MetaError extends Error {
  constructor(public uncertain: boolean) { super(uncertain ? 'No se ha podido confirmar el envío. Comprueba el canal antes de volver a responder.' : 'Meta rechazó la operación. Revisa el token, los permisos y la configuración del canal.') }
}
function endpoint(env: Env, channel: MetaChannel, path: string) {
  if (!/^v\d+\.0$/.test(env.META_GRAPH_VERSION)) throw new Error('Invalid Meta API version')
  return `https://${channel === 'instagram' ? 'graph.instagram.com' : 'graph.facebook.com'}/${env.META_GRAPH_VERSION}/${path}`
}
async function metaRequest(env: Env, channel: MetaChannel, path: string, accessToken: string, body?: unknown) {
  let response: Response
  try {
    response = await fetch(endpoint(env, channel, path), { method: body ? 'POST' : 'GET', redirect: 'error',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000),
    })
  } catch { throw new MetaError(Boolean(body)) }
  if (!response.ok) { await response.body?.cancel(); throw new MetaError(Boolean(body) && response.status >= 500) }
  try { return object(await readJson(response)) } catch { throw new MetaError(Boolean(body)) }
}
export async function verifyMetaAccount(env: Env, channel: MetaChannel, externalId: string, token: string): Promise<string> {
  const account = await metaRequest(env, channel, channel === 'instagram' ? 'me?fields=user_id,username' : `${externalId}?fields=id,display_phone_number,verified_name`, token)
  if (String(channel === 'instagram' ? account.user_id : account.id) !== externalId) throw new Error('El identificador no corresponde a la cuenta autorizada por el token.')
  return String(account.username ?? account.display_phone_number ?? externalId).slice(0, 120)
}
export async function sendMetaMessage(env: Env, row: IntegrationRow, credentials: MetaCredentials, peer: string, text: string): Promise<string> {
  const result = await metaRequest(env, row.channel, `${row.external_id}/messages`, credentials.accessToken,
    row.channel === 'whatsapp' ? { messaging_product: 'whatsapp', recipient_type: 'individual', to: peer, type: 'text', text: { body: text } }
      : { recipient: { id: peer }, message: { text } })
  const id = row.channel === 'instagram' ? result.message_id : object(array(result.messages)[0]).id
  if (typeof id !== 'string' || !id) throw new MetaError(true)
  return id
}

// Only messages addressed to the configured asset can enter a tenant's inbox.
// Echoes, read receipts, delivery callbacks and unrelated changes are not user turns.
export function parseMetaMessages(payload: unknown, channel: MetaChannel, externalId: string, now = Date.now()): IncomingMessage[] {
  const root = object(payload), result: IncomingMessage[] = []
  if (root.object !== (channel === 'instagram' ? 'instagram' : 'whatsapp_business_account')) return result
  function add(id: unknown, peer: unknown, text: unknown, time: unknown) {
    const timestamp = Number(time)
    if (typeof id !== 'string' || !id || id.length > 512 || typeof peer !== 'string' || !/^\d{1,40}$/.test(peer) || peer === externalId || !Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now + 60000) return
    const supported = typeof text === 'string' && Boolean(text.trim()) && text.length <= 4000
    result.push({ id, peer, text: supported ? text as string : '[Mensaje no textual o demasiado largo: revisar en el canal]', timestamp, supported })
  }
  for (const entryValue of array(root.entry)) {
    const entry = object(entryValue)
    if (channel === 'instagram') {
      if (String(entry.id) !== externalId) continue
      for (const eventValue of array(entry.messaging)) {
        const event = object(eventValue), message = object(event.message)
        if (message.is_echo || message.is_deleted || String(object(event.recipient).id) !== externalId) continue
        add(message.mid, object(event.sender).id, message.text, event.timestamp)
      }
    } else {
      for (const changeValue of array(entry.changes)) {
        const change = object(changeValue), value = object(change.value)
        if (change.field !== 'messages' || String(object(value.metadata).phone_number_id) !== externalId) continue
        for (const messageValue of array(value.messages)) {
          const message = object(messageValue)
          add(message.id, message.from, message.type === 'text' ? object(message.text).body : undefined, Number(message.timestamp) * 1000)
        }
      }
    }
  }
  return result
}
