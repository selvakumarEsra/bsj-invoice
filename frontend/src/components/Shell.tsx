import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'

export type NavKey = 'patients' | 'registration' | 'payment' | 'services' | 'bills'
  | 'users' | 'physios' | 'adminServices' | 'clinic'
export type StepKey = 1 | 2 | 3 | 4

const navItem: CSSProperties = { padding: '11px 12px', borderRadius: 8 }
const navActive: CSSProperties = { ...navItem, background: '#1B4256', color: '#fff', fontWeight: 600 }
const ADMIN_KEYS: NavKey[] = ['users', 'physios', 'adminServices', 'clinic']

const pill: CSSProperties = { padding: '8px 14px', borderRadius: 999 }
const pillCurrent: CSSProperties = { ...pill, background: '#0E7C7B', color: '#fff' }
const pillDone: CSSProperties = { ...pill, background: '#E2F2F1', color: '#0A5E5D' }
const pillTodo: CSSProperties = { ...pill, background: '#fff', color: '#334155', border: '1px solid #D5DEE3' }

/** Sidebar + main column shared by every signed-in screen (REQ-BSJ-001, REQ-BSJ-009.A2). */
export function Shell({ active, visitId, step, children }: {
  active: NavKey; visitId?: number | null; step?: StepKey; children: ReactNode
}) {
  const { me } = useAuth()
  const isAdmin = me?.role === 'Admin'
  const adminPage = ADMIN_KEYS.includes(active)
  const base = visitId ? `/visit/${visitId}` : null
  const hrefs = {
    registration: base ? `${base}/registration` : '/visit/new/registration',
    payment: base ? `${base}/payment` : '/visit/new/registration',
    services: base ? `${base}/services` : '/visit/new/registration',
    bill: base ? `${base}/bill` : '/bills',
  }
  const steps: { n: StepKey; label: string; to: string }[] = [
    { n: 1, label: '1 · Patient details', to: hrefs.registration },
    { n: 2, label: '2 · Cash / Insurance', to: hrefs.payment },
    { n: 3, label: '3 · Services & bill', to: hrefs.services },
    { n: 4, label: '4 · Bill copy', to: hrefs.bill },
  ]
  const item = (key: NavKey, to: string, label: string) => (
    <Link to={to} aria-current={active === key ? 'page' : undefined} style={active === key ? navActive : navItem}>{label}</Link>
  )
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
      <aside className="nav" style={{ flex: '1 1 220px', maxWidth: '100%', background: '#0F2A3A', color: '#fff', padding: '24px 20px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src="/logo.png" alt="Elite BSJ logo" style={{ width: 48, height: 48, borderRadius: '50%', display: 'block', flex: 'none' }} />
          <div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 18 }}>Elite BSJ</div>
            <div style={{ fontSize: 12, color: '#A9C4D1' }}>{adminPage ? 'Ajman · Admin' : 'Ajman · Front desk'}</div>
          </div>
        </div>
        <nav aria-label="Main" style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 14 }}>
          <div className="grp" style={{ marginTop: 0 }}>Patients</div>
          {item('patients', '/patients', 'All patients')}
          {item('registration', '/visit/new/registration', 'New registration')}
          <div className="grp">Visit &amp; billing</div>
          {item('payment', hrefs.payment, 'Payment & Insurance')}
          {item('services', hrefs.services, 'Billing')}
          {item('bills', '/bills', 'Bill copies')}
          {isAdmin && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="grp" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>Admin settings <span style={{ fontSize: 10, letterSpacing: '.04em', padding: '2px 8px', borderRadius: 999, background: '#E2F2F1', color: '#0A5E5D' }}>Admin only</span></div>
              {item('users', '/admin/users', 'Users')}
              {item('physios', '/admin/physios', 'Physiotherapists')}
              {item('adminServices', '/admin/services', 'Services & packages')}
              {item('clinic', '/admin/clinic', 'Clinic details')}
            </div>
          )}
        </nav>
        <div style={{ marginTop: 'auto', fontSize: 12, color: '#A9C4D1' }}>{`${isAdmin ? 'Admin' : 'Cashier'}: ${me?.display_name ?? ''}`}</div>
      </aside>

      <main style={{ flex: '999 1 560px', minWidth: 0, padding: step ? '28px 32px 40px' : '28px 32px 48px', boxSizing: 'border-box' }}>
        <div className={step ? undefined : 'adm'} style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: step ? 24 : 22 }}>
          {step && (
            <nav className="steps" aria-label="Visit steps" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 13, fontWeight: 600 }}>
              {steps.map((s) => (
                <Link key={s.n} to={s.to} aria-current={s.n === step ? 'step' : undefined}
                  style={s.n === step ? pillCurrent : s.n < step ? pillDone : pillTodo}>
                  {(s.n < step ? '✓ ' : '') + s.label}
                </Link>
              ))}
            </nav>
          )}
          {children}
        </div>
      </main>
    </div>
  )
}

/** Header used by All patients and the admin settings pages. */
export function ListHeader({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', justifyContent: 'space-between' }}>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#64748B', marginBottom: 4 }}>{eyebrow}</div>
        <h1 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: 32, lineHeight: 1.15 }}>{title}</h1>
        <p style={{ margin: '6px 0 0', color: '#475569', fontSize: 15, maxWidth: 640 }}>{sub}</p>
      </div>
      {children}
    </header>
  )
}

export const AdminBadge = () => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#0A5E5D', background: '#E2F2F1', padding: '6px 12px', borderRadius: 999 }}>
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"></path></svg>
    Admin role only
  </span>
)

/** White card holding a list + its edit form (Patients / admin artboards). */
export const listCard: CSSProperties = { background: '#fff', border: '1px solid #DDE5EA', borderRadius: 14, padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }
/** Tinted inline edit / add form under a list. */
export const editPanel: CSSProperties = { margin: 0, padding: 18, borderRadius: 10, background: '#F6FAFA', border: '1px solid #D6E7E6', display: 'flex', flexDirection: 'column', gap: 14 }

export function Pill({ bg, fg, children }: { bg: string; fg: string; children: ReactNode }) {
  return <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 999, background: bg, color: fg }}>{children}</span>
}

export function PageHeader({ title, sub, children }: { title: string; sub: ReactNode; children?: ReactNode }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end', justifyContent: 'space-between' }}>
      <div>
        <h1 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: 32, lineHeight: 1.15 }}>{title}</h1>
        <p style={{ margin: '6px 0 0', color: '#475569', fontSize: 15 }}>{sub}</p>
      </div>
      {children}
    </header>
  )
}

export function ErrorAlert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 8, background: '#FDECEC', border: '1px solid #F5C2C0', color: '#912018', fontSize: 14, lineHeight: 1.45 }}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', marginTop: 1 }}><circle cx="12" cy="12" r="9"></circle><path d="M12 7v6M12 16.5v.5"></path></svg>
      <span>{children}</span>
    </div>
  )
}

export const primaryBtn: CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 10,
  background: '#0E7C7B', color: '#fff', fontWeight: 600, fontSize: 15, textDecoration: 'none',
  border: 0, fontFamily: 'inherit', lineHeight: 'normal', cursor: 'pointer', width: '100%', padding: 0,
}

export const ArrowRight = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>
)

export const sectionCard: CSSProperties = { background: '#fff', border: '1px solid #DDE5EA', borderRadius: 14 }
