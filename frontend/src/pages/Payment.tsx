import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, type Mode, type Visit, type VisitView } from '../api'
import { ArrowRight, ErrorAlert, PageHeader, primaryBtn, sectionCard, Shell } from '../components/Shell'
import { useMasters } from '../masters'
import { aed, computeTotals, MODE_LABEL, titleCase } from '../money'

const MODES: { id: Mode; title: string; sub: string }[] = [
  { id: 'cash', title: MODE_LABEL.cash, sub: 'Default · patient pays the full bill' },
  { id: 'insurance', title: MODE_LABEL.insurance, sub: 'Insurer pays · when enrolled' },
  { id: 'split', title: MODE_LABEL.split, sub: 'Patient pays deductible / co-pay' },
]
const SAMPLE_BILL = 250
const muted = { fontWeight: 500, color: '#64748B' } as const
const hint = { margin: '0 0 12px', fontSize: 13, color: '#64748B' } as const

function chip(on: boolean) {
  return on
    ? { background: '#0E7C7B', color: '#FFFFFF', border: '1px solid #0E7C7B' }
    : { background: '#FFFFFF', color: '#334155', border: '1px solid #CBD5DC' }
}

type Ins = Pick<Visit, 'insurer' | 'tpa' | 'tier' | 'custom_policy' | 'member_card' | 'policy_no' | 'policy_expiry' | 'preapproval'>

