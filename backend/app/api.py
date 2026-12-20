"""Visit-flow API: masters, registration, payment mode, services, bill copy, patients."""
from __future__ import annotations

import base64
import binascii
import re
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from . import audit, billing
from .auth import current_user, require_admin
from .db import get_session, next_seq, peek_seq
from .models import (Insurer, LineItem, Patient, PolicyTier, ServiceItem, Setting, Staff, Tpa,
                     User, Visit)
from .seed import SAMPLE_CARD

router = APIRouter(prefix="/api", tags=["visits"], dependencies=[Depends(current_user)])


def settings_map(s: Session) -> dict[str, str]:
    return {r.key: r.value for r in s.exec(select(Setting)).all()}


def _fy(s: Session, d: date) -> str:
    return billing.financial_year(d, int(settings_map(s).get("fy_start_month", "4")))


# ---------------------------------------------------------------- masters
@router.get("/masters")
def masters(s: Session = Depends(get_session)):
    tiers_std: list[str] = []
    by_ins: dict[str, list[str]] = {}
    for t in s.exec(select(PolicyTier).order_by(PolicyTier.sort)).all():
        if t.insurer is None:
            tiers_std.append(t.name)
        else:
            by_ins.setdefault(t.insurer, []).append(t.name)
    return {
        "insurers": [i.name for i in s.exec(select(Insurer).order_by(Insurer.sort)).all()],
        "tpas": [t.name for t in s.exec(select(Tpa).order_by(Tpa.sort)).all()],
        "tiers": {"standard": tiers_std, "byInsurer": by_ins},
        "services": [x.model_dump() for x in s.exec(
            select(ServiceItem).where(ServiceItem.active == True).order_by(ServiceItem.sort, ServiceItem.id)).all()],  # noqa: E712
        "staff": [x.model_dump() for x in s.exec(
            select(Staff).where(Staff.active == True).order_by(Staff.sort, Staff.id)).all()],  # noqa: E712
        "settings": {k: v for k, v in settings_map(s).items() if not k.startswith("sample_")},
    }


class SettingsIn(BaseModel):
    values: dict[str, str]


EDITABLE_SETTINGS = {"vat_rate", "clinic_name", "clinic_trn", "clinic_street", "clinic_emirate",
                     "clinic_po_box", "clinic_phone", "clinic_email", "default_room", "token_prefix",
                     "default_copay_pct", "fy_start_month"}


@router.put("/settings", dependencies=[Depends(require_admin)])
def update_settings(body: SettingsIn, s: Session = Depends(get_session)):
    for k, v in body.values.items():
        if k not in EDITABLE_SETTINGS:
            raise HTTPException(400, f"Unknown setting: {k}")
        if k == "vat_rate" and v not in ("0", "5"):
            raise HTTPException(400, "VAT rate must be 0 or 5.")
        s.merge(Setting(key=k, value=v))
    s.commit()
    return settings_map(s)


# ---------------------------------------------------------------- Emirates ID image
MAX_EID_BYTES = 8 * 1024 * 1024
EID_TYPES = {"image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"}


class EidImageIn(BaseModel):
    name: str = "emirates-id.jpg"
    mime: str
    data: str  # base64, optionally a data: URL


def _sniff(raw: bytes) -> Optional[str]:
    if raw[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    if raw[4:8] == b"ftyp" and raw[8:12] in (b"heic", b"heix", b"hevc", b"heim", b"heis", b"mif1", b"msf1"):
        return "image/heic"
    return None


def decode_eid_image(img: EidImageIn) -> tuple[bytes, str, str]:
    """Validate an uploaded card image; returns (bytes, file name, media type). REQ-BSJ-008.A2"""
    data = img.data.split(",", 1)[1] if img.data.startswith("data:") else img.data
    if len(data) > MAX_EID_BYTES * 4 // 3 + 4:
        raise HTTPException(413, "That image is larger than 8 MB. Take a smaller photo of the card.")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "That file isn’t an image. Use a JPG, PNG or HEIC photo of the card.")
    if len(raw) > MAX_EID_BYTES:
        raise HTTPException(413, "That image is larger than 8 MB. Take a smaller photo of the card.")
    kind = _sniff(raw)
    if kind is None or img.mime.lower() not in EID_TYPES:
        raise HTTPException(400, "That file isn’t an image. Use a JPG, PNG or HEIC photo of the card.")
    name = re.sub(r"[^\w.\- ]", "_", img.name.split("/")[-1].split("\\")[-1])[:120] or "emirates-id"
    return raw, name, kind


