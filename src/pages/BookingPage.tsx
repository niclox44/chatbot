import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, Clock3, ExternalLink, ShieldCheck } from 'lucide-react'
import { requestApi } from '../lib/api'
import { businessQuestions, emptyAnswers, type BusinessAnswers } from '../lib/booking-fields'
import '../styles/booking.css'

type Draft = { name: string; email: string; phone: string; prefix: string; id: string; token: string; answers: BusinessAnswers; step: number; attribution: Record<string, string> }
const storageKey = 'setter:booking:v1'
function initialDraft(): Draft {
  const attribution = Object.fromEntries([...new URLSearchParams(window.location.search)].filter(([key]) => ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].includes(key)))
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
    if (saved && typeof saved.id === 'string' && typeof saved.token === 'string' && typeof saved.name === 'string' && typeof saved.email === 'string' && typeof saved.phone === 'string' && typeof saved.prefix === 'string' && saved.answers && [1, 2, 3].includes(saved.step)) return { ...saved, attribution: { ...saved.attribution, ...attribution }, answers: { ...emptyAnswers, ...saved.answers } }
  } catch { /* Storage is optional. */ }
  return { name: '', email: '', phone: '', prefix: '+34', id: '', token: '', answers: { ...emptyAnswers }, step: 1, attribution }
}
const prefixes = [['+34', 'España'], ['+52', 'México'], ['+54', 'Argentina'], ['+57', 'Colombia'], ['+56', 'Chile'], ['+51', 'Perú'], ['+1', 'EE. UU. / Canadá'], ['+58', 'Venezuela'], ['+593', 'Ecuador'], ['+598', 'Uruguay'], ['+595', 'Paraguay'], ['+591', 'Bolivia'], ['+507', 'Panamá'], ['+506', 'Costa Rica'], ['+502', 'Guatemala'], ['+503', 'El Salvador'], ['+504', 'Honduras'], ['+55', 'Brasil'], ['+351', 'Portugal'], ['+33', 'Francia'], ['+49', 'Alemania'], ['+39', 'Italia'], ['+44', 'Reino Unido']]

