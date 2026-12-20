"""Admin settings API — Admin role only (REQ-BSJ-009 … REQ-BSJ-012).

Everything edited here lives in the database and feeds the front desk:
staff → physiotherapist / doctor dropdowns, services → quick-add buttons and the
"Add a service" list, clinic details → the bill copy header and footer.
"""
from __future__ import annotations

import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from . import audit
from .auth import hash_password, require_admin
from .db import get_session
from .models import AuthSession, ServiceItem, Setting, Staff, User

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


# ---------------------------------------------------------------- users (REQ-BSJ-010)
def _user_out(u: User) -> dict:
    return {"id": u.id, "name": u.display_name, "username": u.username, "role": u.role, "status": u.status,
            "mobile": u.mobile, "email": u.email,
            "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None}


@router.get("/users")
def list_users(s: Session = Depends(get_session)):
    return [_user_out(u) for u in s.exec(select(User).order_by(User.id)).all()]


class UserIn(BaseModel):
    name: str
    role: str = Field(pattern="^(Cashier|Admin)$")
    status: str = Field(pattern="^(Active|Disabled)$")
    mobile: str = ""
    email: str = ""


def _get_user(s: Session, uid: int) -> User:
    u = s.get(User, uid)
    if u is None:
        raise HTTPException(404, "User not found")
    return u


@router.put("/users/{uid}")
def update_user(uid: int, body: UserIn, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    u = _get_user(s, uid)
    if not body.name.strip():
        raise HTTPException(400, "Enter a name.")
    loses_admin = u.role == "Admin" and u.status == "Active" and (body.role != "Admin" or body.status != "Active")
    if loses_admin and u.id == me.id:
        raise HTTPException(400, "You can’t remove your own admin access. Ask another admin to do it.")
    if loses_admin:
        others = s.exec(select(User).where(User.role == "Admin", User.status == "Active", User.id != u.id)).first()
        if others is None:
            raise HTTPException(400, "Keep at least one active admin.")
    new = {"display_name": body.name.strip(), "role": body.role, "status": body.status,
           "mobile": body.mobile.strip(), "email": body.email.strip()}
    before = {k: getattr(u, k) for k in new}
    for k, v in new.items():
        setattr(u, k, v)
    if body.status != "Active":  # end their sessions now (REQ-BSJ-009.A3)
        for sess in s.exec(select(AuthSession).where(AuthSession.user_id == u.id)).all():
            s.delete(sess)
    s.add(u)
    audit.record(s, me, "user", u.id, "update", audit.diff(before, new))
    s.commit()
    return _user_out(u)


@router.post("/users/{uid}/reset-password")
def reset_user_password(uid: int, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    """One-time temporary password, shown once to the admin. No e-mail delivery (non-goal)."""
    u = _get_user(s, uid)
    temp = "-".join(secrets.token_hex(2).upper() for _ in range(3))
    u.password_hash = hash_password(temp)
    u.failed_count = 0
    u.locked_until = None
    s.add(u)
    audit.record(s, me, "user", u.id, "reset-password")
    s.commit()
    return {"temporary_password": temp}


# ---------------------------------------------------------------- physiotherapists & doctors
DEPARTMENTS = ("Physiotherapy", "Orthopaedics", "Spine", "Sports rehab")


def _staff_out(st: Staff) -> dict:
    return {"id": st.id, "name": st.name, "department": st.department, "licence": st.licence,
            "mobile": st.mobile}


@router.get("/staff")
def list_staff(s: Session = Depends(get_session)):
    rows = s.exec(select(Staff).where(Staff.active == True).order_by(Staff.sort, Staff.id)).all()  # noqa: E712
    return [_staff_out(x) for x in rows]


class StaffIn(BaseModel):
    name: str = ""
    department: str = "Physiotherapy"
    licence: str = ""
    mobile: str = ""


@router.post("/staff")
def add_staff(body: StaffIn, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    if not body.name.strip():
        raise HTTPException(400, "Enter a name.")
    if body.department not in DEPARTMENTS:
        raise HTTPException(400, "Pick a department.")
    last = s.exec(select(Staff).order_by(Staff.sort.desc())).first()
    st = Staff(name=body.name.strip(), department=body.department, licence=body.licence.strip(),
               mobile=body.mobile.strip(), is_physio=body.department == "Physiotherapy",
               sort=(last.sort + 1) if last else 0)
    s.add(st)
    s.flush()
    audit.record(s, me, "staff", st.id, "create", _staff_out(st))
    s.commit()
    return _staff_out(st)


@router.delete("/staff/{sid}")
def remove_staff(sid: int, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    """Soft delete: past visits and patients keep pointing at the row (REQ-BSJ-011.A1)."""
    st = s.get(Staff, sid)
    if st is None or not st.active:
        raise HTTPException(404, "Not found")
    st.active = False
    s.add(st)
    audit.record(s, me, "staff", st.id, "remove")
    s.commit()
    return {"ok": True}


# ---------------------------------------------------------------- services & packages
def _svc_out(x: ServiceItem) -> dict:
    return {"id": x.id, "code": x.code, "name": x.description, "type": x.kind, "sessions": x.sessions,
            "rate": x.rate, "quick": x.quick_add}


@router.get("/services")
def list_services(s: Session = Depends(get_session)):
    rows = s.exec(select(ServiceItem).where(ServiceItem.active == True, ServiceItem.key != "OTHER")  # noqa: E712
                  .order_by(ServiceItem.sort, ServiceItem.id)).all()
    return [_svc_out(x) for x in rows]


class ServiceIn(BaseModel):
    code: str = ""
    name: str = ""
    type: str = Field(default="single", pattern="^(single|package)$")
    sessions: Optional[float] = 1
    rate: Optional[float] = None
    quick: bool = True


def _check_service(s: Session, body: ServiceIn, editing: Optional[int]) -> None:
    if not body.code.strip() or not body.name.strip():
        raise HTTPException(400, "Enter a code and a name.")
    if body.rate is None or not (body.rate >= 0):
        raise HTTPException(400, "Enter a rate in AED.")
    if body.sessions is None or body.sessions < 1 or int(body.sessions) != body.sessions:
        raise HTTPException(400, "Sessions must be a whole number, 1 or more.")
    code = body.code.strip().upper()
    for x in s.exec(select(ServiceItem).where(ServiceItem.active == True)).all():  # noqa: E712
        if x.code.upper() == code and x.id != editing:
            raise HTTPException(400, f"That code is already used by {x.description or x.label}.")


@router.post("/services")
def create_service(body: ServiceIn, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    return save_service(s, me, body, None)


@router.put("/services/{sid}")
def update_service(sid: int, body: ServiceIn, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    return save_service(s, me, body, sid)


def save_service(s: Session, me: User, body: ServiceIn, sid: Optional[int]) -> dict:
    """Create (no `sid`) or update a service. Codes are stored upper-case (REQ-BSJ-011.A3)."""
    _check_service(s, body, sid)
    code, name = body.code.strip().upper(), body.name.strip()
    sessions = 1 if body.type == "single" else int(body.sessions or 1)
    if sid is None:
        last = s.exec(select(ServiceItem).where(ServiceItem.key != "OTHER").order_by(ServiceItem.sort.desc())).first()
        key = code
        n = 2
        while s.exec(select(ServiceItem).where(ServiceItem.key == key)).first():
            key, n = f"{code}-{n}", n + 1
        x = ServiceItem(key=key, code=code, description=name, short=name, label=name, rate=body.rate,
                        quick_add=body.quick, kind=body.type, sessions=sessions,
                        sort=(last.sort + 1) if last else 0)
        action, before = "create", {}
    else:
        x = s.get(ServiceItem, sid)
        if x is None or not x.active or x.key == "OTHER":
            raise HTTPException(404, "Service not found")
        before = _svc_out(x)
        if name != x.description:  # keep the quick-add / list labels in step with the bill name
            x.short = x.label = name
        x.code, x.description, x.rate, x.quick_add, x.kind, x.sessions = (
            code, name, body.rate, body.quick, body.type, sessions)
        action = "update"
    s.add(x)
    s.flush()
    audit.record(s, me, "service", x.id, action, audit.diff(before, _svc_out(x)))
    s.commit()
    return _svc_out(x)


@router.delete("/services/{sid}")
def remove_service(sid: int, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    x = s.get(ServiceItem, sid)
    if x is None or not x.active or x.key == "OTHER":
        raise HTTPException(404, "Service not found")
    x.active = False  # saved bills copy code/description/rate, so nothing else changes
    s.add(x)
    audit.record(s, me, "service", x.id, "remove")
    s.commit()
    return {"ok": True}


# ---------------------------------------------------------------- clinic details (REQ-BSJ-012)
CLINIC_KEYS = {"name": "clinic_name", "street": "clinic_street", "emirate": "clinic_emirate",
               "po": "clinic_po_box", "trn": "clinic_trn", "phone": "clinic_phone", "email": "clinic_email"}


class ClinicIn(BaseModel):
    name: str = ""
    street: str = ""
    emirate: str = ""
    po: str = ""
    trn: str = ""
    phone: str = ""
    email: str = ""


def _clinic(s: Session) -> dict:
    return {f: (row.value if (row := s.get(Setting, k)) else "") for f, k in CLINIC_KEYS.items()}


@router.get("/clinic")
def get_clinic(s: Session = Depends(get_session)):
    return _clinic(s)


@router.put("/clinic")
def save_clinic(body: ClinicIn, s: Session = Depends(get_session), me: User = Depends(require_admin)):
    if not body.name.strip():
        raise HTTPException(400, "Enter the clinic name.")
    before = _clinic(s)
    new = {f: getattr(body, f).strip() for f in CLINIC_KEYS}
    for f, k in CLINIC_KEYS.items():
        s.merge(Setting(key=k, value=new[f]))
    audit.record(s, me, "clinic", 1, "update", audit.diff(before, new))
    s.commit()
    return _clinic(s)
