import { Hono } from 'hono'
import { hashPassword } from 'better-auth/crypto'
import type { WorkerContext } from '../db/schema'
import { requireSession } from '../middleware/require-session'
import { requireRole } from '../middleware/require-role'
import { businessQuestions, type BusinessAnswers } from '../../src/lib/booking-fields'

export async function digest(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), byte => byte.toString(16).padStart(2, '0')).join('')
}
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('')
const tokenValid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max ? value.trim() : ''
const emailValid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
const safeUrl = (value: string | undefined) => { try { const url = new URL(value || ''); return url.protocol === 'https:' ? url.href : '' } catch { return '' } }

export const salesRoutes = new Hono<WorkerContext>()
salesRoutes.get('/config', c => c.json({ videoUrl: safeUrl(c.env.PRODUCT_VIDEO_URL), calendarUrl: safeUrl(c.env.CLOSER_CALENDAR_URL) }))
// Atomic counters shared by isolates, with short retention and no raw IP storage.
salesRoutes.use('*', async (c, next) => {
  if (c.req.method === 'GET') return next()
  const now = Date.now()
  const limit = c.req.path.endsWith('/activate') ? 10 : 40
  const key = await digest(`${c.env.BETTER_AUTH_SECRET}:${c.req.header('cf-connecting-ip') || 'local'}:${c.req.path.endsWith('/activate') ? 'activate' : 'leads'}`)
  const results = await c.env.DB.batch<{ count: number }>([
    c.env.DB.prepare('DELETE FROM public_rate_limits WHERE expires_at < ?').bind(now),
    c.env.DB.prepare('INSERT INTO public_rate_limits(key, count, expires_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count').bind(key, now + 60_000),
  ])
  if (Number(results[1].results[0]?.count) > limit) { c.header('Retry-After', '60'); return c.json({ error: 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.' }, 429) }
  await next()
})

salesRoutes.post('/leads', async c => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || body.website) return c.json({ error: 'Solicitud no válida.' }, 400)
  const name = text(body.name, 120), email = text(body.email, 254).toLowerCase(), phone = text(body.phone, 25)
  if (!name || !emailValid(email) || !/^\+[1-9]\d{6,14}$/.test(phone)) return c.json({ error: 'Revisa tu nombre, email y teléfono con prefijo internacional.' }, 400)
  const attribution: Record<string, string> = {}
  if (body.attribution && typeof body.attribution === 'object') {
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
      const value = text((body.attribution as Record<string, unknown>)[key], 200)
      if (value) attribution[key] = value
    }
  }
  if (body.id) {
    if (!tokenValid(body.token)) return c.json({ error: 'Vuelve a empezar el formulario.' }, 403)
    const result = await c.env.DB.prepare("UPDATE sales_leads SET name=?, email=?, phone=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id=? AND token_hash=? AND status IN ('contact','qualified')").bind(name, email, phone, text(body.id, 64), await digest(body.token)).run()
    if (!result.meta.changes) return c.json({ error: 'Esta solicitud ya no se puede editar. Contacta con el equipo.' }, 409)
    return c.json({ id: body.id, token: body.token })
  }
  const id = crypto.randomUUID(), token = newToken()
  await c.env.DB.prepare('INSERT INTO sales_leads(id, token_hash, name, email, phone, attribution) VALUES (?, ?, ?, ?, ?, ?)').bind(id, await digest(token), name, email, phone, JSON.stringify(attribution)).run()
  return c.json({ id, token }, 201)
})

salesRoutes.put('/leads/:id/business', async c => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || !tokenValid(body.token) || !body.answers || typeof body.answers !== 'object') return c.json({ error: 'Solicitud no válida.' }, 400)
  const input = body.answers as Record<string, unknown>
  const answers = { instagram: text(input.instagram, 100) } as BusinessAnswers
  if (!/^@?[a-zA-Z0-9._]{1,30}$/.test(answers.instagram)) return c.json({ error: 'Introduce el usuario de Instagram, sin la dirección web.' }, 400)
  for (const question of businessQuestions) {
    if (question.key === 'other_income' && input.revenue !== 'Menos de 3.000 €') { answers.other_income = ''; continue }
    const value = input[question.key]
    if (typeof value !== 'string' || !(question.options as readonly string[]).includes(value)) return c.json({ error: 'Responde a todas las preguntas sobre tu negocio.' }, 400)
    answers[question.key] = value
  }
  const result = await c.env.DB.prepare("UPDATE sales_leads SET answers=?, status='qualified', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id=? AND token_hash=? AND status IN ('contact','qualified')").bind(JSON.stringify(answers), c.req.param('id'), await digest(body.token)).run()
  if (!result.meta.changes) return c.json({ error: 'Esta solicitud ya no se puede editar. Contacta con el equipo.' }, 409)
  return c.json({ saved: true, calendarUrl: safeUrl(c.env.CLOSER_CALENDAR_URL) })
})