@router.post("/eid/scan")
def scan_eid(img: EidImageIn):
    """Card read from an uploaded / photographed image (REQ-BSJ-003.A2, REQ-BSJ-008).

    The image is validated, then a mock read is returned until OCR is integrated; `check`
    lists the fields the read is unsure of. Nothing is stored until the registration is saved.
    """
    decode_eid_image(img)
    return {**SAMPLE_CARD, "specialization": "PHYSIOTHERAPY", "check": ["nationality"]}


def _apply_eid_image(p: Patient, img: Optional[EidImageIn]) -> None:
    if img is None:
        return  # keep the stored image (REQ-BSJ-008.A3)
    p.eid_image, p.eid_image_name, p.eid_image_mime = decode_eid_image(img)


@router.get("/patients/next-mpi")
def next_mpi(s: Session = Depends(get_session)):
    return {"mpi": billing.mpi_for(peek_seq(s, "mpi"))}


# ---------------------------------------------------------------- visit view
def patient_out(p: Patient) -> dict:
    d = p.model_dump(mode="json", exclude={"eid_image"})
    d["has_eid_image"] = p.eid_image is not None
    return d


def visit_view(s: Session, v: Visit) -> dict:
    p = s.get(Patient, v.patient_id)
    lines = s.exec(select(LineItem).where(LineItem.visit_id == v.id).order_by(LineItem.sort)).all()
    t = billing.compute_totals([(li.qty, li.rate, li.discount) for li in lines], v.mode, v.vat_rate,
                               v.deductible, v.copay_pct, v.admin_charge, v.paid_now)
    doctor = s.get(Staff, v.doctor_id) if v.doctor_id else None
    cashier = s.get(User, v.cashier_id) if v.cashier_id else None
    return {
        "visit": v.model_dump(mode="json"),
        "patient": patient_out(p),
        "lines": [li.model_dump() for li in lines],
        "totals": t.as_dict(),
        "paidInWords": billing.amount_in_words(t.paid_now),
        "doctor": doctor.model_dump() if doctor else None,
        "cashier": cashier.display_name if cashier else None,
    }


def _get_visit(s: Session, vid: int) -> Visit:
    v = s.get(Visit, vid)
    if v is None:
        raise HTTPException(404, "Visit not found")
    return v


@router.get("/visits/{vid}")
def get_visit(vid: int, s: Session = Depends(get_session)):
    return visit_view(s, _get_visit(s, vid))


@router.get("/bills")
def list_bills(s: Session = Depends(get_session)):
    out = []
    for v in s.exec(select(Visit).where(Visit.receipt_no != None).order_by(Visit.receipt_at.desc())).all():  # noqa: E711
        view = visit_view(s, v)
        out.append({
            "id": v.id, "receipt_no": v.receipt_no, "encounter_no": v.encounter_no,
            "receipt_at": v.receipt_at.isoformat() if v.receipt_at else None,
            "patient": view["patient"]["full_name"], "mpi": view["patient"]["mpi"],
            "mode": v.mode, "patient_payable": view["totals"]["patient_payable"],
        })
    return out


# ---------------------------------------------------------------- registration
class RegistrationIn(BaseModel):
    full_name: str = ""
    emirates_id: str = ""
    eid_expiry: str = ""
    nationality: str = ""
    dob: str = ""
    gender: str = ""
    specialization: str = "PHYSIOTHERAPY"
    scanned: bool = False
    eid_check: str = ""
    mobile: str = ""
    email: str = ""
    address: str = ""
    emergency_contact: str = ""
    referring_doctor: str = ""
    physio_id: Optional[int] = None
    eid_image: Optional[EidImageIn] = None

    def fields(self) -> dict:
        return self.model_dump(exclude={"eid_image"})


