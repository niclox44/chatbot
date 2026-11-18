import type { BrandConfig, TestMessage } from '../../shared/workspace'
import { buildSystemPrompt } from '../system-prompt'
import { array, object, readJson } from './http'

export function claudeAvailable(env: Env): boolean { return Boolean(env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL) }

export async function claudeReply(env: Env, config: BrandConfig, messages: TestMessage[], live = false): Promise<{ text: string; handoff: boolean }> {
  if (!claudeAvailable(env)) throw new Error('Claude is not configured')
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    signal: AbortSignal.timeout(25000), redirect: 'error',
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL, max_tokens: 600, system: buildSystemPrompt(config, live), messages,
      ...(live ? { tools: [{ name: 'prepare_reply', description: 'Prepara la respuesta y señala si necesita atención humana.', input_schema: {
        type: 'object', properties: { text: { type: 'string' }, handoff: { type: 'boolean' } }, required: ['text', 'handoff'], additionalProperties: false,
      } }], tool_choice: { type: 'tool', name: 'prepare_reply' } } : {}),
    }),
  })
  if (!response.ok) { await response.body?.cancel(); throw new Error('Claude unavailable') }
  const result = object(await readJson(response))
  if (result.stop_reason === 'max_tokens') throw new Error('Truncated Claude reply')
  if (live) {
    const tool = array(result.content).map(object).find(part => part.type === 'tool_use' && part.name === 'prepare_reply')
    const input = object(tool?.input)
    if (typeof input.text !== 'string' || !input.text.trim() || typeof input.handoff !== 'boolean' || input.text.length > 2000) throw new Error('Invalid Claude reply')
    return { text: input.text.trim(), handoff: input.handoff }
  }
  const text = array(result.content).map(object).filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n').trim()
  if (!text) throw new Error('Empty Claude reply')
  return { text: text.slice(0, 2000), handoff: false }
}
