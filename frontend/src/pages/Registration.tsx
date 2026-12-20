import { useEffect, useState, type ChangeEvent, type CSSProperties } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, ApiError, readImage, staffLabel, type EidImage, type Patient, type VisitView } from '../api'
import { Bars } from '../components/Barcode'
import { ArrowRight, ErrorAlert, PageHeader, primaryBtn, sectionCard, Shell } from '../components/Shell'
import { useMasters } from '../masters'
import { parseDmy } from '../money'

type Form = Pick<Patient, 'full_name' | 'emirates_id' | 'eid_expiry' | 'nationality' | 'dob' | 'gender'
  | 'specialization' | 'scanned' | 'mobile' | 'email' | 'address' | 'emergency_contact' | 'referring_doctor'
  | 'physio_id' | 'eid_check'>
const EMPTY: Form = {
  full_name: '', emirates_id: '', eid_expiry: '', nationality: '', dob: '', gender: '',
  specialization: 'PHYSIOTHERAPY', scanned: false, mobile: '', email: '', address: '',
  emergency_contact: '', referring_doctor: '', physio_id: null, eid_check: '',
}
const pickForm = (p: Patient): Form => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, p[k as keyof Patient]])) as Form
const muted = { fontWeight: 500, color: '#64748B' } as const
type ScanState = 'empty' | 'reading' | 'done' | 'error'
const ZONE: Record<ScanState, [string, string]> = {
  empty: ['Scan the Emirates ID', 'Upload a photo of the front of the card, or take one with this device’s camera. Name, ID number, nationality, date of birth, gender and expiry are read automatically. JPG, PNG or HEIC.'],
  reading: ['Reading card…', 'Finding the card edges and reading the text. This takes a few seconds.'],
  done: ['Card read from ', 'Highlighted fields came from the card. Check each one, especially any marked “Check”, and correct it if needed.'],
  error: ['Couldn’t read this card', 'Retake the photo with the whole card in frame, flat, and without glare, or type the details in by hand.'],
}
const IDENTITY: (keyof Form)[] = ['full_name', 'emirates_id', 'eid_expiry', 'nationality', 'dob', 'gender', 'specialization']
const pickBtn: CSSProperties = { height: 44, padding: '0 16px', borderRadius: 8, fontWeight: 600, fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', position: 'relative' }
const fileInput: CSSProperties = { position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%' }
const badge: CSSProperties = { position: 'absolute', right: 10, top: 11, fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999 }

export default function Registration() {
  const { id } = useParams()
  const visitId = id ? Number(id) : null
  const nav = useNavigate()
  const masters = useMasters()
  const [form, setForm] = useState<Form>(EMPTY)
  const [mpi, setMpi] = useState('')
  const [patientId, setPatientId] = useState<number | null>(null)
  const [isNew, setIsNew] = useState(visitId == null)
  const [scan, setScan] = useState<ScanState>('empty')
  const [scanMsg, setScanMsg] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  const [image, setImage] = useState<EidImage | null>(null) // picked this session, sent on save
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (visitId == null) {
      setForm(EMPTY)
      setIsNew(true)
      setPatientId(null); setScan('empty'); setFileName(''); setImage(null)
      api.get<{ mpi: string }>('/api/patients/next-mpi').then((r) => setMpi(r.mpi))
    } else {
      api.get<VisitView>(`/api/visits/${visitId}`).then((v) => {
        setForm(pickForm(v.patient))
        setMpi(v.patient.mpi)
        setPatientId(v.patient.id)
        setFileName(v.patient.eid_image_name)
        setScan(v.patient.has_eid_image || v.patient.scanned ? 'done' : 'empty')
        setImage(null)
        setIsNew(false)
      }).catch((e) => setError(e.message))
    }
  }, [visitId])

  useEffect(() => {
    // default the physiotherapist once masters arrive
    if (masters && form.physio_id == null && isNew) {
      const first = masters.staff.find((s) => s.is_physio)
      if (first) setForm((f) => ({ ...f, physio_id: first.id }))
    }
  }, [masters, isNew, form.physio_id])

  const set = <K extends keyof Form>(k: K) => (e: { target: { value: string } }) =>
    setForm((f) => ({
      ...f, [k]: k === 'physio_id' ? (e.target.value ? Number(e.target.value) : null) : e.target.value,
      // the cashier has looked at a flagged field once they edit it
      eid_check: f.eid_check.split(',').filter((x) => x && x !== k).join(','),
    }))

  /** Upload image / Take photo → card read (REQ-BSJ-003.A2); the image is stored on save (REQ-BSJ-008). */
  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // picking the same file again still fires
    if (!file) return
    setScan('reading'); setScanMsg(null)
    try {
      const img = await readImage(file)
      const card = await api.post<Partial<Form> & { check: string[] }>('/api/eid/scan', img)
      const { check, ...fields } = card
      setForm((f) => ({ ...f, ...fields, scanned: true, eid_check: check.join(',') }))
      setImage(img)
      setFileName(img.name)
      setScan('done')
    } catch (err) {
      setScanMsg(err instanceof ApiError && err.status < 500 ? err.message : null)
      setScan('error')
    }
  }

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const body = { ...form, eid_image: image }
      const v = visitId == null
        ? await api.post<VisitView>('/api/visits', body)
        : await api.put<VisitView>(`/api/visits/${visitId}/registration`, body)
      nav(`/visit/${v.visit.id}/payment`)
    } catch (e) {
      setError((e as Error).message)
    } finally { setBusy(false) }
  }

  const exp = parseDmy(form.eid_expiry)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const expired = exp ? exp < today : false
  const done = scan === 'done', reading = scan === 'reading', failed = scan === 'error'
  const auto = done ? 'auto' : undefined
  const ph = reading ? 'Reading…' : 'Filled from scan'
  const checks = done ? form.eid_check.split(',').filter(Boolean) : []
  const filled = IDENTITY.filter((k) => String(form[k] ?? '').trim()).length
  const staff = masters?.staff ?? []
  const [zoneTitle, zoneText] = ZONE[scan]
  const imageHref = done && !image && patientId && fileName ? `/api/patients/${patientId}/eid-image` : null
  const checkBadge = (k: keyof Form) => checks.includes(k)
    ? <span style={{ ...badge, background: '#FEF3E2', color: '#92400E' }}>Check</span> : null
  const cardArt = (
    <>
      <div style={{ width: 40, height: 52, borderRadius: 4, background: '#CFE3E2' }}></div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 2 }}>
        <div style={{ height: 6, width: '90%', borderRadius: 3, background: '#0E7C7B' }}></div>
        <div style={{ height: 5, width: '70%', borderRadius: 3, background: '#B6C6CE' }}></div>
        <div style={{ height: 5, width: '80%', borderRadius: 3, background: '#B6C6CE' }}></div>
        <div style={{ height: 5, width: '55%', borderRadius: 3, background: '#B6C6CE' }}></div>
      </div>
    </>
  )
  const cardBox: CSSProperties = { width: 150, height: 94, flex: 'none', borderRadius: 10, background: '#FFFFFF', border: '1px solid #B5D6D5', boxShadow: '0 1px 3px rgba(15,30,43,0.12)', padding: 10, boxSizing: 'border-box', display: 'flex', gap: 10 }

  return (
    <Shell active="registration" visitId={visitId} step={1}>
      <PageHeader title="Patient Registration" sub="Scan the Emirates ID, check the details, then add contact and visit info." />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <section style={{ ...sectionCard, flex: '2 1 520px', minWidth: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>Step 1 · Identity <span style={muted}>(from Emirates ID)</span></h2>
            {done && (
              <div role="status" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, fontWeight: 600, color: '#0A5E5D', background: '#E2F2F1', padding: '6px 10px', borderRadius: 999 }}>
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L19 7"></path></svg>
                {`${filled} details filled` + (checks.length ? ` · ${checks.length} to check` : '')}
              </div>
            )}
          </div>

          <div style={{ border: `1.5px dashed ${failed ? '#E8A39D' : done ? '#B5D6D5' : '#9FBFC9'}`, background: failed ? '#FEF6F5' : done ? '#F4FAFA' : '#F7FAFB', borderRadius: 12, padding: 18, display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
            {done && (imageHref
              ? <a href={imageHref} target="_blank" rel="noreferrer" title="Open the stored card image" aria-label={`Open the stored Emirates ID image ${fileName}`} style={cardBox}>{cardArt}</a>
              : <div aria-hidden="true" style={cardBox}>{cardArt}</div>)}
            {!done && (
              <div aria-hidden="true" style={{ width: 64, height: 64, flex: 'none', borderRadius: 14, background: failed ? '#FDECEC' : '#E2F2F1', color: failed ? '#B42318' : '#0E7C7B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"></rect><circle cx="9" cy="11" r="2.2"></circle><path d="M6.5 16c.6-1.4 1.5-2 2.5-2s1.9.6 2.5 2M14 10h4M14 13h3"></path></svg>
              </div>
            )}
            <div style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontWeight: 700, fontSize: 15, color: failed ? '#B42318' : '#0F1E2B' }}>{done ? zoneTitle + (fileName || 'the Emirates ID') : zoneTitle}</div>
              <div role={failed ? 'alert' : undefined} style={{ fontSize: 13, color: '#475569', lineHeight: 1.5 }}>{failed && scanMsg ? scanMsg : zoneText}</div>
              {reading && (
                <div role="progressbar" aria-label="Reading Emirates ID" aria-valuemin={0} aria-valuemax={100} aria-valuenow={60} style={{ height: 6, borderRadius: 3, background: '#D6E7E6', overflow: 'hidden', marginTop: 4 }}>
                  <div style={{ width: '60%', height: '100%', background: '#0E7C7B' }}></div>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <label style={{ ...pickBtn, background: '#0E7C7B', color: '#fff' }}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"></path></svg>
                {done || failed ? 'Replace image' : 'Upload image'}
                <input type="file" accept="image/jpeg,image/png,image/heic" onChange={onPick} disabled={reading} style={fileInput} />
              </label>
              <label style={{ ...pickBtn, border: '1px solid #0E7C7B', background: '#fff', color: '#0E7C7B', boxSizing: 'border-box' }}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"></path><circle cx="12" cy="13" r="3.5"></circle></svg>
                {done || failed ? 'Retake photo' : 'Take photo'}
                <input type="file" accept="image/*" capture="environment" onChange={onPick} disabled={reading} style={fileInput} />
              </label>
            </div>
          </div>

          <div className="f" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
            <div style={{ gridColumn: '1 / -1' }}><label htmlFor="name">Full name</label><div style={{ position: 'relative' }}><input id="name" className={auto} value={form.full_name} onChange={set('full_name')} placeholder={ph} />{checkBadge('full_name')}</div></div>
            <div><label htmlFor="eid">Emirates ID number</label><div style={{ position: 'relative' }}><input id="eid" className={auto} value={form.emirates_id} onChange={set('emirates_id')} placeholder="784-XXXX-XXXXXXX-X" />{checkBadge('emirates_id')}</div></div>
            <div>
              <label htmlFor="exp">ID expiry date</label>
              <div style={{ position: 'relative' }}>
                <input id="exp" className={auto} value={form.eid_expiry} onChange={set('eid_expiry')} placeholder="DD-MM-YYYY" />
                {exp && (
                  <span style={{ ...badge, background: expired ? '#FDECEC' : '#E2F2F1', color: expired ? '#B42318' : '#0A5E5D' }}>{expired ? 'EXPIRED' : 'Valid'}</span>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="nat">Nationality</label>
              <div style={{ position: 'relative' }}>
                <input id="nat" className={auto} value={form.nationality} onChange={set('nationality')} placeholder={ph} style={checks.includes('nationality') ? { borderColor: '#E5A54B' } : undefined} />
                {checkBadge('nationality')}
              </div>
            </div>
            <div><label htmlFor="dob">Date of birth</label><div style={{ position: 'relative' }}><input id="dob" className={auto} value={form.dob} onChange={set('dob')} placeholder="DD-MM-YYYY" />{checkBadge('dob')}</div></div>
            <div>
              <label htmlFor="gen">Gender</label>
              <select id="gen" className={auto} value={form.gender} onChange={set('gender')}><option value="">Select</option><option>Male</option><option>Female</option><option>Other</option></select>
            </div>
            <div><label htmlFor="sp">Specialization</label><select id="sp" value={form.specialization} onChange={set('specialization')}><option>PHYSIOTHERAPY</option></select></div>
          </div>

          <hr style={{ border: 0, borderTop: '1px solid #E5ECEF', margin: '4px 0' }} />

          <h2 style={{ margin: 0, fontSize: 17 }}>Contact &amp; visit <span style={muted}>(front desk)</span></h2>
          <div className="f" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
            <div><label htmlFor="mob">Mobile / WhatsApp *</label><input id="mob" value={form.mobile} onChange={set('mobile')} placeholder="+971 5X XXX XXXX" /></div>
            <div><label htmlFor="em">Email <span style={muted}>(optional)</span></label><input id="em" type="email" placeholder="For email receipts" value={form.email} onChange={set('email')} /></div>
            <div style={{ gridColumn: '1 / -1' }}><label htmlFor="ad">Address <span style={muted}>(optional)</span></label><input id="ad" value={form.address} onChange={set('address')} /></div>
            <div><label htmlFor="ec">Emergency contact</label><input id="ec" placeholder="Name and phone" value={form.emergency_contact} onChange={set('emergency_contact')} /></div>
            <div><label htmlFor="rd">Referring doctor</label><input id="rd" placeholder="External or internal referral" value={form.referring_doctor} onChange={set('referring_doctor')} /></div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="th">Assigned physiotherapist *</label>
              <select id="th" value={form.physio_id ?? ''} onChange={set('physio_id')}>
                <option value="">Choose physiotherapist…</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{staffLabel(s)}</option>)}
              </select>
            </div>
          </div>
        </section>

        <aside style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section style={{ background: '#0F2A3A', color: '#fff', borderRadius: 14, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: '#A9C4D1' }}>Patient ID / MPI</div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 28, fontWeight: 700 }}>{mpi || '—'}</div>
            <div style={{ background: '#fff', borderRadius: 8, padding: '12px 12px 8px' }}>
              <Bars height={44} color="#0F1E2B" stretch />
              <div style={{ textAlign: 'center', color: '#0F1E2B', fontSize: 11, letterSpacing: '.2em', marginTop: 4 }}>{mpi.replace(/-/g, '')}</div>
            </div>
            <div style={{ fontSize: 13, color: '#C9DBE3' }}>Generated automatically. New patient · first visit.</div>
          </section>

          <section style={{ ...sectionCard, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>Before you continue</h2>
            <ul style={{ margin: 0, paddingLeft: 18, color: '#334155', fontSize: 14, lineHeight: 1.6 }}>
              <li>Name matches the card</li>
              <li>ID is not expired</li>
              <li>Mobile number is on WhatsApp (used to send the bill)</li>
              <li>Physiotherapist is assigned</li>
            </ul>
          </section>

          {error && <ErrorAlert>{error}</ErrorAlert>}

          <button type="button" onClick={save} disabled={busy} style={primaryBtn}>
            Save &amp; continue to payment
            <ArrowRight />
          </button>
        </aside>
      </div>
    </Shell>
  )
}
