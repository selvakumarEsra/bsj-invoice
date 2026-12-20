import { useEffect, useState } from 'react'
import { api } from '../../api'
import { AdminBadge, listCard, ListHeader, Shell } from '../../components/Shell'
import { invalidateMasters } from '../../masters'
import { clinicFooter, orPh } from '../../money'

interface C { name: string; street: string; emirate: string; po: string; trn: string; phone: string; email: string }
const EMPTY: C = { name: '', street: '', emirate: '', po: '', trn: '', phone: '', email: '' }

/** Admin · Clinic details — stored in the settings table, printed on every bill (REQ-BSJ-012). */
export default function Clinic() {
  const [c, setC] = useState<C>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get<C>('/api/admin/clinic').then((x) => { setC(x); setLoaded(true) }).catch((e) => setError(e.message))
  }, [])
  const set = (k: keyof C) => (e: { target: { value: string } }) => { setC((x) => ({ ...x, [k]: e.target.value })); setStatus(null) }

  async function save() {
    setError(null)
    try {
      setC(await api.put<C>('/api/admin/clinic', c))
      invalidateMasters()
      setStatus('Saved · new bills print these details')
    } catch (err) { setError((err as Error).message) }
  }

  const [line1, line2] = clinicFooter({ clinic_street: c.street, clinic_emirate: c.emirate, clinic_po_box: c.po, clinic_phone: c.phone, clinic_email: c.email })

  return (
    <Shell active="clinic">
      <ListHeader eyebrow="Admin settings" title="Clinic details" sub="Printed in the footer of every tax invoice / bill copy.">
        <AdminBadge />
      </ListHeader>
      {!loaded && error && <div role="alert" style={{ color: '#B42318', fontWeight: 600 }}>{error}</div>}
      {loaded && <section style={listCard}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
          <div className="f" style={{ flex: '3 1 460px', minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
            <div style={{ gridColumn: '1 / -1' }}><label htmlFor="c-name">Clinic name</label><input id="c-name" value={c.name} onChange={set('name')} /></div>
            <div style={{ gridColumn: '1 / -1' }}><label htmlFor="c-street">Street / area</label><input id="c-street" value={c.street} onChange={set('street')} placeholder="Building, street, area" /></div>
            <div><label htmlFor="c-em">Emirate</label><input id="c-em" value={c.emirate} onChange={set('emirate')} /></div>
            <div><label htmlFor="c-po">P.O. Box</label><input id="c-po" value={c.po} onChange={set('po')} placeholder="P.O. Box number" /></div>
            <div><label htmlFor="c-trn">TRN</label><input id="c-trn" value={c.trn} onChange={set('trn')} placeholder="15-digit TRN" /></div>
            <div><label htmlFor="c-ph">Phone / WhatsApp</label><input id="c-ph" value={c.phone} onChange={set('phone')} placeholder="+971" /></div>
            <div><label htmlFor="c-mail">Email</label><input id="c-mail" value={c.email} onChange={set('email')} placeholder="billing@clinic.ae" /></div>
            <div style={{ gridColumn: '1 / -1' }}>
              <button type="button" className="btn pri" onClick={save}>Save clinic details</button>
              {status && <span role="status" style={{ marginLeft: 12, fontSize: 13, fontWeight: 600, color: '#0A5E5D' }}>{status}</span>}
              {error && <span role="alert" style={{ marginLeft: 12, fontSize: 13, fontWeight: 600, color: '#B42318' }}>{error}</span>}
            </div>
          </div>
          <div style={{ flex: '2 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: '#64748B' }}>Bill footer preview</div>
            <div style={{ border: '1px solid #D1D5DB', borderTop: '2px solid #0F2A3A', borderRadius: 6, padding: 14, fontSize: 12, lineHeight: 1.6, color: '#374151', background: '#fff' }}>
              <div style={{ fontWeight: 700, color: '#0F2A3A' }}>{c.name}</div>
              <div>{line1}</div>
              <div>{line2}</div>
              <div style={{ color: '#64748B' }}>{`TRN: ${orPh(c.trn, '[TRN number]')}`}</div>
            </div>
          </div>
        </div>
      </section>}
    </Shell>
  )
}
