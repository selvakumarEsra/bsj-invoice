"""Idempotent seed: master lists, service catalogue, settings, sample visit (REQ-BSJ-007)."""
from __future__ import annotations

import os
from datetime import date, datetime, timedelta
from pathlib import Path

from sqlmodel import Session, select

from . import billing
from .auth import hash_password, verify_password
from .db import engine, init_db
from .models import (Counter, Insurer, LineItem, Patient, PolicyTier, ServiceItem, Setting,
                     Staff, Tpa, User, Visit)

INSURERS = ["ADNIC", "Daman", "Sukoon Insurance", "GIG Gulf", "Orient Insurance", "Cigna Healthcare",
            "Liva", "MetLife", "Salama", "Takaful Emarat", "Watania Takaful", "Dubai Insurance",
            "Union Insurance", "Al Sagr", "National General", "Emirates Insurance", "Other / Not listed"]
TPAS = ["Direct / None", "NextCare", "NAS", "MedNet", "Neuron", "Daman", "Almadallah", "Inayah",
        "GlobeMed", "Aafiya", "eCare"]
STD_TIERS = ["Essential / EBP", "Bronze", "Silver", "Gold", "Platinum", "Corporate", "Custom / Other"]
TIERS = {
    "ADNIC": ["Bronze", "Silver", "Gold", "Platinum", "Corporate / Network", "Custom / Other"],
    "Daman": ["Basic / Abu Dhabi Plan", "Enhanced", "Thiqa", "Flexi", "Key", "Primary", "Advanced",
              "Grand", "Royal", "Custom / Other"],
    "Cigna Healthcare": ["Regional", "International", "International Plus", "Silver", "Gold",
                         "Platinum", "Corporate", "Custom / Other"],
    "Other / Not listed": ["Custom / Other"],
}
SERVICES = [
    ("ASMT", "PT-ASMT", "Physiotherapy – Initial Assessment", "Initial assessment",
     "Physiotherapy – Initial Assessment", 150, True),
    ("MTR", "PT-MTR", "Manual Therapy & Rehab Session", "Manual therapy & rehab",
     "Manual Therapy & Rehab Session", 100, True),
    ("ELEC", "PT-ELEC", "Electrotherapy / Modality Treatment", "Electrotherapy / modality",
     "Electrotherapy / Modality Treatment", 80, True),
    ("PKG", "PT-PKG6", "Physiotherapy Package – 6 Sessions", "Session package",
     "Session package (6 sessions)", 540, True),
    ("PKG10", "PT-PKG10", "Physiotherapy Package – 10 Sessions", "10-session package",
     "Physiotherapy Package – 10 Sessions", 850, False),
    # built-in free-text line; not shown on the admin Services page
    ("OTHER", "PT-OTH", "", "Other", "Other (type below)", 0, False),
]
PACKAGES = {"PKG": 6, "PKG10": 10}
STAFF = [
    ("[Physiotherapist 1]", "Physiotherapy", True),
    ("[Physiotherapist 2]", "Physiotherapy", True),
    ("[Doctor name]", "Orthopaedics", False),
    ("[Doctor name]", "Spine", False),
]
# (username, display name, role, status, password, last sign-in) — matches the Users artboard
DEMO_USERS = [
    ("admin01", "[Admin name]", "Admin", "Active", "admin123", datetime(2026, 12, 20, 7, 42)),
    ("cashier01", "[Cashier 1]", "Cashier", "Active", "elite123", datetime(2026, 12, 19, 18, 5)),
    ("cashier02", "[Cashier 2]", "Cashier", "Disabled", None, datetime(2026, 11, 2, 9, 30)),
]
SETTINGS = {
    "vat_rate": "0",
    "fy_start_month": "4",
    "clinic_name": "Elite Bone, Spine, Joint and Physiotherapy Center",
    "clinic_trn": "",
    "clinic_street": "Office#208, Second Floor, Masfoot Plaza B, Sheikh Rashid Bin Humeed St - Al Bustan - Liwara 1",
    "clinic_emirate": "Ajman, UAE",
    "clinic_po_box": "",
    "clinic_phone": "+971 563 828 959",
    "clinic_email": "info@bsjclinic.com",
    "default_room": "Physio Room 2 · Waiting Area A",
    "token_prefix": "P",
    "default_copay_pct": "20",
}

