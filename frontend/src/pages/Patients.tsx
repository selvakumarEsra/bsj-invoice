import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, readImage, staffLabel, type EidImage, type Patient, type VisitView } from '../api'
import { ErrorAlert, listCard, ListHeader, Shell } from '../components/Shell'
import { useMasters } from '../masters'
import { fmtDate } from '../money'

interface Row {
  id: number; name: string; mpi: string; eid: string; mobile: string; pay: 'Cash' | 'Insurance'
  insurer: string; card_no: string; last_visit: string | null; visits: number
}
interface History { visit_id: number; date: string; receipt_no: string; services: string; by: string; amount: number }
interface Detail { patient: Patient; history: History[] }

type Draft = Pick<Patient, 'full_name' | 'emirates_id' | 'eid_expiry' | 'nationality' | 'dob' | 'mobile' | 'email'
  | 'address' | 'emergency_contact' | 'referring_doctor' | 'card_no' | 'gender' | 'physio_id' | 'usual_payment'>
  & { scanned?: boolean; eid_check?: string }
const DRAFT_KEYS: (keyof Draft)[] = ['full_name', 'emirates_id', 'eid_expiry', 'nationality', 'dob', 'mobile', 'email',
  'address', 'emergency_contact', 'referring_doctor', 'card_no', 'gender', 'physio_id', 'usual_payment']
const toDraft = (p: Patient): Draft => Object.fromEntries(DRAFT_KEYS.map((k) => [k, p[k]])) as Draft

const FIELDS: { key: keyof Draft; id: string; label: string; ph?: string }[] = [
  { key: 'full_name', id: 'e-name', label: 'Full name' },
  { key: 'emirates_id', id: 'e-eid', label: 'Emirates ID number', ph: '784-XXXX-XXXXXXX-X' },
  { key: 'eid_expiry', id: 'e-expiry', label: 'ID expiry date', ph: 'DD-MM-YYYY' },
  { key: 'nationality', id: 'e-nat', label: 'Nationality' },
  { key: 'dob', id: 'e-dob', label: 'Date of birth', ph: 'DD-MM-YYYY' },
  { key: 'mobile', id: 'e-mobile', label: 'Mobile / WhatsApp', ph: '+971' },
  { key: 'email', id: 'e-email', label: 'Email', ph: 'Optional' },
  { key: 'address', id: 'e-address', label: 'Address', ph: 'Optional' },
  { key: 'emergency_contact', id: 'e-emergency', label: 'Emergency contact', ph: 'Name and phone' },
  { key: 'referring_doctor', id: 'e-referrer', label: 'Referring doctor', ph: 'Optional' },
  { key: 'card_no', id: 'e-cardNo', label: 'Insurance card no.', ph: 'If insured' },
]
const FILTERS = [['All', 'All patients'], ['Cash', 'Cash'], ['Insurance', 'Insurance']] as const