def _validate_registration(body: RegistrationIn) -> None:
    missing = [label for label, val in [
        ("Full name", body.full_name), ("Emirates ID number", body.emirates_id),
        ("Mobile / WhatsApp", body.mobile),
    ] if not val.strip()]
    if body.physio_id is None:
        missing.append("Assigned physiotherapist")
    if missing:
        raise HTTPException(400, "Fill in: " + ", ".join(missing) + ".")


@router.post("/visits")
def create_visit(body: RegistrationIn, s: Session = Depends(get_session),
                 user: User = Depends(current_user)):
    _validate_registration(body)
    today = date.today()
    p = Patient(mpi=billing.mpi_for(next_seq(s, "mpi")), **body.fields())
    _apply_eid_image(p, body.eid_image)
    s.add(p)
    s.flush()
    st = settings_map(s)
    fy = _fy(s, today)
    v = Visit(patient_id=p.id, encounter_no=billing.encounter_no(fy, next_seq(s, f"encounter:{fy}")),
              visit_date=today, cashier_id=user.id, doctor_id=body.physio_id,
              vat_rate=float(st.get("vat_rate", "0")),
              copay_pct=float(st.get("default_copay_pct", "20")))
    s.add(v)
    s.commit()
    return visit_view(s, v)


@router.put("/visits/{vid}/registration")
def update_registration(vid: int, body: RegistrationIn, s: Session = Depends(get_session)):
    _validate_registration(body)
    v = _get_visit(s, vid)
    p = s.get(Patient, v.patient_id)
    for k, val in body.fields().items():
        setattr(p, k, val)
    _apply_eid_image(p, body.eid_image)
    if v.doctor_id is None:
        v.doctor_id = body.physio_id
    s.add(p)
    s.add(v)
    s.commit()
    return visit_view(s, v)


# ---------------------------------------------------------------- payment mode
class PaymentIn(BaseModel):
    mode: str = Field(pattern="^(cash|insurance|split)$")
    insurer: str = ""
    tpa: str = ""
    tier: str = ""
    custom_policy: str = ""
    member_card: str = ""
    policy_no: str = ""
    policy_expiry: str = ""
    preapproval: str = ""
    deductible: float = 0.0
    copay_pct: float = 20.0
    admin_charge: float = 0.0


@router.put("/visits/{vid}/payment")
def update_payment(vid: int, body: PaymentIn, s: Session = Depends(get_session)):
    v = _get_visit(s, vid)
    if body.mode != "cash":
        if not body.insurer:
            raise HTTPException(400, "Pick the insurance company.")
        if not body.member_card.strip():
            raise HTTPException(400, "Enter the member card number.")
        if body.tier == "Custom / Other" and not body.custom_policy.strip():
            raise HTTPException(400, "Type the custom policy name from the card.")
        if not (0 <= body.copay_pct <= 100):
            raise HTTPException(400, "Co-pay must be between 0 and 100 %.")
        if body.deductible < 0 or body.admin_charge < 0:
            raise HTTPException(400, "Amounts can’t be negative.")
    for k, val in body.model_dump().items():
        setattr(v, k, val)
    p = s.get(Patient, v.patient_id)  # remember how this patient usually pays (All patients list)
    p.usual_payment = "Cash" if body.mode == "cash" else "Insurance"
    if body.mode != "cash":
        p.insurer, p.card_no = body.insurer, body.member_card.strip()
    s.add(p)
    s.add(v)
    s.commit()
    return visit_view(s, v)


# ---------------------------------------------------------------- services & bill
class LineIn(BaseModel):
    code: str
    description: str
    qty: int
    rate: float
    discount: float = 0.0


class ServicesIn(BaseModel):
    doctor_id: Optional[int] = None
    lines: list[LineIn]
    payment_method: str = Field(default="Cash", pattern="^(Cash|Card|Bank transfer|Online link)$")
    payment_ref: str = ""
    paid_now: Optional[float] = None


