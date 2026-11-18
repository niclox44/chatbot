import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../../components/auth/AuthLayout'
import PasswordField from '../../components/auth/PasswordField'
import { requestApi } from '../../lib/api'

export default function InvitationPage() {
  const [token] = useState(() => window.location.hash.slice(1))
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    if (data.get('password') !== data.get('confirm-password')) { setError('Las contraseñas no coinciden.'); return }
    setPending(true); setError('')
    try {
      await requestApi('/api/public/activate', { method: 'POST', body: JSON.stringify({ token, password: data.get('password') }) })
      window.history.replaceState(null, '', '/invitacion'); setDone(true)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo activar tu cuenta.') }
    finally { setPending(false) }
  }
  return <AuthLayout title={done ? 'Ya estás dentro.' : 'Bienvenido a Setter.'} description={done ? 'Tu cuenta está activada. Ya puedes acceder a tu espacio.' : 'Establece tu contraseña para aceptar la invitación del equipo.'} footer={<p><Link to="/login">Ir al acceso</Link></p>}>
    {done ? <Link className="auth-submit" to="/login">Iniciar sesión</Link> : !/^[a-f0-9]{64}$/.test(token) ? <p role="alert">Necesitas una invitación válida para activar tu cuenta. <Link to="/agendar">Agenda una llamada con el equipo.</Link></p> : <form className="auth-form" onSubmit={submit} aria-busy={pending}>
      <PasswordField name="password" label="Tu contraseña" autoComplete="new-password" minLength={8} maxLength={128} required disabled={pending} hint="Entre 8 y 128 caracteres." />
      <PasswordField name="confirm-password" label="Repite la contraseña" autoComplete="new-password" minLength={8} maxLength={128} required disabled={pending} />
      {error && <p className="auth-notice auth-notice--error" role="alert">{error}</p>}
      <button type="submit" className="auth-submit" disabled={pending}>{pending ? 'Activando…' : 'Activar mi cuenta'}</button>
    </form>}
  </AuthLayout>
}
