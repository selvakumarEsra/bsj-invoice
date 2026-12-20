import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../api'
import { AdminBadge, editPanel, listCard, ListHeader, Shell } from '../../components/Shell'
import { invalidateMasters } from '../../masters'

interface S { id: number; name: string; department: string; licence: string; mobile: string }
const BLANK = { name: '', department: 'Physiotherapy', licence: '', mobile: '' }
const DEPTS = ['Physiotherapy', 'Orthopaedics', 'Spine', 'Sports rehab']

/** Admin · Physiotherapists & doctors — feeds the front-desk dropdowns (REQ-BSJ-011.A1). */
export default function Physios() {
  const [rows, setRows] = useState<S[]>([])
  const [pf, setPf] = useState(BLANK)
  const [error, setError] = useState('')

  useEffect(() => { api.get<S[]>('/api/admin/staff').then(setRows).catch((e) => setError(e.message)) }, [])
  const set = (k: keyof typeof BLANK) => (e: { target: { value: string } }) => { setPf((f) => ({ ...f, [k]: e.target.value })); setError('') }

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!pf.name.trim()) return setError('Enter a name.')
    try {
      const s = await api.post<S>('/api/admin/staff', pf)
      setRows((r) => [...r, s])
      setPf(BLANK)
      invalidateMasters()
    } catch (err) { setError((err as Error).message) }
  }

  async function remove(s: S) {
    if (!window.confirm(`Remove ${s.name} (${s.department}) from the dropdowns? Past visits keep their name.`)) return
    try {
      await api.del(`/api/admin/staff/${s.id}`)
      setRows((r) => r.filter((x) => x.id !== s.id))
      invalidateMasters()
    } catch (err) { setError((err as Error).message) }
  }

  return (
    <Shell active="physios">
      <ListHeader eyebrow="Admin settings" title="Physiotherapists & doctors" sub={'This list fills the "Assigned physiotherapist" and "Doctor" dropdowns at the front desk.'}>
        <AdminBadge />
      </ListHeader>
      <section style={listCard}>
        <div style={{ overflowX: 'auto' }}>
          <table className="t" style={{ width: '100%', minWidth: 700 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: '28%' }}>Name</th>
                <th scope="col" style={{ width: '20%' }}>Department</th>
                <th scope="col" style={{ width: '20%' }}>Licence no.</th>
                <th scope="col" style={{ width: '18%' }}>Mobile</th>
                <th scope="col" style={{ width: '14%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <th scope="row" style={{ fontWeight: 600 }}>{s.name}</th>
                  <td>{s.department}</td>
                  <td className="mono" style={{ color: '#475569' }}>{s.licence || '—'}</td>
                  <td className="mono" style={{ color: '#475569' }}>{s.mobile || '—'}</td>
                  <td style={{ textAlign: 'right' }}><button type="button" className="btn del" onClick={() => remove(s)} aria-label={`Remove ${s.name}`}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form className="f" onSubmit={add} noValidate style={editPanel}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Add physiotherapist / doctor</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14, alignItems: 'end' }}>
            <div><label htmlFor="p-name">Full name</label><input id="p-name" value={pf.name} onChange={set('name')} placeholder="Name as on licence" /></div>
            <div>
              <label htmlFor="p-dept">Department</label>
              <select id="p-dept" value={pf.department} onChange={set('department')}>{DEPTS.map((d) => <option key={d}>{d}</option>)}</select>
            </div>
            <div><label htmlFor="p-lic">Licence no.</label><input id="p-lic" value={pf.licence} onChange={set('licence')} placeholder="MOHAP / DHA no." /></div>
            <div><label htmlFor="p-mob">Mobile</label><input id="p-mob" value={pf.mobile} onChange={set('mobile')} placeholder="+971" /></div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <button type="submit" className="btn pri">+ Add to list</button>
            {error && <span role="alert" style={{ fontSize: 13, fontWeight: 600, color: '#B42318' }}>{error}</span>}
          </div>
        </form>
      </section>
    </Shell>
  )
}