# v1 seeded bracketed placeholders; v2 keeps empty values and prints the placeholder instead.
OLD_PLACEHOLDERS = {"clinic_trn": "[TRN number]", "clinic_street": "[Street / area]",
                    "clinic_po_box": "[number]", "clinic_phone": "[+971 number]",
                    "clinic_email": "[email address]"}
SAMPLE_EID_IMAGE = Path(__file__).parent / "assets" / "sample-eid-front.jpg"
# Patients artboard sample rows: (mpi, name, eid, mobile, pay, insurer, card, last visit, visits,
#                                 nationality, dob, gender, registered, design row id)
SAMPLE_PATIENTS = [
    (398, "Fatima Noor Hassan", "784-1985-7654321-2", "+971 55 234 5678", "Insurance", "Sukoon Insurance",
     "SK-0099-381-22", date(2026, 12, 13), 6, "Egypt", "04-07-1985", "Female", date(2026, 10, 2), 2),
    (371, "Rajesh Kumar Menon", "784-1978-2345678-3", "+971 52 345 6789", "Cash", "", "",
     date(2026, 12, 11), 3, "India", "21-01-1978", "Male", date(2026, 9, 18), 3),
    (355, "Maria Santos Cruz", "784-1992-3456789-4", "+971 56 456 7890", "Insurance", "Daman",
     "DM-4471-002", date(2026, 12, 9), 8, "Philippines", "30-11-1992", "Female", date(2026, 9, 1), 4),
    (340, "Omar Faisal Al Marri", "784-1969-4567890-5", "+971 50 567 8901", "Cash", "", "",
     date(2026, 12, 2), 2, "UAE", "15-05-1969", "Male", date(2026, 8, 20), 5),
    (322, "Aisha Rahim Siddiqui", "784-2001-5678901-6", "+971 54 678 9012", "Insurance", "ADNIC",
     "AD-77120-5", date(2026, 11, 28), 12, "Pakistan", "09-09-2001", "Female", date(2026, 8, 5), 6),
]
HISTORY_LINES = [("PT-MTR", "Manual Therapy & Rehab Session", 100.0),
                 ("PT-ELEC", "Electrotherapy / Modality Treatment", 80.0),
                 ("PT-ASMT", "Physiotherapy – Initial Assessment", 150.0)]

SAMPLE_CARD = {
    "full_name": "Ahmed Khalil Rahman",
    "emirates_id": "784-1990-1234567-1",
    "eid_expiry": "18-06-2028",
    "nationality": "Jordan",
    "dob": "12-03-1990",
    "gender": "Male",
}


def _setting(s: Session, key: str) -> str | None:
    row = s.get(Setting, key)
    return row.value if row else None


