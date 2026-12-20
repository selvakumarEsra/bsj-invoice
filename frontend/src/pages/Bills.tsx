import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { PageHeader, sectionCard, Shell } from '../components/Shell'
import { aed, fmtDate, MODE_LABEL } from '../money'

interface Bill {
  id: number; receipt_no: string; encounter_no: string; receipt_at: string | null
  patient: string; mpi: string; mode: keyof typeof MODE_LABEL; patient_payable: number
}

export default function Bills() {
  const [bills, setBills] = useState<Bill[] | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => { api.get<Bill[]>('/api/bills').then(setBills) }, [])
  const needle = q.trim().toLowerCase()
  const shown = (bills ?? []).filter((b) => !needle || [b.patient, b.mpi, b.receipt_no, b.encounter_no].some((x) => x.toLowerCase().includes(needle)))

  return (
    <Shell active="bills">
      <PageHeader title="Bill copies" sub="Reopen and reprint any saved tax invoice.">
        <div className="f" style={{ width: 300, maxWidth: '100%' }}>
          <label htmlFor="q">Search</label>
          <input id="q" placeholder="Patient, MPI, receipt or encounter no" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </PageHeader>
      <div style={{ ...sectionCard, padding: 22 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="t" style={{ width: '100%', minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col">Receipt no</th>
                <th scope="col">Date</th>
                <th scope="col">Patient</th>
                <th scope="col">MPI</th>
                <th scope="col">Mode</th>
                <th scope="col" style={{ textAlign: 'right' }}>Patient payable</th>
                <th scope="col"><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Open</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id}>
                  <td className="mono">{b.receipt_no}</td>
                  <td className="mono">{b.receipt_at ? fmtDate(b.receipt_at) : '—'}</td>
                  <th scope="row" style={{ fontWeight: 600 }}>{b.patient}</th>
                  <td className="mono" style={{ color: '#64748B' }}>{b.mpi}</td>
                  <td>{MODE_LABEL[b.mode]}</td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>{aed(b.patient_payable)}</td>
                  <td style={{ textAlign: 'right' }}><Link to={`/visit/${b.id}/bill`} style={{ fontWeight: 600, fontSize: 14 }}>Open</Link></td>
                </tr>
              ))}
              {bills && shown.length === 0 && (
                <tr><td colSpan={7} style={{ color: '#64748B', textAlign: 'center', padding: 28 }}>No bill copies yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Shell>
  )
}