@router.put("/visits/{vid}/services")
def update_services(vid: int, body: ServicesIn, s: Session = Depends(get_session),
                    user: User = Depends(current_user)):
    v = _get_visit(s, vid)
    if not body.lines:
        raise HTTPException(400, "Add at least one service before saving the bill.")
    for li in body.lines:
        if not li.description.strip():
            raise HTTPException(400, "Add a description for the bill.")
        if li.qty < 1:
            raise HTTPException(400, "Quantity must be a whole number, 1 or more.")
        if li.rate < 0:
            raise HTTPException(400, "Enter a rate in AED.")
        if li.discount < 0 or li.discount > li.qty * li.rate:
            raise HTTPException(400, "Discount can’t be more than the line amount.")
    if body.paid_now is not None and body.paid_now < 0:
        raise HTTPException(400, "Amount paid can’t be negative.")
    for old in s.exec(select(LineItem).where(LineItem.visit_id == v.id)).all():
        s.delete(old)
    for i, li in enumerate(body.lines):
        s.add(LineItem(visit_id=v.id, sort=i, code=li.code, description=li.description.strip(),
                       qty=li.qty, rate=li.rate, discount=li.discount))
    v.doctor_id = body.doctor_id
    v.payment_method = body.payment_method
    v.payment_ref = body.payment_ref
    v.paid_now = body.paid_now
    if v.receipt_no is None:
        st = settings_map(s)
        now = datetime.now()
        fy = _fy(s, now.date())
        v.receipt_no = billing.receipt_no(fy, next_seq(s, f"receipt:{fy}"))
        v.receipt_at = now
        tok = next_seq(s, f"token:{now.date().isoformat()}")
        v.token = f"{st.get('token_prefix', 'P')}-{tok:03d}"
        v.room = st.get("default_room", "")
        v.cashier_id = v.cashier_id or user.id
    s.add(v)
    s.commit()
    return visit_view(s, v)


# ---------------------------------------------------------------- all patients (REQ-BSJ-013)
def _norm(v: str) -> str:
    return re.sub(r"[\s-]", "", (v or "").lower())


def _staff_label(st: Optional[Staff]) -> str:
    if st is None:
        return "—"
    return st.name if st.department == "Physiotherapy" else f"{st.name} – {st.department}"


@router.get("/patients")
def list_patients(q: str = "", pay: str = "All", s: Session = Depends(get_session)):
    patients = s.exec(select(Patient)).all()
    visits: dict[int, list[Visit]] = {}
    for v in s.exec(select(Visit)).all():
        visits.setdefault(v.patient_id, []).append(v)
    needle = _norm(q)
    rows = []
    for p in patients:
        if pay in ("Cash", "Insurance") and p.usual_payment != pay:
            continue
        if needle and not any(needle in _norm(x) for x in (p.full_name, p.mpi, p.emirates_id, p.mobile, p.card_no)):
            continue
        vs = visits.get(p.id, [])
        last = max((v.visit_date for v in vs), default=None)
        rows.append({
            "id": p.id, "name": p.full_name, "mpi": p.mpi, "eid": p.emirates_id, "mobile": p.mobile,
            "pay": p.usual_payment, "insurer": p.insurer, "card_no": p.card_no,
            "last_visit": last.isoformat() if last else None, "visits": len(vs),
        })
    rows.sort(key=lambda r: (r["last_visit"] or "", r["mpi"]), reverse=True)
    return {"total": len(patients), "rows": rows}


def _get_patient(s: Session, pid: int) -> Patient:
    p = s.get(Patient, pid)
    if p is None:
        raise HTTPException(404, "Patient not found")
    return p


