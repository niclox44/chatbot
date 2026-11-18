import { useEffect, useState } from 'react'
import { Instagram, MessageCircle, RefreshCw, ShieldCheck } from 'lucide-react'
import { channelLabels } from '../../../shared/workspace'
import type { Integration, IntegrationSetup, MetaChannel } from '../../../shared/integrations'
import { requestApi } from '../../lib/api'
import { Badge } from './ClientWorkspace'

export function Channels({ onChange }: { onChange: (channel: MetaChannel, connected: boolean) => void }) {
  const [setup, setSetup] = useState<IntegrationSetup | null>(null), [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    requestApi<IntegrationSetup>('/api/client/integrations', { signal: controller.signal }).then(setSetup).catch(cause => { if (!controller.signal.aborted) setError(cause.message) })
    return () => controller.abort()
  }, [])
  async function refresh() {
    try {
      const result = await requestApi<IntegrationSetup>('/api/client/integrations'); setSetup(result); setError('')
      for (const channel of ['instagram', 'whatsapp'] as const) onChange(channel, Boolean(result.integrations.find(row => row.channel === channel)?.verifiedAt))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar.') }
  }
  return <>
    <div className="ws-notice"><ShieldCheck size={18} /><span>Conecta tus cuentas con las credenciales de tu aplicación de Meta. Después, configura el webhook que aparece al guardar para recibir mensajes.</span></div>
    {error && <div className="ws-notice error" role="alert">{error}</div>}
    {!setup ? <p role="status">{error ? 'No se ha cargado la configuración.' : 'Cargando canales…'} <button className="ws-button" onClick={() => void refresh()}>Reintentar</button></p> : <>
      <div className="ws-card ws-provider-summary"><div><strong>Claude Sonnet 4.6</strong><p>Tu entrenamiento se aplica a ambos canales y al chat de prueba.</p><small>Modelo configurado: {setup.aiModel}</small></div><Badge green={setup.aiAvailable}>{setup.aiAvailable ? 'Clave de Claude configurada' : 'Falta la clave de Claude'}</Badge></div>
      {!setup.available && <div className="ws-notice" role="status">Falta configurar la clave de cifrado de integraciones en el servidor. Pide al administrador que complete la configuración.</div>}
      <div className="ws-channel-cards">{(['instagram', 'whatsapp'] as const).map(channel => <ChannelForm key={channel} channel={channel} integration={setup.integrations.find(row => row.channel === channel)} available={setup.available} onSaved={() => void refresh()} />)}</div>
      <button className="ws-button" onClick={() => void refresh()}><RefreshCw size={16} />Comprobar estado del webhook</button>
    </>}
  </>
}

