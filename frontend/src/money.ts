// Client-side mirror of backend/app/billing.py for live totals while editing.
import type { Mode, Totals } from './api'

export const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100
export const aed = (v: number) => 'AED ' + v.toFixed(2)
export const lineTotal = (qty: number, rate: number, disc: number) => r2(Math.max(0, qty * rate - disc))

export function computeTotals(
  lines: { qty: number; rate: number; discount: number }[],
  mode: Mode, vatRate: number,
  deductible = 0, copayPct = 0, adminCharge = 0, paidNow: number | null = null,
): Totals {
  const sub = r2(lines.reduce((s, l) => s + lineTotal(l.qty, l.rate, l.discount), 0))
  const tax = r2(sub * vatRate / 100)
  let ded = 0, cop = 0, adm = 0, selfPay = 0, payer = 0
  if (mode === 'cash') {
    selfPay = sub
  } else {
    ded = r2(Math.min(deductible, sub))
    cop = mode === 'split' ? r2(Math.min(sub * copayPct / 100, sub - ded)) : 0
    adm = r2(adminCharge)
    payer = r2(sub - ded - cop)
  }
  const patient = r2(selfPay + ded + cop + adm + tax)
  const paid = paidNow === null ? patient : r2(paidNow)
  return {
    subtotal: sub, deductible: ded, copay: cop, admin_charge: adm, self_pay: selfPay, tax,
    payer_payable: payer, patient_payable: patient, paid_now: paid,
    patient_balance: r2(patient - paid), payer_balance: payer,
  }
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function under1000(x: number): string {
  let s = ''
  if (x >= 100) { s += ONES[Math.floor(x / 100)] + ' Hundred'; x %= 100; if (x) s += ' ' }
  if (x >= 20) { s += TENS[Math.floor(x / 10)]; if (x % 10) s += '-' + ONES[x % 10] }
  else if (x) s += ONES[x]
  return s
}

export function amountInWords(v: number): string {
  const cents = Math.round(v * 100)
  let whole = Math.floor(cents / 100)
  const fils = cents % 100
  const parts: string[] = []
  if (whole >= 1_000_000) { parts.push(under1000(Math.floor(whole / 1_000_000)) + ' Million'); whole %= 1_000_000 }
  if (whole >= 1000) { parts.push(under1000(Math.floor(whole / 1000)) + ' Thousand'); whole %= 1000 }
  if (whole) parts.push(under1000(whole))
  let s = 'AED ' + (parts.join(' ') || 'Zero')
  if (fils) s += ' and ' + under1000(fils) + ' Fils'
  return s + ' only'
}

export const MODE_LABEL: Record<Mode, string> = {
  cash: 'Cash (self-pay)',
  insurance: 'Insurance (direct billing)',
  split: 'Insurance + co-pay',
}

/** 'DD-MM-YYYY' → Date (local) or null. */
export function parseDmy(s: string): Date | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s.trim())
  if (!m) return null
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
  return isNaN(d.getTime()) ? null : d
}

const pad = (n: number) => String(n).padStart(2, '0')
export const fmtDate = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); if (m) return `${m[3]}-${m[2]}-${m[1]}`; const d = new Date(iso); return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}` }
export const fmtTime = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
export const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()


/** Value or its bracketed placeholder, as the design prints unset clinic details. */
export const orPh = (v: string | undefined, ph: string) => (v && v.trim() ? v.trim() : ph)

/** Bill footer address + contact lines from the clinic settings (REQ-BSJ-012). */
export function clinicFooter(c: Record<string, string | undefined>): [string, string] {
  return [
    `${orPh(c.clinic_street, '[Street / area]')}, ${orPh(c.clinic_emirate, 'Ajman, UAE')} · P.O. Box ${orPh(c.clinic_po_box, '[number]')}`,
    `Phone / WhatsApp: ${orPh(c.clinic_phone, '[+971 number]')} · ${orPh(c.clinic_email, '[email address]')}`,
  ]
}
