import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react'
import { requestApi } from '../../lib/api'
import { businessQuestions, leadStatuses, type SalesLead } from '../../lib/booking-fields'
import '../../styles/booking.css'

export default function SalesPage() {
  const [leads, setLeads] = useState<SalesLead[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [invitation, setInvitation] = useState('')
  const [reload, setReload] = useState(0)
  const [filter, setFilter] = useState('')
  const selected = leads.find(lead => lead.id === selectedId)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError('')
    requestApi<{ leads: SalesLead[] }>('/api/admin/sales/leads', { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setLeads(result.leads) })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [reload])
  async function changeStatus(status: string) {
    if (!selected) return
    setPending(true); setError('')
    try {
      await requestApi(`/api/admin/sales/leads/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      setReload(current => current + 1)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar el estado.') }
    finally { setPending(false) }
  }
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    const company = new FormData(event.currentTarget).get('company_name')
    setPending(true); setError(''); setInvitation('')
    try {
      const result = await requestApi<{ url: string }>(`/api/admin/sales/leads/${selected.id}/invite`, { method: 'POST', body: JSON.stringify({ company_name: company }) })
      setInvitation(result.url); setReload(current => current + 1)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo crear la invitación.') }
    finally { setPending(false) }
  }
  const visible = leads.filter(lead => `${lead.name} ${lead.email} ${lead.phone}`.toLowerCase().includes(filter.toLowerCase()))
  return <div className="sales-page">
    <header className="booking-header"><Link className="booking-brand" to="/">setter<span>.</span></Link><Link to="/admin"><ArrowLeft size={16} /> Clientes</Link></header>
    <main className="sales-main"><div className="sales-heading"><div><span className="section-kicker">Administración</span><h1>De contacto a cliente.</h1><p>Consulta las respuestas, confirma las llamadas y da acceso por invitación.</p></div><button className="booking-back" disabled={loading || pending} onClick={() => setReload(current => current + 1)}><RefreshCw size={16} /> Actualizar</button></div>
      {error && <p className="booking-error" role="alert">{error}</p>}
      <div className="sales-grid"><section className="sales-list" aria-label="Solicitudes recibidas"><label className="booking-field">Buscar solicitud<input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Nombre, email o teléfono" /></label><p className="sales-list-count">Últimas {leads.length} solicitudes · Máximo 500</p>
        {loading ? <p role="status">Cargando solicitudes…</p> : visible.length === 0 ? <p>{error ? 'No se pudo cargar el listado. Pulsa Actualizar para reintentar.' : 'Todavía no hay solicitudes que mostrar.'}</p> : visible.map(lead => <button className={`sales-lead ${selectedId === lead.id ? 'is-selected' : ''}`} key={lead.id} disabled={pending} onClick={() => { setSelectedId(lead.id); setInvitation(''); setError('') }}><span><strong>{lead.name}</strong><small>{lead.email}</small><span className="sales-status">{leadStatuses[lead.status]}</span></span><ArrowRight size={16} /></button>)}
      </section><section className="sales-detail" aria-label="Detalle de la solicitud">{selected ? <>
        <span className="sales-status">{leadStatuses[selected.status]}</span><h2>{selected.name}</h2><div className="sales-contact"><a href={`mailto:${selected.email}`}>{selected.email}</a><a href={`tel:${selected.phone}`}>{selected.phone}</a><small>{new Date(selected.created_at).toLocaleString('es')}</small></div>
        {selected.answers ? <dl className="sales-answers"><div><dt>Instagram</dt><dd>{selected.answers.instagram}</dd></div>{businessQuestions.filter(question => selected.answers?.[question.key]).map(question => <div key={question.key}><dt>{question.label}</dt><dd>{selected.answers?.[question.key]}</dd></div>)}</dl> : <p>Este contacto aún no ha completado la información de su negocio.</p>}
        {Object.keys(selected.attribution).length > 0 && <details><summary>Origen de la solicitud</summary><dl className="sales-answers">{Object.entries(selected.attribution).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl></details>}
        {selected.answers && selected.status !== 'invited' && <label className="booking-field">Estado de la llamada<select value={selected.status} disabled={pending} onChange={event => void changeStatus(event.target.value)}><option value="qualified">Pendiente de reserva</option><option value="booked">Llamada reservada</option><option value="completed">Llamada realizada</option></select><small>Confirma la reserva en tu agenda antes de marcarla aquí.</small></label>}
        {['completed', 'invited'].includes(selected.status) && <form className="sales-invite" key={selected.id} onSubmit={invite}><h3>Dar acceso al cliente</h3><p>Genera un enlace válido durante 72 horas y compártelo con el cliente. Un nuevo enlace sustituye a los anteriores.</p><label className="booking-field">Nombre de la empresa<input name="company_name" autoComplete="organization" required maxLength={120} disabled={pending} /></label><button className="booking-submit" disabled={pending}>{pending ? 'Creando…' : 'Crear invitación'}<ArrowRight size={16} /></button></form>}
        {invitation && <div className="sales-invitation" role="status"><strong>Invitación creada</strong><p>Este enlace no se ha enviado por email. Cópialo y compártelo con el cliente.</p><input aria-label="Enlace de invitación" readOnly value={invitation} onFocus={event => event.currentTarget.select()} /><button className="booking-back" onClick={() => { void navigator.clipboard.writeText(invitation).catch(() => setError('Selecciona y copia el enlace manualmente.')) }}>Copiar enlace</button></div>}
      </> : <div className="sales-no-selection"><h2>Conoce a tu próximo cliente.</h2><p>Selecciona una solicitud para consultar su negocio y gestionar el siguiente paso.</p></div>}</section></div>
    </main>
  </div>
}