function ChannelForm({ channel, integration, available, onSaved }: { channel: MetaChannel; integration?: Integration; available: boolean; onSaved: () => void }) {
  const [externalId, setExternalId] = useState(integration?.externalId ?? ''), [accessToken, setAccessToken] = useState(''), [appSecret, setAppSecret] = useState('')
  const [verifyToken, setVerifyToken] = useState(() => crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', ''))
  const [savedToken, setSavedToken] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [editing, setEditing] = useState(!integration)
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await requestApi<Integration>(`/api/client/integrations/${channel}`, { method: 'PUT', body: JSON.stringify({ externalId: externalId.trim(), accessToken: accessToken.trim(), appSecret: appSecret.trim(), verifyToken: verifyToken.trim(), version: integration?.version ?? 0 }) })
      setSavedToken(verifyToken.trim()); setAccessToken(''); setAppSecret(''); setEditing(false); onSaved()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo conectar el canal.') }
    finally { setBusy(false) }
  }
  async function disconnect() {
    if (!integration || !window.confirm(`¿Desconectar ${channelLabels[channel]}? Se detendrán las respuestas y se conservará el historial.`)) return
    setBusy(true); setError('')
    try {
      await requestApi(`/api/client/integrations/${channel}`, { method: 'DELETE', body: JSON.stringify({ version: integration.version }) })
      setExternalId(''); setSavedToken(''); setEditing(true); onSaved()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo desconectar.') }
    finally { setBusy(false) }
  }
  return <section className="ws-card ws-channel-detail">
    <div><span className={`ws-channel-icon ${channel}`}>{channel === 'instagram' ? <Instagram size={28} /> : <MessageCircle size={28} />}</span><Badge green={Boolean(integration?.verifiedAt)}>{integration?.verifiedAt ? 'Webhook verificado' : integration ? 'Falta verificar webhook' : 'Sin conectar'}</Badge></div>
    <h2>{channelLabels[channel]}</h2><p>{channel === 'instagram' ? 'Mensajes directos de una cuenta profesional con Instagram Login.' : 'Mensajes de un número registrado en WhatsApp Business Cloud API.'}</p>
    {error && <div className="ws-notice error" role="alert">{error}</div>}
    {integration && <div className="ws-connection-info">
      <strong>{integration.label}</strong><small>ID: {integration.externalId}</small>
      <label className="ws-field"><span>URL del webhook para Meta</span><input readOnly value={integration.webhookUrl} onFocus={e => e.target.select()} /></label>
      {savedToken ? <label className="ws-field"><span>Token de verificación · cópialo en Meta</span><input readOnly value={savedToken} onFocus={e => e.target.select()} /></label> : <p>Usa el token de verificación que introdujiste al guardar. Si no lo conservas, actualiza las credenciales con uno nuevo.</p>}
      <small>{integration.receivedAt ? `Último mensaje recibido: ${new Date(integration.receivedAt).toLocaleString('es-ES')}` : 'Todavía no se han recibido mensajes. Envía uno desde otra cuenta después de suscribir el webhook.'}</small>
      <div className="ws-inline"><button className="ws-button" disabled={busy} onClick={() => setEditing(!editing)}>{editing ? 'Cerrar formulario' : 'Actualizar credenciales'}</button><button className="ws-button" disabled={busy} onClick={() => void disconnect()}>Desconectar</button></div>
    </div>}
    {editing && <form onSubmit={event => void save(event)}><fieldset className="ws-editor" disabled={busy || !available}>
      <label className="ws-field"><span>{channel === 'instagram' ? 'Instagram User ID' : 'Phone Number ID (no es el número de teléfono)'}</span><input required inputMode="numeric" pattern="[0-9]{1,40}" value={externalId} readOnly={Boolean(integration)} onChange={e => setExternalId(e.target.value)} /></label>
      <label className="ws-field"><span>Token de acceso de Meta</span><input type="password" autoComplete="new-password" required maxLength={4096} value={accessToken} onChange={e => setAccessToken(e.target.value)} /></label>
      <label className="ws-field"><span>App Secret de la aplicación</span><input type="password" autoComplete="new-password" required maxLength={32} value={appSecret} onChange={e => setAppSecret(e.target.value)} /></label>
      <label className="ws-field"><span>Token de verificación del webhook</span><input required minLength={24} maxLength={128} value={verifyToken} onChange={e => setVerifyToken(e.target.value)} /><small>Elige o conserva este valor y cópialo en la configuración del webhook de Meta.</small></label>
      <button className="ws-button primary" disabled={busy || !available}>{busy ? 'Verificando con Meta…' : 'Verificar cuenta y guardar'}</button>
    </fieldset></form>}
    <details><summary>Pasos y permisos necesarios</summary>
      <p>1. Prepara una aplicación de Meta para esta conexión y genera un token de acceso de la cuenta.</p>
      <p>{channel === 'instagram' ? '2. Usa Instagram API con Instagram Login y permisos instagram_business_basic e instagram_business_manage_messages. El ID debe ser el user_id devuelto por /me.' : '2. Registra tu número en Cloud API y concede whatsapp_business_messaging y whatsapp_business_management al token. Usa el Phone Number ID de Meta.'}</p>
      <p>3. Guarda las credenciales aquí. En Meta, copia la URL y el token de verificación, verifica el webhook y selecciona el campo messages.</p>
      <p>{channel === 'instagram' ? '4. Suscribe tu cuenta mediante POST /me/subscribed_apps con subscribed_fields=messages en graph.instagram.com.' : '4. Suscribe la aplicación a tu WhatsApp Business Account mediante POST /WABA_ID/subscribed_apps en graph.facebook.com.'}</p>
      <p>5. Envía un mensaje desde otra cuenta y comprueba la bandeja. Para cuentas ajenas a los roles de prueba, completa los permisos y la revisión exigidos por Meta. Los tokens caducados se sustituyen aquí.</p>
      <p>Esta conexión usa un webhook propio. No sustituyas el webhook de una aplicación que ya atiende otra conexión. Al desconectar, se borran las credenciales de Setter; puedes revocar también el token en Meta.</p>
      <a href={channel === 'instagram' ? 'https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api' : 'https://developers.facebook.com/docs/whatsapp/cloud-api/get-started'} target="_blank" rel="noreferrer">Abrir documentación oficial</a>
    </details>
  </section>
}
