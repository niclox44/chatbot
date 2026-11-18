import { defaultConfig, tones, stages, channelLabels, type BrandConfig, type OpportunityInput } from '../shared/workspace'

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Formato de datos no válido.')
  return value as Record<string, unknown>
}
function text(value: unknown, name: string, max: number, required = false): string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error(`Revisa ${name} (máximo ${max} caracteres).`)
  return value.trim()
}
export function validateConfig(input: unknown): BrandConfig {
  const value = record(input), result = defaultConfig()
  const limits = { assistantName: 80, brandName: 120, description: 1600, audience: 1000, products: 1600, policies: 1200, instructions: 1200, example: 1200, handoff: 800, greeting: 500 } as const
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) result[key] = text(value[key], key, limits[key], key === 'assistantName')
  if (!tones.includes(value.tone as BrandConfig['tone']) || typeof value.language !== 'string' || !['es', 'en'].includes(value.language) || typeof value.length !== 'string' || !['short', 'balanced', 'detailed'].includes(value.length)) throw new Error('El tono, idioma o longitud no son válidos.')
  result.tone = value.tone as BrandConfig['tone']; result.language = value.language as BrandConfig['language']; result.length = value.length as BrandConfig['length']
  if (!Array.isArray(value.faqs) || value.faqs.length > 12) throw new Error('Puedes añadir hasta 12 preguntas frecuentes.')
  result.faqs = value.faqs.map(item => { const faq = record(item); return { question: text(faq.question, 'la pregunta', 200, true), answer: text(faq.answer, 'la respuesta', 600, true) } })
  const automation = record(value.automation)
  for (const key of ['welcome', 'qualify', 'handoff'] as const) {
    if (typeof automation[key] !== 'boolean') throw new Error('Configuración de automatización no válida.')
    result.automation[key] = automation[key]
  }
  if (typeof automation.mode !== 'string' || !['copilot', 'auto'].includes(automation.mode)) throw new Error('Modo no válido.')
  result.automation.mode = automation.mode as 'copilot' | 'auto'
  if (new TextEncoder().encode(JSON.stringify(result)).length > 12000) throw new Error('El contexto es demasiado extenso. Resume los textos antes de guardarlos (máximo 12 KB).')
  return result
}
export function validateOpportunity(input: unknown): OpportunityInput {
  const value = record(input)
  if (typeof value.channel !== 'string' || !Object.hasOwn(channelLabels, value.channel) || !stages.includes(value.stage as OpportunityInput['stage'])) throw new Error('Canal o estado no válido.')
  if (typeof value.valueCents !== 'number' || !Number.isSafeInteger(value.valueCents) || value.valueCents < 0 || value.valueCents > 100000000) throw new Error('El importe debe estar entre 0 y 1.000.000 € con un máximo de dos decimales.')
  return { name: text(value.name, 'el nombre', 120, true), handle: text(value.handle, 'el contacto', 160), channel: value.channel as OpportunityInput['channel'], stage: value.stage as OpportunityInput['stage'], valueCents: value.valueCents, notes: text(value.notes, 'las notas', 2000) }
}
export function validateVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new Error('Versión no válida. Recarga los datos.')
  return value
}
