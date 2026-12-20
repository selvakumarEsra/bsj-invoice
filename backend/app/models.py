"""SQLite schema (SQLModel). One file, created on first start."""
from __future__ import annotations

from datetime import date, datetime
from typing import Optional

from pydantic import NaiveDatetime
from sqlalchemy import Column, LargeBinary, Text
from sqlalchemy.dialects.mysql import LONGBLOB
from sqlmodel import Field, SQLModel


# MariaDB's plain BLOB stops at 64 KB; card photos need LONGBLOB (REQ-BSJ-014.A2).
ImageBytes = LargeBinary().with_variant(LONGBLOB(), "mysql", "mariadb")


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True)
    staff_id: Optional[str] = Field(default=None, index=True)
    display_name: str
    password_hash: str
    failed_count: int = 0
    locked_until: Optional[NaiveDatetime] = None
    role: str = "Cashier"  # Cashier | Admin
    status: str = "Active"  # Active | Disabled
    mobile: str = ""
    email: str = ""
    last_login_at: Optional[NaiveDatetime] = None


class AuthSession(SQLModel, table=True):
    token: str = Field(primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    expires_at: NaiveDatetime
    persistent: bool = False


class Counter(SQLModel, table=True):
    """Monotonic sequences (mpi, encounter:<fy>, receipt:<fy>)."""
    name: str = Field(primary_key=True)
    value: int = 0


class Setting(SQLModel, table=True):
    key: str = Field(primary_key=True)
    value: str


class Insurer(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(unique=True)
    sort: int = 0


class Tpa(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(unique=True)
    sort: int = 0


class PolicyTier(SQLModel, table=True):
    """insurer=None means the standard list used for insurers without their own."""
    id: Optional[int] = Field(default=None, primary_key=True)
    insurer: Optional[str] = Field(default=None, index=True)
    name: str
    sort: int = 0


class ServiceItem(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    key: str = Field(unique=True)
    code: str
    description: str
    short: str
    label: str  # option text in the "Service type" select
    rate: float
    quick_add: bool = True
    sort: int = 0
    kind: str = "single"  # single | package
    sessions: int = 1
    active: bool = True


class Staff(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    department: str
    is_physio: bool = False
    sort: int = 0
    licence: str = ""
    mobile: str = ""
    active: bool = True


class Patient(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    mpi: str = Field(unique=True, index=True)
    full_name: str
    emirates_id: str = Field(index=True)
    eid_expiry: str = ""  # DD-MM-YYYY as on the card
    nationality: str = ""
    dob: str = ""
    gender: str = ""
    specialization: str = "PHYSIOTHERAPY"
    scanned: bool = False
    mobile: str = ""
    email: str = ""
    address: str = ""
    emergency_contact: str = ""
    referring_doctor: str = ""
    physio_id: Optional[int] = Field(default=None, foreign_key="staff.id")
    created_at: NaiveDatetime = Field(default_factory=datetime.now)
    usual_payment: str = "Cash"  # Cash | Insurance
    insurer: str = ""
    card_no: str = ""
    # Emirates ID card image as uploaded / photographed (REQ-BSJ-008)
    eid_image: Optional[bytes] = Field(default=None, sa_column=Column(ImageBytes, nullable=True))
    eid_image_name: str = ""
    eid_image_mime: str = ""
    eid_check: str = ""  # comma-separated fields the card read flagged "Check"


class Visit(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    patient_id: int = Field(foreign_key="patient.id")
    encounter_no: str = Field(unique=True)
    visit_date: date
    cashier_id: Optional[int] = Field(default=None, foreign_key="user.id")
    # payment mode & insurance
    mode: str = "cash"  # cash | insurance | split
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
    # services & payment
    doctor_id: Optional[int] = Field(default=None, foreign_key="staff.id")
    payment_method: str = "Cash"
    payment_ref: str = ""
    paid_now: Optional[float] = None
    vat_rate: float = 0.0
    # bill
    receipt_no: Optional[str] = Field(default=None, unique=True)
    receipt_at: Optional[NaiveDatetime] = None
    token: str = ""
    room: str = ""


class LineItem(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    visit_id: int = Field(foreign_key="visit.id", index=True)
    code: str
    description: str
    qty: int
    rate: float
    discount: float = 0.0
    sort: int = 0


class AuditLog(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    at: NaiveDatetime = Field(default_factory=datetime.now)
    user_id: Optional[int] = Field(default=None, foreign_key="user.id")
    entity: str
    entity_id: int
    action: str
    changes: str = Field(default="", sa_column=Column(Text, nullable=False, default=""))  # JSON {field: [old, new]}
