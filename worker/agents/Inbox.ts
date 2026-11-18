import type { ConfigRecord, TestMessage } from '../../shared/workspace'
import type { Conversation, InboxMessage, MetaChannel, ReplyStatus } from '../../shared/integrations'
import { findProfile } from '../db/schema'
import { claudeReply } from '../providers/claude'
import { decryptCredentials } from '../providers/credentials'
import { MetaError, sendMetaMessage, type IncomingMessage, type IntegrationRow, type MetaCredentials } from '../providers/meta'

type ConversationRow = { id: string; connection_id: string; channel: MetaChannel; peer: string; last_inbound: number; latest_id: string; paused: number }
type MessageRow = { id: string; conversation_id: string; text: string; received_at: number; reply: string | null; status: ReplyStatus; error: string | null; provider_id: string | null; replied_at: number | null; attempts: number; started_at: number | null }
const WINDOW_MS = 24 * 60 * 60 * 1000

// Owned by one SetterAgent. Claims are persisted synchronously before network
// awaits; no lock is held across provider I/O.
export class Inbox {
  constructor(private ctx: DurableObjectState, private env: Env, private config: () => ConfigRecord) {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY, connection_id TEXT NOT NULL, channel TEXT NOT NULL, peer TEXT NOT NULL,
      last_inbound INTEGER NOT NULL, latest_id TEXT NOT NULL, paused INTEGER NOT NULL DEFAULT 0, UNIQUE(connection_id, peer))`)
    this.sql.exec(`CREATE TABLE IF NOT EXISTS inbox_messages (
      id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, external_id TEXT NOT NULL, text TEXT NOT NULL,
      received_at INTEGER NOT NULL, reply TEXT, status TEXT NOT NULL, error TEXT, provider_id TEXT, replied_at INTEGER,
      attempts INTEGER NOT NULL DEFAULT 0, started_at INTEGER, UNIQUE(conversation_id, external_id))`)
    this.sql.exec('CREATE INDEX IF NOT EXISTS inbox_pending ON inbox_messages(status, received_at)')
    this.sql.exec('CREATE INDEX IF NOT EXISTS inbox_history ON inbox_messages(conversation_id, received_at)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS inbox_usage (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL)')
  }
  private get sql() { return this.ctx.storage.sql }
  private conversation(id: string) { return this.sql.exec<ConversationRow>('SELECT * FROM conversations WHERE id = ?', id).toArray()[0] }
  private message(id: string) { return this.sql.exec<MessageRow>('SELECT * FROM inbox_messages WHERE id = ?', id).toArray()[0] }
  private status(id: string, status: ReplyStatus, error: string | null = null) { this.sql.exec('UPDATE inbox_messages SET status = ?, error = ? WHERE id = ?', status, error, id) }
  count() { return this.sql.exec<{ count: number }>('SELECT COUNT(*) AS count FROM conversations').one().count }
  conversations(): Conversation[] {
    return this.sql.exec<ConversationRow & { text: string }>('SELECT c.*, m.text FROM conversations c JOIN inbox_messages m ON m.id = c.latest_id ORDER BY c.last_inbound DESC LIMIT 100').toArray()
      .map(row => ({ id: row.id, channel: row.channel, peer: row.peer, lastInbound: row.last_inbound, paused: Boolean(row.paused), lastText: row.text }))
  }
  messages(conversationId: string): InboxMessage[] {
    return this.sql.exec<MessageRow>('SELECT * FROM inbox_messages WHERE conversation_id = ? ORDER BY received_at DESC, rowid DESC LIMIT 50', conversationId).toArray().reverse()
      .map(row => ({ id: row.id, conversationId: row.conversation_id, text: row.text, receivedAt: row.received_at, reply: row.reply, status: row.status, error: row.error, providerId: row.provider_id, repliedAt: row.replied_at }))
  }
  pause(id: string, paused: boolean): boolean {
    if (!this.conversation(id)) return false
    this.sql.exec('UPDATE conversations SET paused = ? WHERE id = ?', paused ? 1 : 0, id)
    return true
  }
  async receive(connectionId: string, channel: MetaChannel, messages: IncomingMessage[]) {
    // Set before writing jobs. A crash can leave an empty alarm, never an
    // acknowledged job without a wakeup. Duplicate delivery does not reschedule work.
    await this.ctx.storage.setAlarm(Date.now() + 1000)
    this.ctx.storage.transactionSync(() => {
      for (const incoming of messages) {
        let conversation = this.sql.exec<ConversationRow>('SELECT * FROM conversations WHERE connection_id = ? AND peer = ?', connectionId, incoming.peer).toArray()[0]
        const id = crypto.randomUUID(), conversationId = conversation?.id ?? crypto.randomUUID()
        if (!conversation) {
          this.sql.exec('INSERT INTO conversations (id, connection_id, channel, peer, last_inbound, latest_id) VALUES (?, ?, ?, ?, ?, ?)', conversationId, connectionId, channel, incoming.peer, incoming.timestamp, id)
          conversation = this.conversation(conversationId)
        }
        const inserted = this.sql.exec('INSERT OR IGNORE INTO inbox_messages (id, conversation_id, external_id, text, received_at, status) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', id, conversationId, incoming.id, incoming.text, incoming.timestamp, incoming.supported ? 'queued' : 'human').toArray()
        if (!inserted.length) continue
        this.sql.exec('UPDATE conversations SET last_inbound = ?, latest_id = ? WHERE id = ? AND last_inbound <= ?', incoming.timestamp, id, conversationId, incoming.timestamp)
        if (!incoming.supported) this.pause(conversationId, true)
      }
    })
  }
  private consumeAI(): boolean {
    const day = new Date().toISOString().slice(0, 10), minute = new Date().toISOString().slice(0, 16)
    this.sql.exec('DELETE FROM inbox_usage WHERE bucket != ? AND bucket != ?', day, minute)
    for (const [bucket, limit] of [[day, 500], [minute, 20]] as const) {
      if ((this.sql.exec<{ count: number }>('SELECT count FROM inbox_usage WHERE bucket = ?', bucket).toArray()[0]?.count ?? 0) >= limit) return false
    }
    for (const bucket of [day, minute]) this.sql.exec('INSERT INTO inbox_usage VALUES (?, 1) ON CONFLICT(bucket) DO UPDATE SET count = count + 1', bucket)
    return true
  }
  private async connection(clientId: string, id: string) {
    const profile = await findProfile(this.env.DB, clientId)
    if (!profile || profile.status !== 'active' || profile.platform_role !== 'client') return null
    return this.env.DB.prepare('SELECT * FROM meta_integrations WHERE id = ? AND client_id = ? AND verified_at IS NOT NULL').bind(id, clientId).first<IntegrationRow>()
  }
  async alarm(clientId: string) {
    if (!this.sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM inbox_messages WHERE status IN ('queued','generating','sending')").one().count) return
    // Watchdog covers an interrupted invocation. Unknown sends are NEVER retried.
    await this.ctx.storage.setAlarm(Date.now() + 60000)
    this.sql.exec("UPDATE inbox_messages SET status = 'uncertain', error = 'Envío interrumpido. Comprueba el canal antes de responder.' WHERE status = 'sending' AND started_at < ?", Date.now() - 45000)
    this.sql.exec("UPDATE inbox_messages SET status = CASE WHEN attempts < 3 THEN 'queued' ELSE 'failed' END, error = 'Generación interrumpida; puedes responder manualmente.' WHERE status = 'generating' AND started_at < ?", Date.now() - 45000)
    const jobs = this.sql.exec<MessageRow>("SELECT * FROM inbox_messages WHERE status = 'queued' ORDER BY received_at LIMIT 2").toArray()
    for (const job of jobs) {
      const conversation = this.conversation(job.conversation_id)
      if (!conversation || conversation.latest_id !== job.id) { this.status(job.id, 'skipped'); continue }
      if (conversation.paused || Date.now() - conversation.last_inbound >= WINDOW_MS) { this.status(job.id, 'human'); continue }
      this.sql.exec("UPDATE inbox_messages SET status = 'generating', attempts = attempts + 1, started_at = ? WHERE id = ? AND status = 'queued'", Date.now(), job.id)
      try {
        const connection = await this.connection(clientId, conversation.connection_id)
        if (!connection) { this.status(job.id, 'human', 'Canal sin verificar, desconectado o cuenta suspendida.'); continue }
        const saved = this.config()
        if (!saved.config.brandName || !saved.config.description) { this.status(job.id, 'human', 'Guarda el entrenamiento antes de activar la IA.'); continue }
        if (!this.consumeAI()) { this.status(job.id, 'human', 'Límite de IA alcanzado (20/minuto, 500/día). Responde manualmente.'); continue }
        const history: TestMessage[] = []
        // Use only accepted replies as conversation history, never unsent drafts.
        for (const message of this.messages(conversation.id).slice(-8)) {
          history.push({ role: 'user', content: message.text })
          if (message.status === 'accepted' && message.reply) history.push({ role: 'assistant', content: message.reply })
        }
        const reply = await claudeReply(this.env, saved.config, history, true)
        // Recheck after the network await: new inbound messages, manual replies,
        // training changes and human takeover invalidate automatic sending.
        const current = this.conversation(conversation.id), latest = this.message(job.id)
        if (latest?.status !== 'generating') continue
        this.sql.exec('UPDATE inbox_messages SET reply = ? WHERE id = ?', reply.text, job.id)
        if (reply.handoff) { this.pause(conversation.id, true); this.status(job.id, 'human'); continue }
        this.status(job.id, 'draft')
        if (current?.latest_id === job.id && !current.paused && this.config().version === saved.version && saved.config.automation.mode === 'auto') {
          await this.send(clientId, conversation.id, job.id, reply.text, saved.version)
        }
      } catch {
        if (this.message(job.id)?.status === 'generating') this.status(job.id, 'failed', 'Claude no está disponible. Puedes responder manualmente o comprobar la configuración.')
      }
    }
    const pending = this.sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM inbox_messages WHERE status IN ('queued','generating','sending')").one().count
    if (pending) await this.ctx.storage.setAlarm(Date.now() + (this.sql.exec<{ count: number }>("SELECT COUNT(*) AS count FROM inbox_messages WHERE status = 'queued'").one().count ? 1000 : 60000))
    // Leave the watchdog in place when empty. Deleting here could race receive().
  }
  async send(clientId: string, conversationId: string, messageId: string, text: string, autoVersion?: number): Promise<{ error?: string }> {
    const conversation = this.conversation(conversationId), message = this.message(messageId)
    if (!conversation || !message || message.conversation_id !== conversationId) return { error: 'Mensaje no encontrado.' }
    if (['sending', 'accepted', 'uncertain'].includes(message.status)) return { error: 'Este mensaje ya tiene un envío registrado. Actualiza y comprueba su estado.' }
    if (Date.now() - conversation.last_inbound >= WINDOW_MS) return { error: 'La ventana de respuesta de 24 horas ha terminado. Espera un nuevo mensaje del cliente.' }
    // Prepare credentials before claiming, then recheck the state after awaits.
    const connection = await this.connection(clientId, conversation.connection_id)
    if (!connection) return { error: 'El canal está desconectado o sin verificar, o la cuenta está suspendida.' }
    const credentials = await decryptCredentials<MetaCredentials>(this.env, connection.credentials, `${clientId}:${connection.channel}:${connection.id}`)
    const current = this.conversation(conversationId), latest = this.message(messageId)
    if (!current || !latest || ['sending', 'accepted', 'uncertain'].includes(latest.status)) return { error: 'La conversación cambió. Actualiza antes de responder.' }
    if (current.latest_id !== messageId) return { error: 'Hay un mensaje más reciente. Actualiza la conversación antes de responder.' }
    if (autoVersion !== undefined && (current.paused || current.latest_id !== messageId || this.config().version !== autoVersion || this.config().config.automation.mode !== 'auto')) return { error: 'Respuesta automática cancelada por un cambio de estado.' }
    if (autoVersion === undefined) this.pause(conversationId, true)
    await this.ctx.storage.setAlarm(Date.now() + 60000)
    const beforeSend = this.conversation(conversationId)
    if (!beforeSend || beforeSend.latest_id !== messageId || (autoVersion !== undefined && (beforeSend.paused || this.config().version !== autoVersion || this.config().config.automation.mode !== 'auto'))) return { error: 'La conversación cambió antes del envío.' }
    // Storage await above can interleave with another send; compare-and-set.
    const claimed = this.sql.exec("UPDATE inbox_messages SET status = 'sending', reply = ?, started_at = ?, error = NULL WHERE id = ? AND status NOT IN ('sending','accepted','uncertain') AND NOT EXISTS (SELECT 1 FROM inbox_messages WHERE conversation_id = ? AND status = 'sending') RETURNING id", text, Date.now(), messageId, conversationId).toArray()
    if (!claimed.length) return { error: 'Ya se está enviando una respuesta a este mensaje.' }
    try {
      const providerId = await sendMetaMessage(this.env, connection, credentials, current.peer, text)
      this.sql.exec("UPDATE inbox_messages SET status = 'accepted', provider_id = ?, replied_at = ? WHERE id = ?", providerId, Date.now(), messageId)
      return {}
    } catch (error) {
      const uncertain = !(error instanceof MetaError) || error.uncertain
      const description = error instanceof MetaError ? error.message : 'No se ha podido confirmar el envío. Comprueba el canal.'
      this.status(messageId, uncertain ? 'uncertain' : 'failed', description)
      return { error: description }
    }
  }
}