salesRoutes.post('/activate', async c => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || !tokenValid(body.token) || typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128 || Object.keys(body).some(key => !['token', 'password'].includes(key))) return c.json({ error: 'Usa una invitación válida y una contraseña de entre 8 y 128 caracteres.' }, 400)
  const tokenHash = await digest(body.token), now = Date.now()
  const invitation = await c.env.DB.prepare('SELECT id FROM invitations WHERE token_hash=? AND used_at IS NULL AND expires_at>?').bind(tokenHash, now).first()
  if (!invitation) return c.json({ error: 'La invitación ha caducado o ya se ha utilizado. Solicita una nueva al equipo.' }, 410)
  const password = await hashPassword(body.password), userId = crypto.randomUUID()
  // The conditional INSERT and all dependent writes commit atomically. A second
  // concurrent redemption cannot create a user, account or consume another invite.
  try {
    const results = await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO user(id, name, email, emailVerified, createdAt, updatedAt, company_name) SELECT ?, name, email, 0, ?, ?, company_name FROM invitations WHERE token_hash=? AND used_at IS NULL AND expires_at>?').bind(userId, now, now, tokenHash, Date.now()),
      c.env.DB.prepare("INSERT INTO account(id, accountId, providerId, userId, password, createdAt, updatedAt) SELECT ?, id, 'credential', id, ?, ?, ? FROM user WHERE id=?").bind(crypto.randomUUID(), password, now, now, userId),
      c.env.DB.prepare('UPDATE profiles SET platform_role=(SELECT platform_role FROM invitations WHERE token_hash=?) WHERE user_id=?').bind(tokenHash, userId),
      c.env.DB.prepare('UPDATE invitations SET used_at=? WHERE token_hash=? AND used_at IS NULL AND EXISTS (SELECT 1 FROM user WHERE id=?)').bind(now, tokenHash, userId),
    ])
    if (!results[0].meta.changes) return c.json({ error: 'La invitación ha caducado o ya se ha utilizado.' }, 410)
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed: user.email')) return c.json({ error: 'Esta cuenta ya existe. Inicia sesión o contacta con el equipo.' }, 409)
    throw error
  }
  return c.json({ activated: true }, 201)
})

export const salesAdminRoutes = new Hono<WorkerContext>()
salesAdminRoutes.use('*', requireSession, requireRole('admin'))
salesAdminRoutes.get('/leads', async c => {
  const { results } = await c.env.DB.prepare('SELECT id, name, email, phone, answers, attribution, status, created_at FROM sales_leads ORDER BY created_at DESC LIMIT 500').all<{ answers: string | null; attribution: string }>()
  return c.json({ leads: results.map(row => ({ ...row, answers: row.answers ? JSON.parse(row.answers) : null, attribution: JSON.parse(row.attribution) })) })
})
salesAdminRoutes.patch('/leads/:id', async c => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  if (!body || !['qualified', 'booked', 'completed'].includes(String(body.status)) || Object.keys(body).length !== 1) return c.json({ error: 'Estado no válido.' }, 400)
  const result = await c.env.DB.prepare("UPDATE sales_leads SET status=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id=? AND answers IS NOT NULL AND status!='invited'").bind(String(body.status), c.req.param('id')).run()
  if (!result.meta.changes) return c.json({ error: 'Solicitud no disponible para este cambio.' }, 409)
  return c.json({ saved: true })
})
salesAdminRoutes.post('/leads/:id/invite', async c => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null)
  const company = text(body?.company_name, 120)
  if (!company || !body || Object.keys(body).length !== 1) return c.json({ error: 'Indica el nombre de la empresa.' }, 400)
  const lead = await c.env.DB.prepare("SELECT name, email FROM sales_leads WHERE id=? AND status IN ('completed','invited')").bind(c.req.param('id')).first<{ name: string; email: string }>()
  if (!lead) return c.json({ error: 'Marca la llamada como realizada antes de invitar al cliente.' }, 409)
  if (await c.env.DB.prepare('SELECT id FROM user WHERE email=?').bind(lead.email).first()) return c.json({ error: 'Ya existe una cuenta con ese correo.' }, 409)
  const token = newToken(), expiresAt = Date.now() + 72 * 60 * 60 * 1000
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE invitations SET expires_at=0 WHERE email=? AND used_at IS NULL').bind(lead.email),
    c.env.DB.prepare('INSERT INTO invitations(id, token_hash, lead_id, email, name, company_name, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), await digest(token), c.req.param('id'), lead.email, lead.name, company, expiresAt),
    c.env.DB.prepare("UPDATE sales_leads SET status='invited' WHERE id=?").bind(c.req.param('id')),
  ])
  // Fragment keeps the bearer token out of HTTP URLs, access logs and referrers.
  return c.json({ url: `${new URL(c.env.BETTER_AUTH_URL).origin}/invitacion#${token}`, expiresAt }, 201)
})
