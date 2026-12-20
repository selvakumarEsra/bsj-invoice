export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (r.status === 401 && !url.endsWith('/auth/login')) {
    if (!location.pathname.startsWith('/login')) location.assign('/login')
  }
  if (!r.ok) {
    let msg = r.status === 413 ? 'That file is too large.' : r.statusText
    try {
      const j = await r.json()
      msg = typeof j.detail === 'string' ? j.detail : 'Please check the highlighted values.'
    } catch { /* ignore */ }
    throw new ApiError(r.status, msg)
  }
  return r.json()
}

export const api = {
  get: <T,>(u: string) => req<T>('GET', u),
  post: <T,>(u: string, b?: unknown) => req<T>('POST', u, b ?? {}),
  put: <T,>(u: string, b: unknown) => req<T>('PUT', u, b),
  del: <T,>(u: string) => req<T>('DELETE', u),
}

/** Uploaded Emirates ID image as sent to the API (base64 data URL). REQ-BSJ-008 */
export interface EidImage { name: string; mime: string; data: string }
export function readImage(f: File): Promise<EidImage> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve({ name: f.name, mime: f.type || 'application/octet-stream', data: String(fr.result) })
    fr.onerror = () => reject(new Error('Couldn’t open that file.'))
    fr.readAsDataURL(f)
  })
}

export interface Me { id: number; username: string; display_name: string; role: 'Admin' | 'Cashier' }
export interface Staff { id: number; name: string; department: string; is_physio: boolean; licence?: string; mobile?: string }
/** Dropdown text: physiotherapists by name, doctors as "name – department". */
export const staffLabel = (s: Staff) => s.department === 'Physiotherapy' ? s.name : `${s.name} – ${s.department}`
export interface ServiceItem { id: number; key: string; code: string; description: string; short: string; label: string; rate: number; quick_add: boolean; kind: string; sessions: number }
export interface Masters {
  insurers: string[]
  tpas: string[]
  tiers: { standard: string[]; byInsurer: Record<string, string[]> }
  services: ServiceItem[]
  staff: Staff[]
  settings: Record<string, string>
}
export interface Patient {
  id: number; mpi: string; full_name: string; emirates_id: string; eid_expiry: string
  nationality: string; dob: string; gender: string; specialization: string; scanned: boolean
  mobile: string; email: string; address: string; emergency_contact: string
  referring_doctor: string; physio_id: number | null
  usual_payment: 'Cash' | 'Insurance'; insurer: string; card_no: string
  eid_image_name: string; eid_image_mime: string; eid_check: string; has_eid_image: boolean; created_at: string
}
export type Mode = 'cash' | 'insurance' | 'split'
export interface Visit {
  id: number; patient_id: number; encounter_no: string; visit_date: string
  mode: Mode; insurer: string; tpa: string; tier: string; custom_policy: string
  member_card: string; policy_no: string; policy_expiry: string; preapproval: string
  deductible: number; copay_pct: number; admin_charge: number
  doctor_id: number | null; payment_method: string; payment_ref: string; paid_now: number | null
  vat_rate: number; receipt_no: string | null; receipt_at: string | null; token: string; room: string
}
export interface Line { code: string; description: string; qty: number; rate: number; discount: number }
export interface Totals {
  subtotal: number; deductible: number; copay: number; admin_charge: number; self_pay: number
  tax: number; payer_payable: number; patient_payable: number; paid_now: number
  patient_balance: number; payer_balance: number
}
export interface VisitView {
  visit: Visit; patient: Patient; lines: Line[]; totals: Totals; paidInWords: string
  doctor: Staff | null; cashier: string | null
}
