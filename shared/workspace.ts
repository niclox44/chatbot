export const tones = ['Cercano', 'Profesional', 'Directo', 'Entusiasta'] as const
export const stages = ['new', 'qualified', 'proposal', 'won', 'lost'] as const
export const stageLabels = { new: 'Nuevo', qualified: 'Cualificado', proposal: 'Propuesta', won: 'Ganado', lost: 'Perdido' }
export const channelLabels = { instagram: 'Instagram', whatsapp: 'WhatsApp', manual: 'Otro / manual' }
export type Channel = keyof typeof channelLabels
export type Stage = typeof stages[number]
export type BrandConfig = {
  assistantName: string; brandName: string; description: string; audience: string; products: string
  policies: string; tone: typeof tones[number]; language: 'es' | 'en'; length: 'short' | 'balanced' | 'detailed'
  instructions: string; example: string; handoff: string; greeting: string
  faqs: { question: string; answer: string }[]
  automation: { welcome: boolean; qualify: boolean; handoff: boolean; mode: 'copilot' | 'auto' }
}
export type ConfigRecord = { config: BrandConfig; version: number; savedAt: string | null }
export const defaultConfig = (): BrandConfig => ({
  assistantName: 'Mi asistente', brandName: '', description: '', audience: '', products: '', policies: '',
  tone: 'Cercano', language: 'es', length: 'short', instructions: '', example: '',
  handoff: 'Cuando el cliente pida hablar con una persona, haya una reclamación o falte información.',
  greeting: '', faqs: [], automation: { welcome: true, qualify: true, handoff: true, mode: 'copilot' },
})
export type OpportunityInput = {
  name: string; handle: string; channel: Channel; stage: Stage; valueCents: number; notes: string
}
export type Opportunity = OpportunityInput & { id: string; createdAt: string; updatedAt: string; closedAt: string | null; version: number }
export type WorkspaceData = ConfigRecord & { opportunities: Opportunity[]; aiAvailable: boolean; aiModel: string; channels: { instagram: boolean; whatsapp: boolean } }
export type TestMessage = { role: 'user' | 'assistant'; content: string }
