import { useCallback, useEffect, useRef, useState } from 'react'
import { RefreshCw, Send } from 'lucide-react'
import { channelLabels } from '../../../shared/workspace'
import type { Conversation, InboxMessage, ReplyStatus } from '../../../shared/integrations'
import { requestApi } from '../../lib/api'
import { Badge, Empty } from './ClientWorkspace'

const statusLabels: Record<ReplyStatus, string> = { queued: 'Pendiente de IA', generating: 'Claude está preparando una respuesta', draft: 'Borrador · pendiente de revisión', human: 'Necesita atención humana', sending: 'Enviando…', accepted: 'Aceptado por Meta', failed: 'Error · puedes responder manualmente', uncertain: 'Envío sin confirmar · revisa el canal', skipped: 'Continuado en un mensaje posterior' }
export function Inbox({ go }: { go: (id: string) => void }) {
  const [conversations, setConversations] = useState<Conversation[]>([]), [messages, setMessages] = useState<InboxMessage[]>([])
  const [selected, setSelected] = useState(''), [filter, setFilter] = useState('all'), [error, setError] = useState(''), [loading, setLoading] = useState(true)
  const [text, setText] = useState(''), [busy, setBusy] = useState(false)
  const selection = useRef(selected)
  selection.current = selected
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const [list, history] = await Promise.all([requestApi<Conversation[]>('/api/client/conversations', { signal }), selected ? requestApi<InboxMessage[]>(`/api/client/conversations/${selected}`, { signal }) : Promise.resolve([])])
      if (signal?.aborted || selection.current !== selected) return
      setConversations(list); setMessages(history); setError(''); setLoading(false)
    } catch (cause) { if (!signal?.aborted && selection.current === selected) { setError(cause instanceof Error ? cause.message : 'No se pudo cargar la bandeja.'); setLoading(false) } }
  }, [selected])
  useEffect(() => {
    const controller = new AbortController(); void refresh(controller.signal)
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(controller.signal) }, 5000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [refresh])
  const conversation = conversations.find(row => row.id === selected), latest = messages.at(-1)
  const expired = !conversation || Date.now() - conversation.lastInbound >= 86400000
  const locked = !latest || ['sending', 'accepted', 'uncertain'].includes(latest.status)
  async function pause() {
    if (!conversation) return
    setBusy(true)
    try { await requestApi(`/api/client/conversations/${selected}`, { method: 'PATCH', body: JSON.stringify({ paused: !conversation.paused }) }); await refresh() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo cambiar el estado.') }
    finally { setBusy(false) }
  }
  async function send(event: React.FormEvent) {
    event.preventDefault()
    if (!latest || !text.trim()) return
    setBusy(true); setError('')
    try { await requestApi(`/api/client/conversations/${selected}/reply`, { method: 'POST', body: JSON.stringify({ messageId: latest.id, text: text.trim() }) }); setText(''); await refresh() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo enviar.') }
    finally { setBusy(false) }
  }
  return <section className="ws-card ws-inbox">
    <div className="ws-inbox-toolbar"><div className="ws-tabs" role="group" aria-label="Filtrar canal">{(['all', 'instagram', 'whatsapp'] as const).map(channel => <button key={channel} aria-pressed={filter === channel} className={filter === channel ? 'active' : ''} onClick={() => { setFilter(channel); setSelected(''); setMessages([]); setText('') }}>{channel === 'all' ? 'Todos' : channelLabels[channel]}</button>)}</div><button className="ws-button" onClick={() => void refresh()}><RefreshCw size={15} />Actualizar</button></div>
    {error && <div className="ws-notice error" role="alert">{error}</div>}
    {loading ? <p role="status">Cargando conversaciones…</p> : !conversations.length ? <Empty title="Tu bandeja está lista" description="Conecta un canal y recibe el primer mensaje de un cliente para empezar." action="Conectar canales" onAction={() => go('canales')} /> : <div className="ws-live-inbox">
      <aside className="ws-conversation-list" aria-label="Conversaciones">{conversations.filter(row => filter === 'all' || row.channel === filter).map(row => <button key={row.id} disabled={busy} aria-pressed={selected === row.id} className={selected === row.id ? 'active' : ''} onClick={() => { setSelected(row.id); setMessages([]); setText('') }}><strong>{row.peer}</strong><small>{channelLabels[row.channel]} · {row.paused ? 'Atención humana' : 'IA disponible'}</small><span>{row.lastText}</span></button>)}</aside>
      {!conversation ? <Empty title="Selecciona una conversación" description="Revisa los mensajes y prepara tu respuesta." /> : <div className="ws-live-thread">
        <header><div><strong>{conversation.peer}</strong><Badge green={!conversation.paused}>{conversation.paused ? 'IA pausada' : 'IA habilitada'}</Badge></div><button className="ws-button" disabled={busy} onClick={() => void pause()}>{conversation.paused ? 'Reanudar IA en próximos mensajes' : 'Tomar el control'}</button></header>
        <div className="ws-live-messages" aria-live="polite">{messages.map(message => <article key={message.id}>
          <div className="ws-test-message user"><small>Cliente · {new Date(message.receivedAt).toLocaleString('es-ES')}</small><p>{message.text}</p></div>
          {message.reply && <div className="ws-test-message assistant"><small>{message.status === 'accepted' ? 'Respuesta enviada' : 'Propuesta de respuesta'}</small><p>{message.reply}</p></div>}
          <small className="ws-reply-status">{statusLabels[message.status]}</small>{message.error && <p className="ws-notice error">{message.error}</p>}
        </article>)}</div>
        {latest?.reply && !locked && <button className="ws-button" disabled={busy} onClick={() => setText(latest.reply ?? '')}>Editar propuesta de Claude</button>}
        <form className="ws-live-composer" onSubmit={event => void send(event)}><label className="ws-field"><span>Tu respuesta</span><textarea rows={3} maxLength={2000} value={text} onChange={e => setText(e.target.value)} disabled={busy || expired || locked} placeholder={expired ? 'La ventana de respuesta de 24 horas ha terminado.' : locked ? 'Espera un nuevo mensaje o comprueba el estado del envío.' : 'Escribe o edita la propuesta antes de enviarla…'} /></label><button className="ws-button primary" disabled={busy || expired || locked || !text.trim()}><Send size={16} />{busy ? 'Procesando…' : 'Enviar respuesta'}</button></form>
        <p className="ws-test-footnote">Enviar manualmente pausa la IA. «Aceptado por Meta» no confirma la entrega al destinatario. Se muestran los últimos 50 mensajes de cada una de las 100 conversaciones más recientes.</p>
      </div>}
    </div>}
  </section>
}
