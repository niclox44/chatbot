import { DurableObject } from 'cloudflare:workers'
import { findProfile, type AssistantSnapshot } from '../db/schema'
import { claudeAvailable } from '../providers/claude'
import { defaultConfig, type BrandConfig, type ConfigRecord, type Opportunity, type OpportunityInput } from '../../shared/workspace'
import { Inbox } from './Inbox'
import type { MetaChannel } from '../../shared/integrations'
import type { IncomingMessage } from '../providers/meta'

// The authenticated user ID selects the private tenant; never trust an ID from request bodies.
export class SetterAgent extends DurableObject<Env> {
  private inbox: Inbox
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS assistant_state (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
      client_id TEXT NOT NULL UNIQUE,
      assistant_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (assistant_status IN ('not_configured', 'active', 'paused')),
      conversation_count INTEGER NOT NULL DEFAULT 0 CHECK (conversation_count >= 0)
    )`)
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS brand_config (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), data TEXT NOT NULL, version INTEGER NOT NULL, saved_at TEXT NOT NULL)')
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS opportunities (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS preview_usage (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL)')
    this.inbox = new Inbox(ctx, env, () => this.getConfig(this.owner()))
  }

  private owner() { return this.ctx.storage.sql.exec<{ client_id: string }>('SELECT client_id FROM assistant_state WHERE singleton = 1').one().client_id }
  async receiveMessages(clientId: string, connectionId: string, channel: MetaChannel, messages: IncomingMessage[]) { this.ensureOwner(clientId); await this.inbox.receive(connectionId, channel, messages) }
  getConversations(clientId: string) { this.ensureOwner(clientId); return this.inbox.conversations() }
  getMessages(clientId: string, conversationId: string) { this.ensureOwner(clientId); return this.inbox.messages(conversationId) }
  pauseConversation(clientId: string, conversationId: string, paused: boolean) { this.ensureOwner(clientId); return this.inbox.pause(conversationId, paused) }
  async replyToMessage(clientId: string, conversationId: string, messageId: string, text: string) { this.ensureOwner(clientId); return this.inbox.send(clientId, conversationId, messageId, text) }
  async alarm() { await this.inbox.alarm(this.owner()) }

  getConfig(clientId: string): ConfigRecord {
    this.ensureOwner(clientId)
    const row = this.ctx.storage.sql.exec<{ data: string; version: number; saved_at: string }>('SELECT * FROM brand_config WHERE singleton = 1').toArray()[0]
    return row ? { config: JSON.parse(row.data), version: row.version, savedAt: row.saved_at } : { config: defaultConfig(), version: 0, savedAt: null }
  }

  saveConfig(clientId: string, config: BrandConfig, version: number): ConfigRecord | null {
    const current = this.getConfig(clientId)
    if (current.version !== version) return null
    const savedAt = new Date().toISOString()
    this.ctx.storage.sql.exec('INSERT INTO brand_config (singleton, data, version, saved_at) VALUES (1, ?, ?, ?) ON CONFLICT(singleton) DO UPDATE SET data = excluded.data, version = excluded.version, saved_at = excluded.saved_at', JSON.stringify(config), version + 1, savedAt)
    return { config, version: version + 1, savedAt }
  }

  getOpportunities(clientId: string): Opportunity[] {
    this.ensureOwner(clientId)
    return this.ctx.storage.sql.exec<{ data: string }>('SELECT data FROM opportunities ORDER BY rowid DESC').toArray().map(row => JSON.parse(row.data))
  }

  saveOpportunity(clientId: string, id: string, input: OpportunityInput, version: number): { opportunity?: Opportunity; error?: 'conflict' | 'limit' } {
    this.ensureOwner(clientId)
    const row = this.ctx.storage.sql.exec<{ data: string }>('SELECT data FROM opportunities WHERE id = ?', id).toArray()[0]
    const current: Opportunity | undefined = row ? JSON.parse(row.data) : undefined
    if ((current?.version ?? 0) !== version) return { error: 'conflict' }
    if (!current && this.ctx.storage.sql.exec<{ count: number }>('SELECT COUNT(*) AS count FROM opportunities').one().count >= 500) return { error: 'limit' }
    const now = new Date().toISOString()
    const opportunity: Opportunity = { ...input, id, version: version + 1, createdAt: current?.createdAt ?? now, updatedAt: now,
      closedAt: input.stage === 'won' || input.stage === 'lost' ? (current?.stage === input.stage ? current.closedAt : now) : null }
    this.ctx.storage.sql.exec('INSERT INTO opportunities (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data', id, JSON.stringify(opportunity))
    return { opportunity }
  }

  deleteOpportunity(clientId: string, id: string, version: number): boolean {
    this.ensureOwner(clientId)
    const row = this.ctx.storage.sql.exec<{ data: string }>('SELECT data FROM opportunities WHERE id = ?', id).toArray()[0]
    if (!row || (JSON.parse(row.data) as Opportunity).version !== version) return false
    this.ctx.storage.sql.exec('DELETE FROM opportunities WHERE id = ?', id)
    return true
  }

  consumePreview(clientId: string): boolean {
    this.ensureOwner(clientId)
    const day = new Date().toISOString().slice(0, 10), minute = new Date().toISOString().slice(0, 16)
    this.ctx.storage.sql.exec('DELETE FROM preview_usage WHERE bucket != ? AND bucket != ?', day, minute)
    for (const [bucket, limit] of [[day, 100], [minute, 5]] as const) {
      const count = this.ctx.storage.sql.exec<{ count: number }>('SELECT count FROM preview_usage WHERE bucket = ?', bucket).toArray()[0]?.count ?? 0
      if (count >= limit) return false
    }
    for (const bucket of [day, minute]) this.ctx.storage.sql.exec('INSERT INTO preview_usage (bucket, count) VALUES (?, 1) ON CONFLICT(bucket) DO UPDATE SET count = count + 1', bucket)
    return true
  }

  private ensureOwner(clientId: string) {
    this.ctx.storage.sql.exec('INSERT OR IGNORE INTO assistant_state (singleton, client_id) VALUES (1, ?)', clientId)
    const state = this.ctx.storage.sql.exec<{ client_id: string; assistant_status: AssistantSnapshot['assistant_status']; conversation_count: number }>(
      'SELECT client_id, assistant_status, conversation_count FROM assistant_state WHERE singleton = 1',
    ).one()
    if (state.client_id !== clientId) throw new Error('Assistant tenant mismatch.')
  }

  async getSnapshot(clientId: string): Promise<AssistantSnapshot> {
    this.ensureOwner(clientId)
    const { config } = this.getConfig(clientId)
    const [connection, profile] = await Promise.all([
      this.env.DB.prepare('SELECT id FROM meta_integrations WHERE client_id = ? AND verified_at IS NOT NULL LIMIT 1').bind(clientId).first(),
      findProfile(this.env.DB, clientId),
    ])
    const ready = Boolean(connection && config.brandName && config.description && claudeAvailable(this.env))
    return { assistant_status: ready ? (config.automation.mode === 'auto' && profile?.status === 'active' ? 'active' : 'paused') : 'not_configured', conversation_count: this.inbox.count() }
  }
}
