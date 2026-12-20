import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type VisitView } from '../api'
import { Bars } from '../components/Barcode'
import { useMasters } from '../masters'
import { clinicFooter, fmtDate, fmtTime, lineTotal, orPh } from '../money'

const h = (s: string) => ({ fontSize: 12, fontWeight: 700, color: '#0F2A3A', letterSpacing: '.04em', textTransform: 'uppercase' as const, ...(s ? { marginBottom: 6 } : {}) })
const n2 = (v: number) => v.toFixed(2)

export default function BillCopy() {
  const visitId = Number(useParams().id)
  const masters = useMasters()
  const [v, setV] = useState<VisitView | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    document.body.classList.add('bill-body')
    return () => document.body.classList.remove('bill-body')
  }, [])
  useEffect(() => { api.get<VisitView>(`/api/visits/${visitId}`).then(setV).catch((e) => setErr(e.message)) }, [visitId])
  useEffect(() => { if (v) document.title = `Bill ${v.visit.receipt_no ?? v.visit.encounter_no} – Elite BSJ` }, [v])

  if (err) return <div style={{ padding: 40 }}>{err}</div>
  if (!v || !masters) return null
  const st = masters.settings
  const { visit, patient, totals: t } = v
  const receiptAt = visit.receipt_at
  const vat = visit.vat_rate

  return (
    <>
      <div className="bill-toolbar">
        <button type="button" onClick={() => window.print()} style={{ border: 0, background: '#0E7C7B', color: '#fff' }}>Print bill copy</button>
        <Link to={`/visit/${visitId}/services`} style={{ border: '1px solid #0E7C7B', background: '#fff' }}>Back to billing</Link>
        <Link to="/bills" style={{ border: '1px solid #CBD5DC', background: '#fff', color: '#334155' }}>All bill copies</Link>
        <Link to="/visit/new/registration" style={{ border: '1px solid #CBD5DC', background: '#fff', color: '#334155' }}>New patient</Link>
      </div>

      <div className="bill bill-sheet" style={{ width: 794, height: 1123, boxSizing: 'border-box', padding: '44px 48px', display: 'flex', flexDirection: 'column', gap: 18, background: '#fff', color: '#111827' }}>
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingBottom: 14, borderBottom: '2px solid #0F2A3A' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, width: 210 }}>
            <img src="/logo.png" alt="Elite BSJ logo" style={{ width: 72, height: 72, borderRadius: '50%', display: 'block', flex: 'none' }} />
            <div>
              <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 16, color: '#0F2A3A', lineHeight: 1.2 }}>Elite BSJ</div>
              <div style={{ fontSize: 12, color: '#374151', lineHeight: 1.35 }}>Bone, Spine, Joint &amp; Physiotherapy Center · Ajman</div>
            </div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <h1 style={{ margin: 0, fontFamily: "'Space Grotesk', sans-serif", fontSize: 26, letterSpacing: '.06em', color: '#0F2A3A' }}>TAX INVOICE</h1>
            <div style={{ fontSize: 12, color: '#374151', marginTop: 2 }}>{`Bill Copy · TRN: ${orPh(st.clinic_trn, '[TRN number]')}`}</div>
          </div>
          <div style={{ width: 210, display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ width: 92, height: 92, borderRadius: '50%', border: '1.5px dashed #9CA3AF', color: '#6B7280', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>Clinic<br />stamp</div>
          </div>
        </header>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 24, padding: '14px 16px', border: '1px solid #D1D5DB', borderRadius: 6 }}>
          <dl className="kv" style={{ margin: 0 }}>
            <dt>Patient name</dt><dd>{patient.full_name}</dd>
            <dt>Encounter no</dt><dd className="mono">{visit.encounter_no}</dd>
            <dt>Receipt no</dt><dd className="mono">{visit.receipt_no ?? '—'}</dd>
            <dt>Doctor / Dept</dt><dd>{v.doctor ? `${v.doctor.name} / ${v.doctor.department}` : '—'}</dd>
          </dl>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <dl className="kv" style={{ margin: 0 }}>
              <dt>MPI number</dt><dd className="mono">{patient.mpi}</dd>
              <dt>Visit date</dt><dd className="mono">{fmtDate(visit.visit_date)}</dd>
              <dt>Receipt date</dt><dd className="mono">{receiptAt ? fmtDate(receiptAt) : '—'}</dd>
              <dt>Specialization</dt><dd>{patient.specialization}</dd>
            </dl>
            <div role="img" aria-label={`MPI barcode ${patient.mpi.replace(/-/g, '')}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
              <Bars height={34} color="#111827" />
              <div style={{ fontSize: 12, letterSpacing: '.18em', color: '#374151' }}>{patient.mpi.replace(/-/g, '')}</div>
            </div>
          </div>
        </section>

        <table className="t" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: '6%' }}>#</th>
              <th scope="col" style={{ width: '52%' }}>Description</th>
              <th scope="col" style={{ width: '10%', textAlign: 'center' }}>Qty</th>
              <th scope="col" style={{ width: '16%', textAlign: 'right' }}>Rate (AED)</th>
              <th scope="col" style={{ width: '16%', textAlign: 'right' }}>Amount (AED)</th>
            </tr>
          </thead>
          <tbody>
            {v.lines.map((l, i) => (
              <tr key={i}>
                <td className="mono">{i + 1}</td>
                <th scope="row" style={{ fontWeight: 600 }}>{l.description}{l.discount > 0 && <span style={{ fontWeight: 400, color: '#4B5563' }}> (discount {n2(l.discount)})</span>}</th>
                <td className="mono" style={{ textAlign: 'center' }}>{l.qty}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{n2(l.rate)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{n2(lineTotal(l.qty, l.rate, l.discount))}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <section style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ padding: '12px 14px', borderRadius: 6, background: '#F3F7F7', border: '1px solid #D1D5DB' }}>
              <div style={h('')}>Total current receipt amount</div>
              <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{v.paidInWords}</div>
            </div>
            <div>
              <div style={h('mb')}>Current payment details</div>
              <table className="t" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '40%' }}>Mode</th>
                    <th scope="col" style={{ width: '30%' }}>Reference</th>
                    <th scope="col" style={{ width: '30%', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{visit.payment_method}</td>
                    <td style={{ color: '#4B5563' }}>{visit.payment_ref || '—'}</td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{n2(t.paid_now)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ width: 290, flex: 'none', border: '1px solid #9CA3AF', borderRadius: 6, padding: '10px 14px' }}>
            <div className="sum"><span>Deductible</span><span className="mono">{n2(t.deductible)}</span></div>
            <div className="sum"><span>Co-pay</span><span className="mono">{n2(t.copay)}</span></div>
            <div className="sum"><span>Adm charge</span><span className="mono">{n2(t.admin_charge)}</span></div>
            <div className="sum"><span>Self-pay</span><span className="mono">{n2(t.self_pay)}</span></div>
            <div className="sum"><span>{`Tax amount (VAT ${vat}%)`}</span><span className="mono">{n2(t.tax)}</span></div>
            <div className="sum" style={{ borderTop: '1px solid #D1D5DB', marginTop: 4, paddingTop: 8, fontWeight: 700 }}><span style={{ color: '#111827' }}>Patient payable</span><span className="mono">{n2(t.patient_payable)}</span></div>
            <div className="sum"><span>Payer payable</span><span className="mono">{n2(t.payer_payable)}</span></div>
            <div className="sum"><span>Current paid amount</span><span className="mono">{n2(t.paid_now)}</span></div>
            <div className="sum"><span>Payer balance due</span><span className="mono">{n2(t.payer_balance)}</span></div>
            <div className="sum" style={{ background: '#0F2A3A', color: '#fff', margin: '6px -14px -10px', padding: '9px 14px', borderRadius: '0 0 5px 5px', fontWeight: 700 }}><span style={{ color: '#fff' }}>Patient balance due</span><span className="mono">{`AED ${n2(t.patient_balance)}`}</span></div>
          </div>
        </section>

        <div style={{ flex: 1 }}></div>

        <footer style={{ borderTop: '2px solid #0F2A3A', paddingTop: 12, display: 'flex', justifyContent: 'space-between', gap: 24, fontSize: 12, color: '#374151', lineHeight: 1.55 }}>
          <div>
            <div style={{ fontWeight: 700, color: '#0F2A3A' }}>{orPh(st.clinic_name, '[Clinic name]')}</div>
            <div>{clinicFooter(st)[0]}</div>
            <div>{clinicFooter(st)[1]}</div>
          </div>
          <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
            <div>{`Printed: ${receiptAt ? `${fmtDate(receiptAt)} · ${fmtTime(receiptAt)}` : '—'}`}</div>
            <div>{`Cashier: ${v.cashier ?? '[Cashier name]'}`}</div>
            <div>Page 1 of 1</div>
          </div>
        </footer>
      </div>
    </>
  )
}
