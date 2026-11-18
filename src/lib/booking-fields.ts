export const businessQuestions = [
  { key: 'business_type', label: '¿A qué te dedicas? ¿Qué describe mejor lo que vendes?', options: ['Coach, consultor o infoproductor', 'Dueño de agencia o Growth Partner', 'Negocio tradicional o físico', 'Todavía no tengo negocio'] },
  { key: 'setting', label: '¿Cómo estás gestionando tu setting actualmente?', options: ['No hago setting', 'Lo hago yo', 'Tengo un setter', 'Tengo un equipo de setters (2 o más)'] },
  { key: 'revenue', label: '¿Cuál es tu facturación mensual actual?', options: ['Menos de 3.000 €', '3.000–5.000 €', '5.000–10.000 €', '10.000–20.000 €', '20.000–50.000 €', '50.000–100.000 €', 'Más de 100.000 €'] },
  { key: 'other_income', label: '¿Tienes fuentes de ingresos fuera de este negocio?', options: ['Sí', 'No'] },
  { key: 'ai_need', label: '¿Qué necesitas que haga tu asistente de IA?', options: ['Agendar llamadas con leads que ya me escriben', 'Iniciar conversaciones nuevas en frío', 'Aún no genero leads'] },
  { key: 'daily_leads', label: '¿Cuántos leads o mensajes te llegan al día?', options: ['No tengo flujo constante', 'Menos de 20', '20–50', '50–100', 'Más de 100'] },
  { key: 'confirmation', label: 'Después de reservar, ¿tendrías 3 minutos para confirmar tu llamada con nuestro equipo?', options: ['Sí', 'No'] },
] as const

export type BusinessAnswers = Record<(typeof businessQuestions)[number]['key'] | 'instagram', string>
export const emptyAnswers: BusinessAnswers = { business_type: '', setting: '', revenue: '', other_income: '', ai_need: '', daily_leads: '', confirmation: '', instagram: '' }
export const leadStatuses = { contact: 'Contacto recibido', qualified: 'Pendiente de reserva', booked: 'Llamada reservada', completed: 'Llamada realizada', invited: 'Invitación creada' } as const
export type LeadStatus = keyof typeof leadStatuses
export type SalesLead = { id: string; name: string; email: string; phone: string; answers: BusinessAnswers | null; attribution: Record<string, string>; status: LeadStatus; created_at: string }
