import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Bot, Check, ChevronRight, CircleHelp, Download, ExternalLink, Gauge, Instagram, Link2, LogOut, Menu, MessageCircle, RefreshCw, Save, ShieldCheck, Sparkles, Users, X, Zap } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { requestApi } from '../../lib/api'
import { downloadSales, euros, salesMetrics } from '../../lib/workspace-data'
import { defaultConfig, channelLabels, stageLabels, type BrandConfig, type ConfigRecord, type Opportunity, type WorkspaceData } from '../../../shared/workspace'
import { Training, Playground, Automations } from './WorkspaceTraining'
import { Contacts } from './WorkspaceContacts'
import { Channels } from './WorkspaceChannels'
import { Inbox } from './WorkspaceInbox'
import '../../styles/workspace.css'

const navigation = [
  { id: '', label: 'Resumen', icon: Gauge, subtitle: 'Tus conversaciones, convertidas en resultados.' },
  { id: 'conversaciones', label: 'Conversaciones', icon: MessageCircle, subtitle: 'Instagram y WhatsApp, en un mismo lugar.' },
  { id: 'contactos', label: 'Contactos y ventas', icon: Users, subtitle: 'De la primera consulta a la próxima venta.' },
  { id: 'entrenamiento', label: 'Entrenar mi IA', icon: Bot, subtitle: 'Tu marca. Tu forma de hablar. Tu asistente.' },
  { id: 'automatizaciones', label: 'Automatizaciones', icon: Zap, subtitle: 'Define cómo quieres gestionar cada conversación.' },
  { id: 'canales', label: 'Canales', icon: Link2, subtitle: 'El punto de encuentro con tus clientes.' },
  { id: 'probar', label: 'Probar asistente', icon: Sparkles, subtitle: 'Ajusta, conversa y comprueba cómo responde tu IA.' },
]
export function Badge({ children, green = false }: { children: React.ReactNode; green?: boolean }) { return <span className={`ws-badge ${green ? 'is-green' : ''}`}><i />{children}</span> }
export function Empty({ icon: Icon = MessageCircle, title, description, action, onAction }: { icon?: typeof MessageCircle; title: string; description: string; action?: string; onAction?: () => void }) {
  return <div className="ws-empty"><span><Icon size={27} /></span><h3>{title}</h3><p>{description}</p>{action && <button className="ws-button primary" onClick={onAction}>{action}<ArrowRight size={16} /></button>}</div>
}