def seed(with_sample: bool = True) -> None:
    init_db()
    with Session(engine) as s:
        for i, n in enumerate(INSURERS):
            if not s.exec(select(Insurer).where(Insurer.name == n)).first():
                s.add(Insurer(name=n, sort=i))
        for i, n in enumerate(TPAS):
            if not s.exec(select(Tpa).where(Tpa.name == n)).first():
                s.add(Tpa(name=n, sort=i))
        if not s.exec(select(PolicyTier)).first():
            for i, n in enumerate(STD_TIERS):
                s.add(PolicyTier(insurer=None, name=n, sort=i))
            for ins, names in TIERS.items():
                for i, n in enumerate(names):
                    s.add(PolicyTier(insurer=ins, name=n, sort=i))
        # The catalogue and staff list are admin-managed (REQ-BSJ-011): seed them only once,
        # so an admin's removals are not undone on the next start.
        fresh_services = s.exec(select(ServiceItem)).first() is None
        for i, (key, code, desc, short, label, rate, quick) in enumerate(SERVICES):
            row = s.exec(select(ServiceItem).where(ServiceItem.key == key)).first()
            if row is None and (fresh_services or key == "OTHER"):
                s.add(ServiceItem(key=key, code=code, description=desc, short=short, label=label,
                                  rate=rate, quick_add=quick, sort=99 if key == "OTHER" else i,
                                  kind="package" if key in PACKAGES else "single",
                                  sessions=PACKAGES.get(key, 1)))
            elif row is not None and key in PACKAGES and row.kind != "package" and row.sessions == 1:
                row.kind, row.sessions = "package", PACKAGES[key]  # pre-v2 rows
                s.add(row)
        if not s.exec(select(Staff)).first():
            for i, (name, dept, physio) in enumerate(STAFF):
                s.add(Staff(name=name, department=dept, is_physio=physio, sort=i,
                            licence="[Licence no.]", mobile="+971 [number]"))
        for k, v in SETTINGS.items():
            row = s.get(Setting, k)
            if row is None:
                s.add(Setting(key=k, value=v))
            elif OLD_PLACEHOLDERS.get(k) == row.value:
                row.value = v
                s.add(row)
        s.commit()

        if os.environ.get("BSJ_NO_DEMO_USER") != "1":
            _seed_users(s)
        _seed_bootstrap_admin(s)

        with_sample = with_sample and os.environ.get("BSJ_SAMPLE_DATA", "1") != "0"
        if with_sample and _setting(s, "sample_seeded") is None:
            _seed_sample(s)
            s.add(Setting(key="sample_seeded", value="1"))
            s.commit()
        if with_sample and _setting(s, "sample_patients_seeded") is None:
            _seed_sample_patients(s)
            s.add(Setting(key="sample_patients_seeded", value="1"))
            s.commit()


def _seed_bootstrap_admin(s: Session) -> None:
    """Admin account from BSJ_ADMIN_USERNAME / BSJ_ADMIN_PASSWORD (REQ-BSJ-015.A2, A6).

    Creates the account if it is missing; if it exists with a different password, the configured
    password replaces it, so BSJ_ADMIN_PASSWORD always signs in.
    """
    username = os.environ.get("BSJ_ADMIN_USERNAME", "").strip()
    if not username:
        return
    password = os.environ.get("BSJ_ADMIN_PASSWORD", "")
    if len(password) < 8:
        raise RuntimeError("BSJ_ADMIN_PASSWORD must be set (8+ characters) for the admin "
                           f"account '{username}'.")
    user = s.exec(select(User).where(User.username == username)).first()
    if user is None:
        s.add(User(username=username, display_name=os.environ.get("BSJ_ADMIN_NAME", "Administrator"),
                   role="Admin", password_hash=hash_password(password)))
    elif not verify_password(password, user.password_hash):
        user.password_hash = hash_password(password)
        s.add(user)
    else:
        return
    s.commit()


def _seed_users(s: Session) -> None:
    """Demo accounts. On a fresh database all three; on an older one, only a missing admin."""
    fresh = s.exec(select(User)).first() is None
    has_admin = s.exec(select(User).where(User.role == "Admin")).first() is not None
    for i, (username, name, role, status, pw, last) in enumerate(DEMO_USERS):
        if not fresh and not (role == "Admin" and not has_admin):
            continue
        if s.exec(select(User).where(User.username == username)).first():
            continue
        s.add(User(username=username, staff_id="EBSJ-AD-001" if role == "Admin" else f"EBSJ-ST-{i:03d}", display_name=name, role=role,
                   status=status, mobile="+971 [number]", email="[email]", last_login_at=last,
                   password_hash=hash_password(pw or os.urandom(16).hex())))
    s.commit()