export default function Payment() {
  const visitId = Number(useParams().id)
  const nav = useNavigate()
  const masters = useMasters()
  const [view, setView] = useState<VisitView | null>(null)
  const [mode, setMode] = useState<Mode>('cash')
  const [ins, setIns] = useState<Ins>({ insurer: '', tpa: '', tier: '', custom_policy: '', member_card: '', policy_no: '', policy_expiry: '', preapproval: '' })
  const [deductible, setDeductible] = useState('0.00')
  const [copay, setCopay] = useState('20 %')
  const [admin, setAdmin] = useState('0.00')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get<VisitView>(`/api/visits/${visitId}`).then((v) => {
      setView(v)
      const x = v.visit
      setMode(x.mode)
      setIns({ insurer: x.insurer, tpa: x.tpa, tier: x.tier, custom_policy: x.custom_policy, member_card: x.member_card, policy_no: x.policy_no, policy_expiry: x.policy_expiry, preapproval: x.preapproval })
      setDeductible(x.deductible.toFixed(2))
      setCopay(`${x.copay_pct} %`)
      setAdmin(x.admin_charge.toFixed(2))
    }).catch((e) => setError(e.message))
  }, [visitId])

  const tierList = (insurer: string) =>
    masters ? (masters.tiers.byInsurer[insurer] ?? masters.tiers.standard) : []
  const pickInsurer = (n: string) => setIns((s) => ({ ...s, insurer: n, tier: tierList(n)[0] ?? '' }))
  const setI = (k: keyof Ins) => (e: { target: { value: string } }) => setIns((s) => ({ ...s, [k]: e.target.value }))

  const num = (s: string) => { const n = parseFloat(s.replace(/[^\d.]/g, '')); return isNaN(n) ? 0 : n }
  const copayPct = num(copay)
  const ded = mode === 'split' ? num(deductible) : 0
  const t = computeTotals([{ qty: 1, rate: SAMPLE_BILL, discount: 0 }], mode, 0, ded, copayPct, num(admin))
  const split = [
    { label: 'Self-pay', value: aed(t.self_pay) },
    { label: 'Deductible', value: aed(t.deductible) },
    { label: 'Co-pay' + (mode === 'split' ? ` (${copayPct}%)` : ''), value: aed(t.copay) },
    { label: 'Admin charge', value: aed(t.admin_charge) },
    { label: 'Payer (insurance) share', value: aed(t.payer_payable) },
  ]

  async function save() {
    setBusy(true); setError(null)
    try {
      await api.put(`/api/visits/${visitId}/payment`, {
        mode, ...ins, deductible: ded, copay_pct: copayPct, admin_charge: num(admin),
      })
      nav(`/visit/${visitId}/services`)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const p = view?.patient
  const sub = p ? `${p.full_name} · ${p.mpi} · ${titleCase(p.specialization)}` : ' '
  const chipBtn = { padding: '8px 14px', fontSize: 13, fontWeight: 600 } as const

  return (
    <Shell active="payment" visitId={visitId} step={2}>
      <PageHeader title="How will this visit be paid?" sub={sub} />

      <div role="group" aria-label="Billing mode" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
        {MODES.map((m) => {
          const on = m.id === mode
          return (
            <button key={m.id} type="button" aria-pressed={on} onClick={() => setMode(m.id)} style={{ fontFamily: 'inherit', fontSize: 'inherit', textAlign: 'left', cursor: 'pointer', padding: '16px 18px', borderRadius: 12, border: `2px solid ${on ? '#0E7C7B' : '#DDE5EA'}`, background: on ? '#EEF6F6' : '#FFFFFF', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontWeight: 700, fontSize: 15, color: '#0F1E2B' }}>{m.title}</span>
              <span style={{ fontSize: 13, color: '#475569' }}>{m.sub}</span>
            </button>
          )
        })}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <section style={{ ...sectionCard, flex: '2 1 520px', minWidth: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 22 }}>
          {mode === 'cash' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h2 style={{ margin: 0, fontSize: 17 }}>Cash (self-pay)</h2>
              <p style={{ margin: 0, color: '#334155', fontSize: 15, lineHeight: 1.55 }}>No insurance needed. The patient pays the full bill at the desk by cash, card, bank transfer or payment link.</p>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '14px 16px', borderRadius: 10, background: '#F4F7F8', border: '1px dashed #C3CFD6', color: '#475569', fontSize: 14 }}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="10" width="16" height="10" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path></svg>
                Insurance details are hidden in Cash mode. Switch mode once the clinic is enrolled with an insurer.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
              <div>
                <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>1 · Insurance company</h2>
                <p style={hint}>Pick from the UAE master list.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {masters?.insurers.map((n) => (
                    <button key={n} type="button" className="chip" aria-pressed={n === ins.insurer} onClick={() => pickInsurer(n)} style={{ ...chipBtn, borderRadius: 999, ...chip(n === ins.insurer) }}>{n}</button>
                  ))}
                </div>
              </div>
              <div>
                <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>2 · TPA / Claims administrator</h2>
                <p style={hint}>Optional. Choose Direct / None if the insurer handles claims itself.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {masters?.tpas.map((n) => (
                    <button key={n} type="button" className="chip" aria-pressed={n === ins.tpa} onClick={() => setIns((s) => ({ ...s, tpa: n }))} style={{ ...chipBtn, borderRadius: 999, ...chip(n === ins.tpa) }}>{n}</button>
                  ))}
                </div>
              </div>
              <div>
                <h2 style={{ margin: '0 0 4px', fontSize: 17 }}>3 · Policy / Network tier <span style={muted}>{`for ${ins.insurer || '—'}`}</span></h2>
                <p style={hint}>This list changes with the insurer.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {tierList(ins.insurer).map((n) => (
                    <button key={n} type="button" className="chip" aria-pressed={n === ins.tier} onClick={() => setIns((s) => ({ ...s, tier: n }))} style={{ ...chipBtn, borderRadius: 8, ...chip(n === ins.tier) }}>{n}</button>
                  ))}
                </div>
                {ins.tier === 'Custom / Other' && (
                  <div className="f" style={{ marginTop: 12 }}><label htmlFor="cp">Custom policy name</label><input id="cp" placeholder="Type the plan name from the card" value={ins.custom_policy} onChange={setI('custom_policy')} /></div>
                )}
              </div>

              <hr style={{ border: 0, borderTop: '1px solid #E5ECEF', margin: 0 }} />

              <div>
                <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>4 · Card &amp; policy details</h2>
                <div className="f" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
                  <div><label htmlFor="mc">Member card number</label><input id="mc" value={ins.member_card} onChange={setI('member_card')} /></div>
                  <div><label htmlFor="pg">Policy / group number</label><input id="pg" value={ins.policy_no} onChange={setI('policy_no')} /></div>
                  <div><label htmlFor="pe">Policy expiry date</label><input id="pe" value={ins.policy_expiry} onChange={setI('policy_expiry')} placeholder="DD-MM-YYYY" /></div>
                  <div><label htmlFor="pa">Pre-approval code <span style={muted}>(optional)</span></label><input id="pa" placeholder="If the insurer requires it" value={ins.preapproval} onChange={setI('preapproval')} /></div>
                  {mode === 'split' && <div><label htmlFor="dd">Deductible (AED)</label><input id="dd" value={deductible} onChange={(e) => setDeductible(e.target.value)} /></div>}
                  {mode === 'split' && <div><label htmlFor="cpy">Co-pay</label><input id="cpy" value={copay} onChange={(e) => setCopay(e.target.value)} /></div>}
                  <div><label htmlFor="adm">Admin charge (AED)</label><input id="adm" value={admin} onChange={(e) => setAdmin(e.target.value)} /></div>
                </div>
              </div>
            </div>
          )}
        </section>

        <aside style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section style={{ ...sectionCard, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: '#64748B' }}>{`Who pays what · sample bill AED ${SAMPLE_BILL.toFixed(2)}`}</div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {split.map((r) => (
                <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #EEF2F4', fontSize: 14 }}>
                  <span style={{ color: '#475569' }}>{r.label}</span><span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{r.value}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <div style={{ background: '#0F2A3A', color: '#fff', borderRadius: 10, padding: 14 }}>
                <div style={{ fontSize: 12, color: '#C9DBE3' }}>Patient pays</div>
                <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700 }}>{aed(t.patient_payable)}</div>
              </div>
              <div style={{ background: '#E2F2F1', color: '#0A5E5D', borderRadius: 10, padding: 14 }}>
                <div style={{ fontSize: 12 }}>Insurance pays</div>
                <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700 }}>{aed(t.payer_payable)}</div>
              </div>
            </div>
          </section>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <button type="button" onClick={save} disabled={busy} style={primaryBtn}>
            Continue to services
            <ArrowRight />
          </button>
          <Link to={`/visit/${visitId}/registration`} style={{ textAlign: 'center', fontSize: 14, fontWeight: 600, padding: 10 }}>Back to patient details</Link>
        </aside>
      </div>
    </Shell>
  )
}