export default function ClientWorkspace({ goLanding }: { goLanding: () => void }) {
  const { user, profile, signOut } = useAuth(), location = useLocation(), navigate = useNavigate()
  const raw = location.pathname.replace(/^\/app\/?/, '').replace(/\/$/, '')
  const section = ({ inicio: '', asistente: 'entrenamiento', negocio: 'entrenamiento', integraciones: 'canales' } as Record<string, string>)[raw] ?? raw
  const page = navigation.find(item => item.id === section)
  const [data, setData] = useState<WorkspaceData | null>(null), [draft, setDraft] = useState<BrandConfig>(defaultConfig)
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [mobile, setMobile] = useState(false)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null), [signingOut, setSigningOut] = useState(false)
  const dirty = !!data && JSON.stringify(draft) !== JSON.stringify(data.config)
  const notify = (text: string, error = false) => setMessage({ text, error })
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    try { const result = await requestApi<WorkspaceData>('/api/client/workspace', { signal }); if (!signal?.aborted) { setData(result); setDraft(result.config); setMessage(null) } }
    catch (error) { if (!signal?.aborted) setMessage({ text: error instanceof Error ? error.message : 'No se ha podido cargar el espacio.', error: true }) }
    finally { if (!signal?.aborted) setLoading(false) }
  }, [])
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort() }, [load])
  useEffect(() => {
    if (!dirty) return
    const prevent = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', prevent); return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty])
  function go(id: string) { navigate(`/app${id ? '/' + id : ''}`); setMobile(false) }
  function leave(action: () => void) { if (!dirty || window.confirm('Tienes cambios sin guardar. ¿Quieres salir sin guardarlos?')) action() }
  async function save() {
    setSaving(true); setMessage(null)
    try {
      const result = await requestApi<ConfigRecord>('/api/client/config', { method: 'PUT', body: JSON.stringify({ config: draft, version: data?.version }) })
      setData(current => current ? { ...current, ...result } : current); setDraft(result.config); notify('Configuración guardada. Ya puedes probar tu asistente.')
    } catch (error) { notify(error instanceof Error ? error.message : 'No se ha podido guardar.', true) }
    finally { setSaving(false) }
  }
  async function logout() {
    setSigningOut(true)
    try { await signOut() } catch (error) { notify(error instanceof Error ? error.message : 'No se ha podido cerrar la sesión.', true) }
    finally { setSigningOut(false) }
  }
  useEffect(() => {
    if (!mobile) return
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setMobile(false) }
    window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close)
  }, [mobile])
  const complete = data ? [data.config.brandName && data.config.description, data.config.products, data.config.faqs.length, data.config.example].filter(Boolean).length : 0
  const initials = (profile?.company_name || 'Mi negocio').slice(0, 2).toUpperCase()
  const patchOpportunity = (opportunity: Opportunity) => setData(current => current ? { ...current, opportunities: [opportunity, ...current.opportunities.filter(o => o.id !== opportunity.id)] } : current)
  return <div className="workspace">
    {mobile && <button className="ws-backdrop" aria-label="Cerrar navegación" onClick={() => setMobile(false)} />}
    <aside className={`ws-sidebar ${mobile ? 'is-open' : ''}`}>
      <button className="ws-brand" onClick={() => go('')} aria-label="Setter, resumen"><span className="brand-mark"><span /><span /></span>setter<i>.</i></button>
      <div className="ws-company"><span>{initials}</span><div><small>ESPACIO DE TRABAJO</small><strong>{profile?.company_name || 'Mi negocio'}</strong></div><ShieldCheck size={17} /></div>
      <small className="ws-nav-label">TU NEGOCIO</small>
      <nav aria-label="Panel de cliente">{navigation.map((item, i) => <button key={item.id} className={`${section === item.id ? 'active' : ''} ${i === 3 ? 'ws-nav-divider' : ''}`} aria-current={section === item.id ? 'page' : undefined} onClick={() => go(item.id)}><item.icon size={19} /><span>{item.label}</span>{item.id === 'entrenamiento' && <b>IA</b>}</button>)}</nav>
      <div className="ws-sidebar-tip"><Sparkles size={19} /><strong>Una IA que suena a ti.</strong><p>Enséñale qué hace especial a tu marca.</p><button onClick={() => go('entrenamiento')}>Personalizar mi asistente <ArrowRight size={15} /></button></div>
      <div className="ws-sidebar-footer"><button onClick={() => leave(goLanding)}><ExternalLink size={17} />Ver web pública</button><div className="ws-user"><span>{user?.name.slice(0, 1)}</span><div><strong>{user?.name}</strong><small>Cuenta de cliente</small></div><button title="Cerrar sesión" aria-label="Cerrar sesión" disabled={signingOut} onClick={() => leave(() => void logout())}><LogOut size={17} /></button></div></div>
    </aside>
    <main className="ws-main" inert={mobile}>
      <header className="ws-topbar"><div className="ws-breadcrumb"><button className="ws-mobile-toggle" aria-label="Abrir navegación" onClick={() => setMobile(true)}><Menu size={22} /></button><span>Mi espacio</span><ChevronRight size={14} /><strong>{page?.label ?? 'Página no encontrada'}</strong></div><div className="ws-topbar-right"><span className="ws-private"><ShieldCheck size={15} />Espacio privado</span><button className="ws-icon" title="Actualizar datos" aria-label="Actualizar datos" disabled={loading || saving} onClick={() => leave(() => void load())}><RefreshCw size={17} /></button><span className="ws-user-dot">{user?.name.slice(0, 1)}</span></div></header>
      <div className="ws-content">
        <div className="ws-page-title"><div><span className="ws-eyebrow">TU CENTRO DE OPERACIONES</span><h1>{section === '' ? `Hola, ${user?.name.split(' ')[0] || 'de nuevo'} 👋` : page?.label ?? 'Página no encontrada'}</h1><p>{page?.subtitle}</p></div>{['entrenamiento', 'automatizaciones'].includes(section) && data && <button className="ws-button primary" onClick={() => void save()} disabled={saving || !dirty}><Save size={16} />{saving ? 'Guardando…' : dirty ? 'Guardar cambios' : data.savedAt ? 'Todo guardado' : 'Sin cambios'}</button>}</div>
        {message && <div className={`ws-notice ${message.error ? 'error' : 'success'}`} role={message.error ? 'alert' : 'status'}><span>{message.text}</span><button aria-label="Cerrar aviso" onClick={() => setMessage(null)}><X size={16} /></button></div>}
        {loading ? <div className="ws-loading" role="status"><RefreshCw size={24} />Cargando tu espacio…</div> : !data ? <Empty title="No hemos podido cargar tu espacio" description="Comprueba la conexión y vuelve a intentarlo." action="Reintentar" onAction={() => void load()} /> : <>
          {section === '' && <Overview data={data} complete={complete} go={go} />}
          {section === 'entrenamiento' && <Training config={draft} onChange={setDraft} saving={saving} savedAt={data.savedAt} dirty={dirty} go={go} />}
          {section === 'automatizaciones' && <Automations config={draft} onChange={setDraft} saving={saving} />}
          {section === 'contactos' && <Contacts opportunities={data.opportunities} onSave={patchOpportunity} onDelete={id => setData(current => current ? { ...current, opportunities: current.opportunities.filter(o => o.id !== id) } : current)} />}
          {section === 'canales' && <Channels onChange={(channel, connected) => setData(current => current ? { ...current, channels: { ...current.channels, [channel]: connected } } : current)} />}
          {section === 'conversaciones' && <Inbox go={go} />}
          {section === 'probar' && <Playground config={data.config} available={data.aiAvailable} dirty={dirty} go={go} />}
          {!page && <Empty title="Esta sección no existe" description="Vuelve al resumen para continuar." action="Ir al resumen" onAction={() => go('')} />}
        </>}
        <footer className="ws-page-footer"><span>setter<span className="orange">.</span> <span>Menos tareas. Más conversaciones que importan.</span></span><span><ShieldCheck size={13} />Datos separados por cuenta</span></footer>
      </div>
    </main>
  </div>
}