@router.get("/patients/{pid}")
def get_patient(pid: int, s: Session = Depends(get_session)):
    p = _get_patient(s, pid)
    billed = s.exec(select(Visit).where(Visit.patient_id == pid, Visit.receipt_no != None)  # noqa: E711
                    .order_by(Visit.visit_date.desc(), Visit.id.desc())).all()
    history = []
    for v in billed[:3]:
        view = visit_view(s, v)
        t = view["totals"]
        history.append({
            "visit_id": v.id, "date": v.visit_date.isoformat(), "receipt_no": v.receipt_no,
            "services": " + ".join(li["description"] for li in view["lines"]) or "—",
            "by": _staff_label(s.get(Staff, v.doctor_id) if v.doctor_id else None),
            "amount": billing.r2(t["subtotal"] + t["tax"]),
        })
    return {"patient": patient_out(p), "history": history}


class PatientEditIn(BaseModel):
    full_name: str = ""
    emirates_id: str = ""
    eid_expiry: str = ""
    nationality: str = ""
    dob: str = ""
    gender: str = ""
    mobile: str = ""
    email: str = ""
    address: str = ""
    emergency_contact: str = ""
    referring_doctor: str = ""
    card_no: str = ""
    physio_id: Optional[int] = None
    usual_payment: str = Field(default="Cash", pattern="^(Cash|Insurance)$")
    scanned: Optional[bool] = None
    eid_check: Optional[str] = None
    eid_image: Optional[EidImageIn] = None


@router.put("/patients/{pid}")
def update_patient(pid: int, body: PatientEditIn, s: Session = Depends(get_session),
                   user: User = Depends(current_user)):
    p = _get_patient(s, pid)
    missing = [label for label, val in [("Full name", body.full_name), ("Emirates ID number", body.emirates_id),
                                        ("Mobile / WhatsApp", body.mobile)] if not val.strip()]
    if missing:
        raise HTTPException(400, "Fill in: " + ", ".join(missing) + ".")
    new = body.model_dump(exclude={"eid_image"}, exclude_none=True)
    new = {k: (v.strip() if isinstance(v, str) else v) for k, v in new.items()}
    before = {k: getattr(p, k) for k in new}
    for k, v in new.items():
        setattr(p, k, v)
    changes = audit.diff(before, new)
    if body.eid_image is not None:
        _apply_eid_image(p, body.eid_image)
        changes["eid_image"] = [None, p.eid_image_name]
    s.add(p)
    audit.record(s, user, "patient", p.id, "update", changes)
    s.commit()
    return get_patient(pid, s)


@router.get("/patients/{pid}/eid-image")
def get_eid_image(pid: int, s: Session = Depends(get_session)):
    p = _get_patient(s, pid)
    if p.eid_image is None:
        raise HTTPException(404, "No Emirates ID image stored for this patient")
    return Response(p.eid_image, media_type=p.eid_image_mime or "application/octet-stream",
                    headers={"Content-Disposition": f'inline; filename="{p.eid_image_name or "emirates-id"}"',
                             "Cache-Control": "private, no-store"})


INSURANCE_FIELDS = ("mode", "insurer", "tpa", "tier", "custom_policy", "member_card", "policy_no",
                    "policy_expiry", "deductible", "copay_pct", "admin_charge")


@router.post("/patients/{pid}/visits")
def new_visit_for_patient(pid: int, s: Session = Depends(get_session), user: User = Depends(current_user)):
    """Open a new encounter for an existing patient, carrying over their insurance (REQ-BSJ-013.A3)."""
    p = _get_patient(s, pid)
    prev = s.exec(select(Visit).where(Visit.patient_id == pid).order_by(Visit.id.desc())).first()
    today = date.today()
    st = settings_map(s)
    fy = _fy(s, today)
    v = Visit(patient_id=p.id, encounter_no=billing.encounter_no(fy, next_seq(s, f"encounter:{fy}")),
              visit_date=today, cashier_id=user.id, doctor_id=p.physio_id,
              vat_rate=float(st.get("vat_rate", "0")), copay_pct=float(st.get("default_copay_pct", "20")))
    if prev is not None:
        for k in INSURANCE_FIELDS:
            setattr(v, k, getattr(prev, k))
    if p.usual_payment == "Insurance" and p.insurer:
        v.insurer = p.insurer
        v.member_card = p.card_no or v.member_card
        if v.mode == "cash":
            v.mode = "insurance"
    s.add(v)
    s.commit()
    return visit_view(s, v)