def _seed_sample(s: Session) -> None:
    """The visit shown in the design: EBSJ-PT-00412, ENC-00981, RC-01544, 14-12-2026."""
    visit_day = date(2026, 12, 14)
    fy = billing.financial_year(visit_day)
    s.merge(Counter(name="mpi", value=412))
    s.merge(Counter(name=f"encounter:{fy}", value=981))
    s.merge(Counter(name=f"receipt:{fy}", value=1544))
    s.merge(Counter(name=f"token:{visit_day.isoformat()}", value=17))
    physio = s.exec(select(Staff).where(Staff.is_physio == True)).first()  # noqa: E712
    p = Patient(mpi=billing.mpi_for(412), scanned=True, mobile="+971 50 123 4567",
                address="Al Nuaimiya, Ajman, UAE", physio_id=physio.id, created_at=datetime(2026, 12, 14, 10, 0),
                eid_image=SAMPLE_EID_IMAGE.read_bytes(), eid_image_name="emirates-id-front.jpg",
                eid_image_mime="image/jpeg", eid_check="nationality", **SAMPLE_CARD)
    s.add(p)
    s.flush()
    v = Visit(
        patient_id=p.id, encounter_no=billing.encounter_no(fy, 981), visit_date=visit_day,
        mode="cash", insurer="Sukoon Insurance", tpa="NextCare", tier="Silver",
        member_card="SK-0099-381-22", policy_no="GRP-55012", policy_expiry="31-12-2027",
        deductible=0, copay_pct=20, admin_charge=0, doctor_id=physio.id,
        payment_method="Cash", paid_now=250.0, vat_rate=0,
        receipt_no=billing.receipt_no(fy, 1544), receipt_at=datetime(2026, 12, 14, 10, 12),
        token="P-017", room="Physio Room 2 · Waiting Area A",
    )
    s.add(v)
    s.flush()
    s.add(LineItem(visit_id=v.id, code="PT-ASMT", description="Physiotherapy – Initial Assessment",
                   qty=1, rate=150, sort=0))
    s.add(LineItem(visit_id=v.id, code="PT-MTR", description="Manual Therapy & Rehab Session",
                   qty=1, rate=100, sort=1))



def _seed_sample_patients(s: Session) -> None:
    """The other five rows of the Patients artboard, each with billed visits for "Recent visits"."""
    physio = s.exec(select(Staff).where(Staff.is_physio == True)).first()  # noqa: E712
    used_receipts = {v.receipt_no for v in s.exec(select(Visit)).all()}
    enc = 950
    for (mpi, name, eid, mobile, pay, insurer, card, last, n, nat, dob, gender, since, rid) in SAMPLE_PATIENTS:
        if s.exec(select(Patient).where(Patient.mpi == billing.mpi_for(mpi))).first():
            continue
        p = Patient(mpi=billing.mpi_for(mpi), full_name=name, emirates_id=eid, eid_expiry="18-06-2028",
                    nationality=nat, dob=dob, gender=gender, mobile=mobile, address="Ajman, UAE",
                    physio_id=physio.id if physio else None, usual_payment=pay, insurer=insurer,
                    card_no=card, created_at=datetime.combine(since, datetime.min.time()).replace(hour=9))
        s.add(p)
        s.flush()
        for i in range(n):
            day = last - timedelta(days=7 * i)
            fy = billing.financial_year(day)
            rno = billing.receipt_no(fy, 1544 - rid * 37 - i * 11)
            while rno in used_receipts:
                rno = rno + "A"
            used_receipts.add(rno)
            code, desc, rate = HISTORY_LINES[i] if i < len(HISTORY_LINES) else HISTORY_LINES[0]
            mode = "insurance" if pay == "Insurance" else "cash"
            v = Visit(patient_id=p.id, encounter_no=billing.encounter_no(fy, enc), visit_date=day,
                      mode=mode, insurer=insurer, member_card=card, doctor_id=physio.id if physio else None,
                      payment_method="Cash", paid_now=0.0 if mode == "insurance" else rate,
                      receipt_no=rno, receipt_at=datetime.combine(day, datetime.min.time()).replace(hour=10))
            enc -= 1
            s.add(v)
            s.flush()
            s.add(LineItem(visit_id=v.id, code=code, description=desc, qty=1, rate=rate, sort=0))


if __name__ == "__main__":
    seed()
    print("Seeded.")