function Overview({ data, complete, go }: { data: WorkspaceData; complete: number; go: (id: string) => void }) {
  const location = useLocation()
  const params = Number(new URLSearchParams(location.search).get('dias')) || 30
  const days = [7, 30, 90].includes(params) ? params : 30
  const navigate = useNavigate(), metrics = salesMetrics(data.opportunities, days)
  const max = Math.max(1, ...metrics.buckets.map(b => b.total))
  const open = data.opportunities.filter(o => !['won', 'lost'].includes(o.stage))
  const cards = [
    { title: 'Ingresos registrados', value: euros(metrics.revenue), detail: 'Importe de ventas ganadas', icon: Gauge, color: 'mint' },
    { title: 'Ventas ganadas', value: metrics.won.length, detail: 'Cerradas en este periodo', icon: Check, color: 'orange' },
    { title: 'Tasa de cierre', value: metrics.conversion === null ? '—' : `${metrics.conversion}%`, detail: 'Ganadas / oportunidades cerradas', icon: Zap, color: 'lilac' },
    { title: 'Ticket medio', value: euros(metrics.ticket), detail: 'Importe medio por venta ganada', icon: Users, color: 'blue' },
  ]
  return <>
    <section className="ws-welcome"><div><Badge green>Tu espacio está listo</Badge><h2>Tu próxima venta empieza <br />con una buena conversación.</h2><p>Dale contexto a tu IA y prepara tus canales. <br />Setter se adapta a la forma de trabajar de tu marca.</p><button className="ws-button light" onClick={() => go(complete < 4 ? 'entrenamiento' : 'probar')}>{complete < 4 ? 'Preparar mi asistente' : 'Probar mi asistente'}<ArrowRight size={16} /></button></div><div className="ws-setup"><span>PON TU ASISTENTE EN MARCHA <b>{complete}/4</b></span><div className="ws-progress"><i style={{ width: `${complete * 25}%` }} /></div>{[{ label: 'Cuéntale cómo es tu marca', ready: !!(data.config.brandName && data.config.description) }, { label: 'Añade productos y precios', ready: !!data.config.products }, { label: 'Resuelve preguntas frecuentes', ready: !!data.config.faqs.length }, { label: 'Dale un ejemplo de tu voz', ready: !!data.config.example }].map((step, i) => <button key={step.label} onClick={() => go('entrenamiento')}><span className={step.ready ? 'done' : ''}>{step.ready ? <Check size={12} /> : i + 1}</span>{step.label}<ChevronRight size={13} /></button>)}</div></section>
    <div className="ws-section-heading"><div><h2>El pulso de tu negocio</h2><p>Ventas registradas en tu espacio · fechas en UTC</p></div><div className="ws-inline"><select aria-label="Periodo de las métricas" value={days} onChange={e => { const value = Number(e.target.value); navigate(`/app?dias=${value}`, { replace: true }) }}><option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option><option value={90}>Últimos 90 días</option></select><button className="ws-button" disabled={!metrics.closed.length} onClick={() => downloadSales(metrics.closed)}><Download size={15} />Exportar</button></div></div>
    <div className="ws-metrics">{cards.map(card => <article className="ws-card ws-metric" key={card.title}><div><span>{card.title}</span><i className={card.color}><card.icon size={18} /></i></div><strong>{card.value}</strong><small>{card.detail}</small></article>)}</div>
    <div className="ws-overview-grid"><section className="ws-card ws-revenue"><div className="ws-card-heading"><div><h3>Evolución de ingresos</h3><p>Ventas ganadas por fecha de cierre</p></div><span className="ws-chart-key"><i />Ingresos (€)</span></div><div className="ws-bar-chart" role="img" aria-label={`Ingresos del periodo: ${euros(metrics.revenue)}. ${metrics.buckets.map(b => `${b.label} a ${b.end}: ${euros(b.total)}`).join('. ')}`}>{metrics.buckets.map(bucket => <div className="ws-bar-column" key={bucket.label}><small>{euros(bucket.total)}</small><div className="ws-bar-track"><i style={{ height: bucket.total ? `${Math.max(2, bucket.total / max * 100)}%` : '0%' }} /></div><span>{bucket.label}</span></div>)}</div>{!metrics.won.length && <p className="ws-chart-caption">Cuando registres tu primera venta ganada, aparecerá aquí.</p>}</section><section className="ws-card ws-channel-summary"><div className="ws-card-heading"><div><h3>Ventas por canal</h3><p>El origen de tus resultados</p></div></div>{(['instagram', 'whatsapp', 'manual'] as const).map(channel => { const sales = metrics.won.filter(o => o.channel === channel), amount = sales.reduce((sum, o) => sum + o.valueCents, 0); return <div className="ws-channel-row" key={channel}><span className={`ws-channel-icon ${channel}`}>{channel === 'instagram' ? <Instagram size={20} /> : channel === 'whatsapp' ? <MessageCircle size={20} /> : <Users size={20} />}</span><div><strong>{channelLabels[channel]}</strong><small>{sales.length} ventas</small></div><b>{euros(amount)}</b></div> })}<p>Origen indicado en cada contacto. No implica atribución automática a la IA.</p></section></div>
    <div className="ws-overview-grid"><section className="ws-card"><div className="ws-card-heading"><div><h3>Oportunidades abiertas</h3><p>{open.length} contactos · {euros(open.reduce((s, o) => s + o.valueCents, 0))} de valor potencial actual</p></div><button className="ws-text-button" onClick={() => go('contactos')}>Ver contactos <ArrowRight size={15} /></button></div>{open.length ? <div className="ws-recent-list">{open.slice(0, 4).map(o => <button key={o.id} onClick={() => go('contactos')}><span className="ws-contact-avatar">{o.name.slice(0, 2).toUpperCase()}</span><span><strong>{o.name}</strong><small>{channelLabels[o.channel]}</small></span><span className="ws-stage">{stageLabels[o.stage]}</span><b>{euros(o.valueCents)}</b></button>)}</div> : <Empty icon={Users} title="Aquí empiezan tus oportunidades" description="Añade tu primer contacto y sigue el progreso de cada venta." action="Añadir un contacto" onAction={() => go('contactos')} />}</section><section className="ws-card ws-health"><div className="ws-card-heading"><div><h3>Estado del asistente</h3><p>Todo a la vista, siempre</p></div><Bot size={22} /></div><div><span>Contexto de marca</span><Badge green={!!data.savedAt}>{data.savedAt ? 'Guardado' : 'Por configurar'}</Badge></div><div><span>Instagram</span><Badge green={data.channels.instagram}>{data.channels.instagram ? 'Webhook verificado' : 'Sin conectar'}</Badge></div><div><span>WhatsApp</span><Badge green={data.channels.whatsapp}>{data.channels.whatsapp ? 'Webhook verificado' : 'Sin conectar'}</Badge></div><div><span>Modo de respuesta</span><Badge>{data.config.automation.mode === 'auto' ? 'Automático en canales conectados' : 'Copiloto'}</Badge></div><button className="ws-button" onClick={() => go('canales')}>Gestionar canales <ArrowRight size={15} /></button></section></div>
  </>
}

