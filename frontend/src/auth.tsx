import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, type Me } from './api'

interface AuthCtx { me: Me | null; loading: boolean; setMe: (m: Me | null) => void }
const Ctx = createContext<AuthCtx>({ me: null, loading: true, setMe: () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (location.pathname.startsWith('/login')) { setLoading(false); return }
    api.get<Me>('/api/auth/me').then(setMe).catch(() => setMe(null)).finally(() => setLoading(false))
  }, [])
  return <Ctx.Provider value={{ me, loading, setMe }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
