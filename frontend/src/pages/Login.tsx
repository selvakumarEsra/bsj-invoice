import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, type Me } from '../api'
import { useAuth } from '../auth'
import { ErrorAlert } from '../components/Shell'

export default function Login() {
  const nav = useNavigate()
  const loc = useLocation() as { state?: { from?: string } }
  const { setMe } = useAuth()
  const [shown, setShown] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const me = await api.post<Me>('/api/auth/login', { username, password, remember })
      setMe(me)
      nav(loc.state?.from && loc.state.from !== '/login' ? loc.state.from : '/visit/new/registration', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login" style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
      <section style={{ flex: '1 1 420px', background: '#0F2A3A', color: '#fff', padding: 56, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 40 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img src="/logo.png" alt="Elite BSJ logo" style={{ width: 56, height: 56, borderRadius: '50%', display: 'block', flex: 'none' }} />
          <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 20 }}>Elite BSJ</div>
        </div>
        <div style={{ maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 24, alignItems: 'flex-start' }}>
          <img src="/logo.png" alt="" style={{ width: 180, height: 180, borderRadius: '50%', display: 'block', boxShadow: '0 0 0 10px rgba(255,255,255,0.06)' }} />
          <h2 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: 34, lineHeight: 1.2, fontWeight: 700 }}>Elite Bone, Spine, Joint and Physiotherapy Center</h2>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.6, color: '#C9DBE3' }}>Front desk billing · Patient registration, payments and bill copies.</p>
        </div>
        <div style={{ fontSize: 13, color: '#A9C4D1' }}>Ajman, UAE</div>
      </section>

      <main style={{ flex: '1 1 480px', minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', boxSizing: 'border-box' }}>
        <div style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 28 }}>
          <div>
            <h1 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: 32, lineHeight: 1.15 }}>Cashier sign in</h1>
            <p style={{ margin: '8px 0 0', color: '#475569', fontSize: 15, lineHeight: 1.5 }}>Use the staff account your clinic admin created for you.</p>
          </div>

          {error && <ErrorAlert>{error}</ErrorAlert>}

          <form className="f" onSubmit={onSubmit} style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <label htmlFor="user">Username or staff ID</label>
              <input id="user" autoComplete="username" placeholder="e.g. cashier01" required value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <label htmlFor="pw">Password</label>
              </div>
              <div style={{ position: 'relative' }}>
                <input id="pw" type={shown ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter password" required style={{ paddingRight: 84 }} value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} style={{ position: 'absolute', right: 4, top: 4, height: 40, minWidth: 72, padding: '0 12px', border: 0, borderRadius: 6, background: 'transparent', color: '#0E7C7B', fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{shown ? 'Hide' : 'Show'}</button>
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 500, color: '#334155', margin: 0, minHeight: 44, cursor: 'pointer' }}>
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} style={{ width: 18, height: 18, margin: 0, accentColor: '#0E7C7B' }} />
              Keep me signed in on this counter
            </label>
            <button type="submit" disabled={busy} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 50, borderRadius: 10, background: '#0E7C7B', color: '#fff', fontWeight: 600, fontSize: 16, border: 0, width: '100%', fontFamily: 'inherit', cursor: busy ? 'wait' : 'pointer' }}>Sign in</button>
          </form>

          <div style={{ padding: '14px 16px', borderRadius: 10, background: '#fff', border: '1px solid #DDE5EA', fontSize: 14, lineHeight: 1.5, color: '#475569' }}>
            <strong style={{ color: '#0F1E2B' }}>Forgot your password or need an account?</strong><br />
            Ask your clinic admin. Accounts are created and reset outside the billing system.
          </div>
        </div>
      </main>
    </div>
  )
}
