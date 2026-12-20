import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../api'
import { AdminBadge, editPanel, listCard, ListHeader, Pill, Shell } from '../../components/Shell'
import { invalidateMasters } from '../../masters'

interface Svc { id: number; code: string; name: string; type: 'single' | 'package'; sessions: number; rate: number; quick: boolean }
interface SF { code: string; name: string; type: 'single' | 'package'; sessions: string; rate: string; quick: boolean }
const blank = (): SF => ({ code: '', name: '', type: 'single', sessions: '1', rate: '', quick: true })

/** Admin · Services & packages — quick-add buttons and the "Add a service" list (REQ-BSJ-011.A2-A3). */
export default function ServicesAdmin() {
  const [rows, setRows] = useState<Svc[]>([])
  const [editId, setEditId] = useState<number | null>(null)
  const [sf, setSf] = useState<SF>(blank)
  const [error, setError] = useState('')

  useEffect(() => { api.get<Svc[]>('/api/admin/services').then(setRows).catch((e) => setError(e.message)) }, [])
  const set = (patch: Partial<SF>) => { setSf((f) => ({ ...f, ...patch })); setError('') }
  const cancel = () => { setEditId(null); setSf(blank()); setError('') }

  async function save(e: FormEvent) {
    e.preventDefault()
    const rate = Number(sf.rate), sess = Number(sf.sessions)
    // same checks and wording as the server, so the message shows without a round trip
    if (!sf.code.trim() || !sf.name.trim()) return setError('Enter a code and a name.')
    if (sf.rate === '' || !(rate >= 0)) return setError('Enter a rate in AED.')
    if (!(sess >= 1) || Math.floor(sess) !== sess) return setError('Sessions must be a whole number, 1 or more.')
    const body = { code: sf.code, name: sf.name, type: sf.type, sessions: sess, rate, quick: sf.quick }
    try {
      if (editId == null) {
        const s = await api.post<Svc>('/api/admin/services', body)
        setRows((r) => [...r, s])
      } else {
        const s = await api.put<Svc>(`/api/admin/services/${editId}`, body)
        setRows((r) => r.map((x) => (x.id === s.id ? s : x)))
      }
      invalidateMasters()
      cancel()
    } catch (err) { setError((err as Error).message) }
  }

  async function remove(s: Svc) {
    if (!window.confirm(`Remove ${s.name}? Saved bills keep it; it just stops appearing at the front desk.`)) return
    try {
      await api.del(`/api/admin/services/${s.id}`)
      setRows((r) => r.filter((x) => x.id !== s.id))
      if (editId === s.id) cancel()
      invalidateMasters()
    } catch (err) { setError((err as Error).message) }
  }

  return (
    <Shell active="adminServices">
      <ListHeader eyebrow="Admin settings" title="Services & packages" sub={'Services marked "Quick add" appear as buttons under "What was done today". All active services appear in the "Add a service" list.'}>
        <AdminBadge />
      </ListHeader>
      <section style={listCard}>
        <div style={{ overflowX: 'auto' }}>
          <table className="t" style={{ width: '100%', minWidth: 820 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: '12%' }}>Code</th>
                <th scope="col" style={{ width: '32%' }}>Service name (on bill)</th>
                <th scope="col" style={{ width: '12%' }}>Type</th>
                <th scope="col" style={{ width: '12%', textAlign: 'right' }}>Rate (AED)</th>
                <th scope="col" style={{ width: '12%' }}>Quick add</th>
                <th scope="col" style={{ width: '20%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} style={{ background: s.id === editId ? '#F0F8F8' : '#FFFFFF' }}>
                  <td className="mono" style={{ color: '#475569' }}>{s.code}</td>
                  <th scope="row" style={{ fontWeight: 600 }}>{s.name}</th>
                  <td>{s.type === 'package' ? `Package · ${s.sessions}` : 'Session'}</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{s.rate.toFixed(2)}</td>
                  <td><Pill bg={s.quick ? '#E2F2F1' : '#F1F5F9'} fg={s.quick ? '#0A5E5D' : '#475569'}>{s.quick ? 'Yes' : 'No'}</Pill></td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="btn" aria-label={`Edit ${s.name}`} onClick={() => { setEditId(s.id); setSf({ code: s.code, name: s.name, type: s.type, sessions: String(s.sessions), rate: String(s.rate), quick: s.quick }); setError('') }}>Edit</button>
                      <button type="button" className="btn del" onClick={() => remove(s)} aria-label={`Remove ${s.name}`}>Remove</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form className="f" onSubmit={save} noValidate style={editPanel}>
          <h3 style={{ margin: 0, fontSize: 15 }}>{editId != null ? 'Edit service' : 'Add a service or package'}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14, alignItems: 'end' }}>
            <div><label htmlFor="s-code">Service code</label><input id="s-code" value={sf.code} onChange={(e) => set({ code: e.target.value })} placeholder="e.g. PT-DN" /></div>
            <div style={{ gridColumn: 'span 3' }}><label htmlFor="s-name">Service name (printed on bill)</label><input id="s-name" value={sf.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Dry Needling Session" /></div>
            <div>
              <label htmlFor="s-type">Type</label>
              <select id="s-type" value={sf.type} onChange={(e) => { const type = e.target.value as SF['type']; set({ type, sessions: type === 'single' ? '1' : sf.sessions }) }}>
                <option value="single">Single session</option><option value="package">Package</option>
              </select>
            </div>
            <div><label htmlFor="s-sess">Sessions in package</label><input id="s-sess" type="number" min="1" value={sf.sessions} onChange={(e) => set({ sessions: e.target.value })} /></div>
            <div><label htmlFor="s-rate">Rate (AED)</label><input id="s-rate" type="number" min="0" step="0.01" value={sf.rate} onChange={(e) => set({ rate: e.target.value })} /></div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 500, color: '#334155', margin: 0, minHeight: 44, cursor: 'pointer' }}>
              <input type="checkbox" checked={sf.quick} onChange={(e) => set({ quick: e.target.checked })} style={{ width: 18, height: 18, margin: 0, accentColor: '#0E7C7B' }} />
              Show as quick add
            </label>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button type="submit" className="btn pri">{editId != null ? 'Save service' : '+ Add service'}</button>
            {editId != null && <button type="button" className="btn" style={{ minHeight: 44 }} onClick={cancel}>Cancel</button>}
            {error && <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: '#B42318' }}>{error}</span>}
          </div>
        </form>
      </section>
    </Shell>
  )
}