/** All patients — search, edit with audit trail, start a new visit (REQ-BSJ-013). */
export default function Patients() {
  const nav = useNavigate()
  const masters = useMasters()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'All' | 'Cash' | 'Insurance'>('All')
  const [list, setList] = useState<{ total: number; rows: Row[] } | null>(null)
  const [selId, setSelId] = useState<number | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [image, setImage] = useState<EidImage | null>(null)
  const [saved, setSaved] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => {
      api.get<{ total: number; rows: Row[] }>(`/api/patients?q=${encodeURIComponent(query)}&pay=${filter}`)
        .then((r) => { setList(r); setSelId((cur) => cur ?? r.rows[0]?.id ?? null) })
        .catch((e) => setError(e.message))
    }, query ? 150 : 0)
    return () => clearTimeout(t)
  }, [query, filter])

  useEffect(() => {
    if (selId == null) return
    api.get<Detail>(`/api/patients/${selId}`).then((d) => { setDetail(d); setDraft(toDraft(d.patient)); setImage(null) })
      .catch((e) => setError(e.message))
  }, [selId])

  const pick = (id: number) => { setSelId(id); setSaved(false); setNote(null); setError(null) }
  const setD = (k: keyof Draft) => (e: { target: { value: string } }) => {
    const v = e.target.value
    setDraft((d) => d && ({ ...d, [k]: k === 'physio_id' ? (v ? Number(v) : null) : v }))
    setSaved(false)
  }

  async function onRescan(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null); setNote('Reading card…')
    try {
      const img = await readImage(file)
      const card = await api.post<Partial<Draft> & { check: string[] }>('/api/eid/scan', img)
      const { check, ...fields } = card
      setDraft((d) => d && ({ ...d, full_name: fields.full_name ?? d.full_name, emirates_id: fields.emirates_id ?? d.emirates_id,
        eid_expiry: fields.eid_expiry ?? d.eid_expiry, nationality: fields.nationality ?? d.nationality,
        dob: fields.dob ?? d.dob, gender: fields.gender ?? d.gender, scanned: true, eid_check: check.join(',') }))
      setImage(img)
      setSaved(false)
      setNote(`Card read from ${img.name} · check the details, then save`)
    } catch (err) { setNote(null); setError((err as Error).message) }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft || selId == null) return
    setError(null)
    try {
      const d = await api.put<Detail>(`/api/patients/${selId}`, { ...draft, eid_image: image })
      setDetail(d); setDraft(toDraft(d.patient)); setImage(null); setNote(null); setSaved(true)
      setList((l) => l && ({ ...l, rows: l.rows.map((r) => r.id === selId ? { ...r, name: d.patient.full_name, eid: d.patient.emirates_id,
        mobile: d.patient.mobile, pay: d.patient.usual_payment, card_no: d.patient.card_no } : r) }))
    } catch (err) { setError((err as Error).message) }
  }

  async function newVisit(pid: number) {
    try {
      const v = await api.post<VisitView>(`/api/patients/${pid}/visits`)
      nav(`/visit/${v.visit.id}/payment`)
    } catch (err) { setError((err as Error).message) }
  }

  const rows = list?.rows ?? []
  const total = list?.total ?? 0
  const sel = draft
  const p = detail?.patient
  const staff = masters?.staff ?? []

  return (
    <Shell active="patients">
      <ListHeader eyebrow="Patients" title="All patients" sub="Find any patient by name or any ID, edit their details and see past bills.">
        <Link to="/visit/new/registration" className="btn pri" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"></path></svg>
          New registration
        </Link>
      </ListHeader>

      <section style={listCard}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div className="f" style={{ flex: '1 1 380px', minWidth: 0, position: 'relative' }}>
            <label htmlFor="q" className="sr-only" style={{ margin: 0 }}>Search patients</label>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 14, top: 13 }}><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg>
            <input id="q" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, MPI no., Emirates ID, mobile or insurance card no." style={{ paddingLeft: 42 }} />
          </div>
          <div role="group" aria-label="Payment type" style={{ display: 'flex', gap: 6 }}>
            {FILTERS.map(([f, label]) => {
              const on = f === filter
              return <button key={f} type="button" aria-pressed={on} onClick={() => setFilter(f)} style={{ fontFamily: 'inherit', fontSize: 13, fontWeight: 600, minHeight: 44, padding: '0 14px', borderRadius: 8, border: `1px solid ${on ? '#0E7C7B' : '#CBD5DC'}`, background: on ? '#0E7C7B' : '#FFFFFF', color: on ? '#FFFFFF' : '#334155', cursor: 'pointer' }}>{label}</button>
            })}
          </div>
        </div>
        <div style={{ fontSize: 13, color: '#475569' }}>{list ? (rows.length === total ? `Showing all ${rows.length} patients` : `Showing ${rows.length} of ${total} patients`) : ' '}</div>
        <div style={{ overflowX: 'auto' }}>
          <table className="t" style={{ width: '100%', minWidth: 900 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: '24%' }}>Patient</th>
                <th scope="col" style={{ width: '17%' }}>Emirates ID</th>
                <th scope="col" style={{ width: '14%' }}>Mobile</th>
                <th scope="col" style={{ width: '17%' }}>Payment</th>
                <th scope="col" style={{ width: '11%' }}>Last visit</th>
                <th scope="col" style={{ width: '17%', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const ins = r.pay === 'Insurance'
                return (
                  <tr key={r.id} style={{ background: r.id === selId ? '#F0F8F8' : '#FFFFFF' }}>
                    <th scope="row" style={{ fontWeight: 600 }}>
                      <div>{r.name}</div>
                      <div className="mono" style={{ fontSize: 12, fontWeight: 500, color: '#64748B' }}>{`${r.mpi} · ${r.visits} visit${r.visits === 1 ? '' : 's'}`}</div>
                    </th>
                    <td className="mono" style={{ color: '#334155' }}>{r.eid}</td>
                    <td className="mono" style={{ color: '#334155' }}>{r.mobile}</td>
                    <td>
                      <div style={{ fontSize: 12, fontWeight: 700, display: 'inline-block', padding: '3px 10px', borderRadius: 999, background: ins ? '#E6ECF7' : '#F1F5F9', color: ins ? '#1E3A8A' : '#334155' }}>{ins ? `Insurance${r.insurer ? ' · ' + r.insurer.replace(/\s+Insurance$/i, '') : ''}` : 'Cash'}</div>
                      <div className="mono" style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{(ins && r.card_no) || '—'}</div>
                    </td>
                    <td className="mono" style={{ color: '#334155' }}>{r.last_visit ? fmtDate(r.last_visit) : '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button type="button" className="btn" onClick={() => pick(r.id)} aria-label={`Edit ${r.name}`}>Edit</button>
                        <button type="button" className="btn" onClick={() => newVisit(r.id)} aria-label={`New visit for ${r.name}`} style={{ display: 'inline-flex', alignItems: 'center', color: '#0A5E5D', borderColor: '#B5D6D5' }}>New visit</button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {list && rows.length === 0 && (
          <div style={{ textAlign: 'center', padding: 28, border: '1px dashed #CBD5DC', borderRadius: 10, color: '#475569', fontSize: 14 }}>
            {`No patients match “${query}”. Check the number, or `}<Link to="/visit/new/registration">register a new patient</Link>.
          </div>
        )}
      </section>

      {sel && p && (
        <section style={listCard} aria-labelledby="edit-h">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 id="edit-h" style={{ margin: 0, fontSize: 19 }}>{`Edit patient · ${sel.full_name}`}</h2>
              <div className="mono" style={{ fontSize: 13, color: '#64748B', marginTop: 2 }}>{`${p.mpi} · registered ${fmtDate(p.created_at)}`}</div>
            </div>
            <label className="btn" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, position: 'relative' }}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><circle cx="9" cy="12" r="2.5"></circle><path d="M14 10h4M14 14h3"></path></svg>
              Re-scan Emirates ID
              <input type="file" accept="image/*" onChange={onRescan} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }} />
            </label>
          </div>
          <form className="f" onSubmit={save} noValidate style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
              {FIELDS.map((f) => (
                <div key={f.id}><label htmlFor={f.id}>{f.label}</label><input id={f.id} value={String(sel[f.key] ?? '')} onChange={setD(f.key)} placeholder={f.ph ?? ''} /></div>
              ))}
              <div>
                <label htmlFor="e-gen">Gender</label>
                <select id="e-gen" value={sel.gender} onChange={setD('gender')}>{!sel.gender && <option value="">Select</option>}<option>Male</option><option>Female</option><option>Other</option></select>
              </div>
              <div>
                <label htmlFor="e-th">Assigned physiotherapist</label>
                <select id="e-th" value={sel.physio_id ?? ''} onChange={setD('physio_id')}>
                  {sel.physio_id == null && <option value="">Not assigned</option>}
                  {staff.map((s) => <option key={s.id} value={s.id}>{staffLabel(s)}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="e-pay">Usual payment</label>
                <select id="e-pay" value={sel.usual_payment} onChange={setD('usual_payment')}><option>Cash</option><option>Insurance</option></select>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <button type="submit" className="btn pri">Save changes</button>
              <button type="button" className="btn" style={{ minHeight: 44 }} onClick={() => { setDraft(toDraft(p)); setImage(null); setNote(null); setSaved(false); setError(null) }}>Discard changes</button>
              {saved && <span role="status" style={{ fontSize: 13, fontWeight: 600, color: '#0A5E5D' }}>Saved · change recorded in the audit log</span>}
              {note && !saved && <span role="status" style={{ fontSize: 13, fontWeight: 600, color: '#0A5E5D' }}>{note}</span>}
            </div>
            {error && <ErrorAlert>{error}</ErrorAlert>}
          </form>

          <div style={{ borderTop: '1px solid #E5ECEF', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>Recent visits &amp; bills</h3>
            {detail.history.length === 0 && <div style={{ fontSize: 14, color: '#64748B' }}>No bills yet.</div>}
            {detail.history.map((h) => (
              <div key={h.visit_id} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', border: '1px solid #E5ECEF', borderRadius: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{h.services}</div>
                  <div className="mono" style={{ fontSize: 12, color: '#64748B' }}>{`${fmtDate(h.date)} · ${h.receipt_no} · ${h.by}`}</div>
                </div>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  <span className="mono" style={{ fontWeight: 700 }}>{`AED ${h.amount.toFixed(2)}`}</span>
                  <Link to={`/visit/${h.visit_id}/bill`} style={{ fontSize: 13, fontWeight: 600 }}>View bill copy</Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {!sel && error && <ErrorAlert>{error}</ErrorAlert>}
    </Shell>
  )
}
