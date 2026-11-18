import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { authClient, authErrorMessage, connectionErrorMessage } from '../lib/auth-client'
import type { AuthIdentity, MeResponse, UserProfile } from '../types/auth'

type SignInInput = { email: string; password: string }

type AuthContextValue = {
  user: AuthIdentity | null
  profile: UserProfile | null
  loading: boolean
  error: string | null
  suspended: boolean
  sessionExpired: boolean
  refresh: () => Promise<MeResponse | null>
  signIn: (input: SignInInput) => Promise<MeResponse | null>
  signOut: () => Promise<void>
}

type SessionState = Pick<AuthContextValue, 'user' | 'profile' | 'loading' | 'error' | 'suspended' | 'sessionExpired'>

const emptySession: SessionState = {
  user: null,
  profile: null,
  loading: true,
  error: null,
  suspended: false,
  sessionExpired: false,
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>(emptySession)
  const requestId = useRef(0)
  const authenticated = useRef(false)

  const refresh = useCallback(async () => {
    const currentRequest = ++requestId.current
    // Revalidate in the background after returning to the tab so form input and
    // the current view stay mounted. Initial checks and error retries still block.
    setState((previous) => ({ ...previous, loading: previous.loading || previous.error !== null, error: null }))

    try {
      // The public session probe returns 200/null for visitors. Only request the
      // protected profile after confirming a session, so public pages don't
      // generate an expected-but-misleading 401 on every visit.
      let response = await fetch('/api/auth/get-session', { credentials: 'same-origin', cache: 'no-store' })
      let body = await response.json().catch(() => undefined)
      if (currentRequest !== requestId.current) return null

      if (response.ok && body?.user?.id) {
        response = await fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' })
        body = await response.json().catch(() => undefined)
        if (currentRequest !== requestId.current) return null
      }

      if (response.status === 401 || (response.ok && body === null)) {
        const expired = authenticated.current
        authenticated.current = false
        setState((previous) => ({ ...emptySession, loading: false, sessionExpired: expired || previous.sessionExpired }))
        return null
      }

      if (response.status === 403 && body?.code === 'ACCOUNT_SUSPENDED') {
        authenticated.current = false
        setState({ ...emptySession, loading: false, suspended: true })
        return null
      }

      if (!response.ok || !body?.user?.id || !body?.profile || !['admin', 'client'].includes(body.profile.platform_role)) {
        throw new Error('No podemos comprobar tu sesión en este momento. Vuelve a intentarlo.')
      }

      const session = body as MeResponse
      authenticated.current = true
      setState({ ...session, loading: false, error: null, suspended: false, sessionExpired: false })
      return session
    } catch (error) {
      if (currentRequest !== requestId.current) return null
      const message = error instanceof TypeError ? connectionErrorMessage : error instanceof Error ? error.message : connectionErrorMessage
      setState((previous) => ({ ...previous, loading: false, error: message }))
      throw new Error(message)
    }
  }, [])

  useEffect(() => {
    const checkSession = () => { void refresh().catch(() => undefined) }
    const checkVisibleSession = () => {
      if (document.visibilityState === 'visible') checkSession()
    }
    checkSession()
    window.addEventListener('auth:refresh', checkSession)
    document.addEventListener('visibilitychange', checkVisibleSession)
    return () => {
      ++requestId.current
      window.removeEventListener('auth:refresh', checkSession)
      document.removeEventListener('visibilitychange', checkVisibleSession)
    }
  }, [refresh])

  const signIn = useCallback(async (input: SignInInput) => {
    let result
    try {
      result = await authClient.signIn.email(input)
    } catch {
      throw new Error(connectionErrorMessage)
    }
    if (result.error) throw new Error(authErrorMessage(result.error))
    return refresh()
  }, [refresh])

  const signOut = useCallback(async () => {
    let result
    try {
      result = await authClient.signOut()
    } catch {
      throw new Error(connectionErrorMessage)
    }
    if (result.error) throw new Error(authErrorMessage(result.error))
    ++requestId.current
    authenticated.current = false
    setState({ ...emptySession, loading: false })
  }, [])

  return <AuthContext.Provider value={{ ...state, refresh, signIn, signOut }}>{children}</AuthContext.Provider>
}
