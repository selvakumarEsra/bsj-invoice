import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, type Line, type VisitView } from '../api'
import { ArrowRight, ErrorAlert, PageHeader, primaryBtn, sectionCard, Shell } from '../components/Shell'
import { useMasters } from '../masters'
import { aed, amountInWords, computeTotals, lineTotal, MODE_LABEL, r2 } from '../money'

const METHODS = ['Cash', 'Card', 'Bank transfer', 'Online link'] as const
type Item = Line & { uid: number }
type FormState = { type: string; desc: string; qty: string; rate: string; disc: string }

export default function Services() {
  const visitId = Number(useParams().id)
  const nav = useNavigate()
  const masters = useMasters()
  const uid = useRef(1)
  const [view, setView] = useState<VisitView | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [doctor, setDoctor] = useState<string>('')
  const [method, setMethod] = useState<string>('Cash')
  const [ref, setRef] = useState('')
  const [paid, setPaid] = useState<string | null>(null) // null → follow patient payable
  const [form, setForm] = useState<FormState>({ type: 'ELEC', desc: '', qty: '1', rate: '0', disc: '0' })
  const [formError, setFormError] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const svc = (key: string) => masters?.services.find((s) => s.key === key)
  const blankForm = (type: string): FormState => {
    const p = svc(type)
    return { type, desc: p?.description ?? '', qty: '1', rate: String(p?.rate ?? 0), disc: '0' }
  }

  useEffect(() => {
    if (masters) setForm(blankForm(masters.services.some((s) => s.key === 'ELEC') ? 'ELEC' : masters.services[0]?.key ?? 'OTHER'))
    /* eslint-disable-next-line */
  }, [masters])

  useEffect(() => {
    api.get<VisitView>(`/api/visits/${visitId}`).then((v) => {
      setView(v)
      setItems(v.lines.map((l) => ({ ...l, uid: uid.current++ })))
      setDoctor(v.visit.doctor_id ? String(v.visit.doctor_id) : '')
      setMethod(v.visit.payment_method || 'Cash')
      setRef(v.visit.payment_ref)
      const auto = v.visit.paid_now == null || Math.abs(v.visit.paid_now - v.totals.patient_payable) < 0.005
      setPaid(auto ? null : v.visit.paid_now!.toFixed(2))
    }).catch((e) => setError(e.message))
  }, [visitId])

  const v = view?.visit
  const vat = v?.vat_rate ?? 0
  const paidNum = paid === null ? null : (parseFloat(paid) || 0)
  const t = computeTotals(items, v?.mode ?? 'cash', vat, v?.deductible ?? 0, v?.copay_pct ?? 0, v?.admin_charge ?? 0, paidNum)

  const addItem = (code: string, description: string, qty: number, rate: number, discount: number) =>
    setItems((xs) => [...xs, { uid: uid.current++, code, description, qty, rate, discount }])

  function onAdd(e: FormEvent) {
    e.preventDefault()
    const fq = Number(form.qty), fr = Number(form.rate), fd = Number(form.disc) || 0
    if (!form.desc.trim()) return setFormError('Add a description for the bill.')
    if (!(fq >= 1) || Math.floor(fq) !== fq) return setFormError('Quantity must be a whole number, 1 or more.')
    if (!(fr >= 0) || form.rate === '') return setFormError('Enter a rate in AED.')
    if (fd < 0 || fd > fq * fr) return setFormError('Discount can’t be more than the line amount.')
    addItem(svc(form.type)?.code ?? 'PT-OTH', form.desc.trim(), fq, fr, fd)
    setForm(blankForm(form.type))
    setFormError('')
  }
  const setF = (k: keyof FormState) => (e: { target: { value: string } }) => { setForm((f) => ({ ...f, [k]: e.target.value })); setFormError('') }

  async function save() {
    setBusy(true); setError(null)
    try {
      await api.put(`/api/visits/${visitId}/services`, {
        doctor_id: doctor ? Number(doctor) : null,
        lines: items.map(({ uid: _u, ...l }) => l),
        payment_method: method, payment_ref: ref,
        paid_now: paidNum,
      })
      nav(`/visit/${visitId}/bill`)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const fq = Number(form.qty), fr = Number(form.rate), fd = Number(form.disc) || 0
  const formTotal = Math.max(0, (fq || 0) * (fr || 0) - fd).toFixed(2)
  const rows = [
    { label: 'Subtotal', value: aed(t.subtotal) },
    { label: 'Deductible', value: aed(t.deductible) },
    { label: 'Co-pay', value: aed(t.copay) },
    { label: 'Admin charge', value: aed(t.admin_charge) },
    { label: 'Self-pay', value: aed(t.self_pay) },
    { label: `Tax (VAT ${vat}%)`, value: aed(t.tax) },
    { label: 'Payer payable', value: aed(t.payer_payable) },
  ]
  const p = view?.patient
  const methodBtn = (on: boolean) => ({
    fontFamily: 'inherit', fontSize: 14, fontWeight: 600, minHeight: 44, padding: '0 18px', borderRadius: 8, cursor: 'pointer',
    border: `1px solid ${on ? '#0E7C7B' : '#CBD5DC'}`, background: on ? '#0E7C7B' : '#fff', color: on ? '#fff' : '#334155',
  })

  return (
    <Shell active="services" visitId={visitId} step={3}>
      <PageHeader title="Services & bill" sub={p && v ? <>{`${p.full_name} · ${p.mpi} · `}<strong style={{ color: '#0A5E5D' }}>{MODE_LABEL[v.mode]}</strong>{` · Encounter ${v.encounter_no}`}</> : ' '}>
        <div className="f" style={{ width: 300, maxWidth: '100%' }}>
          <label htmlFor="doc">Doctor / Physiotherapist</label>
          <select id="doc" value={doctor} onChange={(e) => setDoctor(e.target.value)}>
            <option value="">Choose doctor…</option>
            {masters?.staff.map((s) => <option key={s.id} value={s.id}>{s.name} – {s.department}</option>)}
          </select>
        </div>
      </PageHeader>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <section style={{ flex: '2 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ ...sectionCard, padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, fontSize: 17 }}>What was done today</h2>
              <span style={{ fontSize: 13, color: '#64748B' }}>Quick add</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {masters?.services.filter((s) => s.quick_add).map((s) => (
                <button key={s.key} type="button" onClick={() => addItem(s.code, s.description, 1, s.rate, 0)} style={{ fontFamily: 'inherit', fontSize: 13, fontWeight: 600, minHeight: 40, padding: '0 14px', borderRadius: 8, border: '1px dashed #8FB9B8', background: '#F4FAFA', color: '#0A5E5D', cursor: 'pointer' }}>+ {s.short}</button>
              ))}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="t" style={{ width: '100%', minWidth: 660 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '13%' }}>Code</th>
                    <th scope="col" style={{ width: '35%' }}>Service</th>
                    <th scope="col" style={{ width: '8%', textAlign: 'center' }}>Qty</th>
                    <th scope="col" style={{ width: '12%', textAlign: 'right' }}>Rate (AED)</th>
                    <th scope="col" style={{ width: '11%', textAlign: 'right' }}>Discount</th>
                    <th scope="col" style={{ width: '13%', textAlign: 'right' }}>Line total</th>
                    <th scope="col" style={{ width: '8%' }}><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Remove</span></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => (
                    <tr key={it.uid}>
                      <td style={{ color: '#64748B' }}>{it.code}</td>
                      <th scope="row" style={{ fontWeight: 600 }}>{it.description}</th>
                      <td className="mono" style={{ textAlign: 'center' }}>{it.qty}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{it.rate.toFixed(2)}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{it.discount.toFixed(2)}</td>
                      <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{lineTotal(it.qty, it.rate, it.discount).toFixed(2)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" onClick={() => setItems((xs) => xs.filter((x) => x.uid !== it.uid))} aria-label={`Remove ${it.description}`} style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid #E2E8F0', background: '#fff', color: '#64748B', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
                          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"></path></svg>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td><br /></td>
                    <th scope="row" style={{ fontWeight: 700 }}>{`Subtotal · ${items.length} items`}</th>
                    <td><br /></td>
                    <td><br /></td>
                    <td><br /></td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{t.subtotal.toFixed(2)}</td>
                    <td><br /></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <form noValidate onSubmit={onAdd} style={{ margin: 0, padding: 16, borderRadius: 10, background: '#F6FAFA', border: '1px solid #D6E7E6', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h3 style={{ margin: 0, fontSize: 15 }}>Add a service</h3>
              <div className="f" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12, alignItems: 'end' }}>
                <div style={{ gridColumn: 'span 2' }}>
                  <label htmlFor="svc">Service type</label>
                  <select id="svc" value={form.type} onChange={(e) => { setForm(blankForm(e.target.value)); setFormError('') }}>
                    {masters?.services.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: 'span 2' }}>
                  <label htmlFor="desc">Description on bill</label>
                  <input id="desc" value={form.desc} onChange={setF('desc')} placeholder="e.g. Dry needling" />
                </div>
                <div><label htmlFor="q">Quantity</label><input id="q" type="number" min="1" value={form.qty} onChange={setF('qty')} /></div>
                <div><label htmlFor="r">Rate (AED)</label><input id="r" type="number" min="0" step="0.01" value={form.rate} onChange={setF('rate')} /></div>
                <div><label htmlFor="d">Discount (AED)</label><input id="d" type="number" min="0" step="0.01" value={form.disc} onChange={setF('disc')} /></div>
                <button type="submit" style={{ height: 44, borderRadius: 8, border: 0, background: '#0E7C7B', color: '#fff', fontFamily: 'inherit', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>+ Add to bill</button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
                <span style={{ color: '#475569' }}>Line total: <strong className="mono" style={{ color: '#0F1E2B' }}>{`AED ${formTotal}`}</strong></span>
                {formError && <span role="alert" style={{ color: '#B42318', fontWeight: 600 }}>{formError}</span>}
              </div>
            </form>
          </div>

          <div style={{ ...sectionCard, padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>Payment received now</h2>
            <div role="group" aria-label="Payment method" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {METHODS.map((m) => <button key={m} type="button" aria-pressed={m === method} onClick={() => setMethod(m)} style={methodBtn(m === method)}>{m}</button>)}
            </div>
            <div className="f" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
              <div><label htmlFor="amt">Amount paid now (AED)</label><input id="amt" inputMode="decimal" value={paid ?? t.patient_payable.toFixed(2)} onChange={(e) => setPaid(e.target.value)} onBlur={() => { if (paid !== null && r2(parseFloat(paid) || 0) === t.patient_payable) setPaid(null) }} /></div>
              <div><label htmlFor="ref">Reference <span style={{ fontWeight: 500, color: '#64748B' }}>(card / transfer)</span></label><input id="ref" placeholder="Last 4 digits or transfer ref" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
            </div>
            <div style={{ fontSize: 14, color: '#334155', background: '#F4F7F8', borderRadius: 8, padding: '12px 14px' }}><span style={{ color: '#64748B' }}>In words:</span> <strong>{amountInWords(t.paid_now)}</strong></div>
          </div>
        </section>

        <aside style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section style={{ ...sectionCard, padding: 22, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Bill summary</h2>
            {rows.map((r) => (
              <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 14 }}>
                <span style={{ color: '#475569' }}>{r.label}</span><span className="mono" style={{ fontWeight: 600 }}>{r.value}</span>
              </div>
            ))}
            <div style={{ borderTop: '1px solid #E5ECEF', marginTop: 6, paddingTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontWeight: 700 }}>Patient payable</span>
              <span className="mono" style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 24, fontWeight: 700 }}>{aed(t.patient_payable)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 14 }}><span style={{ color: '#475569' }}>Paid now</span><span className="mono" style={{ fontWeight: 600 }}>{aed(t.paid_now)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', marginTop: 4, borderRadius: 8, background: t.patient_balance > 0 ? '#FDECEC' : '#E2F2F1', color: t.patient_balance > 0 ? '#B42318' : '#0A5E5D', fontWeight: 700 }}>
              <span>Patient balance due</span><span className="mono">{aed(t.patient_balance)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 13, color: '#64748B' }}><span>Payer balance due</span><span className="mono">{aed(t.payer_balance)}</span></div>
          </section>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <button type="button" onClick={save} disabled={busy} style={primaryBtn}>
            Save &amp; create bill copy
            <ArrowRight />
          </button>
          <Link to={`/visit/${visitId}/payment`} style={{ textAlign: 'center', fontSize: 14, fontWeight: 600, padding: 10 }}>Back to payment mode</Link>
        </aside>
      </div>
    </Shell>
  )
}
