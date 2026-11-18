export type MetaChannel = 'instagram' | 'whatsapp'
export type Integration = {
  id: string; channel: MetaChannel; externalId: string; label: string; version: number
  webhookUrl: string; verifiedAt: string | null; receivedAt: string | null
}
export type IntegrationSetup = { integrations: Integration[]; available: boolean; aiAvailable: boolean; aiModel: string }
export type ReplyStatus = 'queued' | 'generating' | 'draft' | 'human' | 'sending' | 'accepted' | 'failed' | 'uncertain' | 'skipped'
export type InboxMessage = {
  id: string; conversationId: string; text: string; receivedAt: number; reply: string | null
  status: ReplyStatus; error: string | null; providerId: string | null; repliedAt: number | null
}
export type Conversation = {
  id: string; channel: MetaChannel; peer: string; lastInbound: number; paused: boolean; lastText: string
}