export default function BookingPage() {
  const [draft, setDraft] = useState<Draft>(initialDraft)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [calendar, setCalendar] = useState('')
  const [configLoading, setConfigLoading] = useState(true)
  const [configError, setConfigError] = useState(false)
  const [retry, setRetry] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify(draft)) } catch { /* In-memory form still works. */ } }, [draft])
  useEffect(() => {
    const controller = new AbortController()
    setConfigLoading(true); setConfigError(false)
    requestApi<{ calendarUrl: string }>('/api/public/config', { signal: controller.signal })
      .then(config => { if (!controller.signal.aborted) setCalendar(config.calendarUrl) })
      .catch(() => { if (!controller.signal.aborted) setConfigError(true) })
      .finally(() => { if (!controller.signal.aborted) setConfigLoading(false) })
    return () => controller.abort()
  }, [retry])
  useEffect(() => { heading.current?.focus(); window.scrollTo({ top: 0, behavior: 'instant' }) }, [draft.step])
  const update = (field: 'name' | 'email' | 'phone' | 'prefix', value: string) => setDraft(current => ({ ...current, [field]: value }))
  const answer = (field: keyof BusinessAnswers, value: string) => setDraft(current => ({ ...current, answers: { ...current.answers, [field]: value, ...(field === 'revenue' && value !== 'Menos de 3.000 €' ? { other_income: '' } : {}) } }))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setPending(true)
    const form = event.currentTarget
    try {
      if (draft.step === 1) {
        const result = await requestApi<{ id: string; token: string }>('/api/public/leads', { method: 'POST', body: JSON.stringify({ name: draft.name, email: draft.email, phone: draft.prefix + draft.phone.replace(/\D/g, '').replace(/^0+/, ''), id: draft.id || undefined, token: draft.token || undefined, attribution: draft.attribution, website: new FormData(form).get('website') }) })
        setDraft(current => ({ ...current, ...result, step: 2 }))
      } else {
        const result = await requestApi<{ calendarUrl: string }>(`/api/public/leads/${encodeURIComponent(draft.id)}/business`, { method: 'PUT', body: JSON.stringify({ token: draft.token, answers: draft.answers }) })
        setCalendar(result.calendarUrl); setConfigError(false)
        setDraft(current => ({ ...current, step: 3 }))
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se ha podido guardar. Vuelve a intentarlo.') }
    finally { setPending(false) }
  }

  function question(key: (typeof businessQuestions)[number]['key']) {
    const item = businessQuestions.find(item => item.key === key)!
    if (key === 'other_income' && draft.answers.revenue !== 'Menos de 3.000 €') return null
    return <fieldset className="booking-question" key={key}><legend>{item.label} <span>*</span></legend><div className={`booking-options ${item.options.length === 2 ? 'booking-options--pair' : ''}`}>{item.options.map(option => <label key={option} className={draft.answers[key] === option ? 'is-selected' : ''}><input type="radio" name={key} value={option} required checked={draft.answers[key] === option} onChange={() => answer(key, option)} /><span>{option}</span></label>)}</div></fieldset>
  }

  return <div className="booking-page">
    <header className="booking-header"><Link to="/" className="booking-brand">setter<span>.</span></Link><Link to="/login">Acceder <ArrowRight size={15} /></Link></header>
    <main className="booking-layout">
      <aside className="booking-intro"><span className="section-kicker">El siguiente paso</span><h1>Hablemos de<br /> tu <em>negocio.</em></h1><p>Cuéntanos cómo trabajas hoy. En la llamada veremos cómo Setter puede ayudarte a convertir conversaciones en oportunidades.</p><div className="booking-expectations"><span><Clock3 size={19} /> Una conversación de unos 30 minutos</span><span><CalendarDays size={19} /> Elige el momento que mejor te venga</span><span><ShieldCheck size={19} /> Sin compromiso</span></div><div className="booking-note"><span>01 — CONOCERNOS</span><p>Tu negocio tiene su propia forma de vender. Empecemos por entenderla.</p></div><Link className="booking-back-home" to="/"><ArrowLeft size={15} /> Volver a la web</Link></aside>
      <section className="booking-card" aria-label="Agenda tu llamada">
        <ol className="booking-progress">{['Contacto', 'Negocio', 'Reserva'].map((label, index) => <li key={label} className={draft.step === index + 1 ? 'is-current' : draft.step > index + 1 ? 'is-done' : ''} aria-current={draft.step === index + 1 ? 'step' : undefined}><span>{draft.step > index + 1 ? <Check size={15} /> : `0${index + 1}`}</span>{label}</li>)}</ol>
        <h2 tabIndex={-1} ref={heading}>{draft.step === 1 ? 'Primero, tus datos.' : draft.step === 2 ? 'Ahora, tu negocio.' : 'Elige cuándo hablamos.'}</h2>
        <p className="booking-card-description">{draft.step === 1 ? 'Así podremos ponernos en contacto contigo.' : draft.step === 2 ? 'Estas respuestas nos ayudan a preparar una llamada útil para ti.' : 'Tus respuestas ya están guardadas. Solo queda reservar tu llamada.'}</p>
        {draft.step < 3 ? <form onSubmit={submit} aria-busy={pending}>
          <fieldset className="booking-form-fields" disabled={pending}>
            {draft.step === 1 ? <>
              <label className="booking-field">Nombre completo <span>*</span><input name="name" autoComplete="name" required maxLength={120} value={draft.name} onChange={event => update('name', event.target.value)} placeholder="Tu nombre y apellidos" /></label>
              <label className="booking-field">Email <span>*</span><input name="email" type="email" autoComplete="email" required maxLength={254} value={draft.email} onChange={event => update('email', event.target.value)} placeholder="tu@empresa.com" /></label>
              <div className="booking-field"><label htmlFor="booking-phone">Teléfono <span>*</span></label><div className="booking-phone"><select aria-label="Prefijo internacional" value={draft.prefix} onChange={event => update('prefix', event.target.value)}>{prefixes.map(([prefix, country]) => <option key={prefix} value={prefix}>{country} {prefix}</option>)}</select><input id="booking-phone" name="phone" type="tel" autoComplete="tel-national" required maxLength={20} value={draft.phone} onChange={event => update('phone', event.target.value)} placeholder="600 000 000" /></div></div>
              <label className="booking-trap" aria-hidden="true">Deja este campo vacío<input name="website" tabIndex={-1} autoComplete="off" /></label>
              <p className="booking-privacy">Usaremos tus datos para gestionar tu solicitud y preparar la llamada.</p>
            </> : <>
              {question('business_type')}{question('setting')}
              <label className="booking-field">Instagram donde usarías Setter <span>*</span><input name="instagram" autoCapitalize="none" spellCheck={false} required maxLength={31} pattern="@?[a-zA-Z0-9._]{1,30}" title="Tu usuario de Instagram, sin la dirección web" value={draft.answers.instagram} onChange={event => answer('instagram', event.target.value)} placeholder="@tunegocio" /></label>
              {question('revenue')}{question('other_income')}{question('ai_need')}{question('daily_leads')}{question('confirmation')}
            </>}
          </fieldset>
          {error && <p className="booking-error" role="alert">{error}</p>}
          <button className="booking-submit" disabled={pending} type="submit">{pending ? 'Guardando…' : draft.step === 1 ? 'Continuar' : 'Continuar a la reserva'}<ArrowRight size={18} /></button>
          {draft.step === 2 && <button className="booking-back" type="button" disabled={pending} onClick={() => { setError(''); setDraft(current => ({ ...current, step: 1 })) }}><ArrowLeft size={15} /> Volver a mis datos</button>}
        </form> : <>
          {configLoading ? <p role="status">Cargando disponibilidad…</p> : configError ? <div className="booking-error" role="alert">No se pudo cargar la agenda. Tus respuestas están guardadas.<button className="booking-back" onClick={() => setRetry(value => value + 1)}>Reintentar</button></div> : calendar ? <div className="booking-calendar"><iframe src={calendar} title="Disponibilidad del equipo de Setter" referrerPolicy="no-referrer" /><a className="booking-calendar-link" href={calendar} target="_blank" rel="noreferrer">Abrir agenda en otra pestaña <ExternalLink size={15} /></a><p>La cita quedará reservada cuando recibas la confirmación de la agenda.</p></div> : <div className="booking-pending"><CheckCircle2 size={32} /><h3>Solicitud recibida</h3><p>La agenda online todavía no está disponible. Nuestro equipo te contactará para acordar un horario.</p><small>Aún no tienes una llamada reservada.</small></div>}
          <button className="booking-back" onClick={() => setDraft(current => ({ ...current, step: 2 }))}><ArrowLeft size={15} /> Revisar mis respuestas</button>
        </>}
      </section>
    </main>
    <footer className="booking-footer">Setter · Conversaciones con propósito.</footer>
  </div>
}
