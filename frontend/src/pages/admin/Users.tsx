import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../api'
import { useAuth } from '../../auth'
import { AdminBadge, editPanel, listCard, ListHeader, Pill, Shell } from '../../components/Shell'
import { fmtDate, fmtTime } from '../../money'

interface U { id: number; name: string; username: string; role: 'Admin' | 'Cashier'; status: 'Active' | 'Disabled'; mobile: string; email: string; last_login_at: string | null }
type UF = Pick<U, 'name' | 'role' | 'mobile' | 'email' | 'status'>

/** Admin · Users (REQ-BSJ-010). Accounts themselves are created with the CLI. */
export default function Users() {
  const { me, setMe } = useAuth()
  const [users, setUsers] = useState<U[]>([])
  const [editId, setEditId] = useState<number | null>(null)
  const [uf, setUf] = useState<UF | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get<U[]>('/api/admin/users').then((us) => {
      setUsers(us)
      const first = us[0]
      if (first) { setEditId(first.id); setUf(toForm(first)) }
    }).catch((e) => setError(e.message))
  }, [])

  const toForm = (u: U): UF => ({ name: u.name, role: u.role, mobile: u.mobile, email: u.email, status: u.status })
  const edit = (u: U) => { setEditId(u.id); setUf(toForm(u)); setStatus(null); setError(null) }
  const set = (k: keyof UF) => (e: { target: { value: string } }) => { setUf((f) => f && ({ ...f, [k]: e.target.value })); setStatus(null) }
  const sel = users.find((u) => u.id === editId)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!uf || editId == null) return
    setError(null)
    try {
      const u = await api.put<U>(`/api/admin/users/${editId}`, uf)
      setUsers((us) => us.map((x) => (x.id === u.id ? u : x)))
      setUf(toForm(u))
      if (me && u.id === me.id) setMe({ ...me, display_name: u.name, role: u.role })
      setStatus('Saved')
    } catch (err) { setError((err as Error).message) }
  }

  async function reset() {
    if (editId == null || !sel) return
    if (!window.confirm(`Reset the password for ${sel.username}? Their current password stops working.`)) return
    setError(null)
    try {
      const r = await api.post<{ temporary_password: string }>(`/api/admin/users/${editId}/reset-password`)
      setStatus(`Temporary password for ${sel.username}: ${r.temporary_password} · share it in person`)
    } catch (err) { setError((err as Error).message) }
  }

  return (
    <Shell active="users">
      <ListHeader eyebrow="Admin settings" title="Users" sub="Accounts are created outside the billing system. Here you can edit details, change roles, reset passwords and disable access.">
        <AdminBadge />
      </ListHeader>
      <section style={listCard}>
        <div style={{ overflowX: 'auto' }}>
          <table className="t" style={{ width: '100%', minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: '24%' }}>Name</th>
                <th scope="col" style={{ width: '16%' }}>Username</th>
                <th scope="col" style={{ width: '12%' }}>Role</th>
                <th scope="col" style={{ width: '12%' }}>Status</th>
                <th scope="col" style={{ width: '18%' }}>Last sign-in</th>
                <th scope="col" style={{ width: '18%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} style={{ background: u.id === editId ? '#F0F8F8' : '#FFFFFF' }}>
                  <th scope="row" style={{ fontWeight: 600 }}>{u.name}</th>
                  <td className="mono" style={{ color: '#475569' }}>{u.username}</td>
                  <td><Pill bg={u.role === 'Admin' ? '#E6ECF7' : '#F1F5F9'} fg={u.role === 'Admin' ? '#1E3A8A' : '#334155'}>{u.role}</Pill></td>
                  <td><Pill bg={u.status === 'Active' ? '#E2F2F1' : '#FDECEC'} fg={u.status === 'Active' ? '#0A5E5D' : '#912018'}>{u.status}</Pill></td>
                  <td style={{ color: '#475569', fontSize: 13 }}>{u.last_login_at ? `${fmtDate(u.last_login_at)} · ${fmtTime(u.last_login_at)}` : 'Never'}</td>
                  <td style={{ textAlign: 'right' }}><button type="button" className="btn" onClick={() => edit(u)} aria-label={`Edit ${u.username}`}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {uf && sel && (
          <form className="f" onSubmit={save} style={editPanel}>
            <h3 style={{ margin: 0, fontSize: 15 }}>{`Edit user · ${uf.name}`}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
              <div><label htmlFor="u-name">Full name</label><input id="u-name" value={uf.name} onChange={set('name')} /></div>
              <div><label htmlFor="u-user">Username</label><input id="u-user" value={sel.username} readOnly /></div>
              <div>
                <label htmlFor="u-role">Role</label>
                <select id="u-role" value={uf.role} onChange={set('role')}><option>Cashier</option><option>Admin</option></select>
              </div>
              <div><label htmlFor="u-mob">Mobile</label><input id="u-mob" value={uf.mobile} onChange={set('mobile')} /></div>
              <div><label htmlFor="u-em">Email</label><input id="u-em" value={uf.email} onChange={set('email')} /></div>
              <div>
                <label htmlFor="u-st">Status</label>
                <select id="u-st" value={uf.status} onChange={set('status')}><option>Active</option><option>Disabled</option></select>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <button type="submit" className="btn pri">Save changes</button>
              <button type="button" className="btn" style={{ minHeight: 44 }} onClick={reset}>Send password reset</button>
              {status && <span role="status" style={{ fontSize: 13, fontWeight: 600, color: '#0A5E5D' }}>{status}</span>}
              {error && <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: '#B42318' }}>{error}</span>}
            </div>
          </form>
        )}
      </section>
    </Shell>
  )
}
