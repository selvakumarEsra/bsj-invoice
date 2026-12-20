"""Cashier authentication with lockout (REQ-BSJ-002) and roles (REQ-BSJ-009)."""
from __future__ import annotations

import hashlib
import os
import hmac
import secrets
from datetime import datetime, timedelta

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlmodel import Session, or_, select

from .db import get_session
from .models import AuthSession, User

COOKIE = "bsj_session"
MAX_FAILS = 5
LOCK_MINUTES = 15
REMEMBER_DAYS = 7
SESSION_HOURS = 12
SECURE_COOKIES = os.environ.get("BSJ_SECURE_COOKIES") == "1"  # behind HTTPS in production (REQ-BSJ-015.A2)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def hash_password(pw: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${salt.hex()}${dk.hex()}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, salt_hex, dk_hex = stored.split("$")
    except ValueError:
        return False
    dk = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1)
    return hmac.compare_digest(dk.hex(), dk_hex)


def _now() -> datetime:
    return datetime.now()


class LoginIn(BaseModel):
    username: str
    password: str
    remember: bool = False


class UserOut(BaseModel):
    id: int
    username: str
    display_name: str
    role: str


def _out(u: User) -> UserOut:
    return UserOut(id=u.id, username=u.username, display_name=u.display_name, role=u.role)


DISABLED = "This account is disabled. Ask an admin to turn it back on."


BAD_CREDENTIALS = "Username or password is incorrect. After 5 failed tries the account locks for 15 minutes."


@router.post("/login", response_model=UserOut)
def login(body: LoginIn, response: Response, s: Session = Depends(get_session)):
    name = body.username.strip()
    user = s.exec(select(User).where(or_(User.username == name, User.staff_id == name))).first()
    now = _now()
    if user is None:
        raise HTTPException(401, BAD_CREDENTIALS)
    if user.locked_until and user.locked_until > now:
        raise HTTPException(423, f"Account locked until {user.locked_until:%H:%M}. "
                                 "After 5 failed tries the account locks for 15 minutes.")
    if not verify_password(body.password, user.password_hash):
        user.failed_count += 1
        if user.failed_count >= MAX_FAILS:
            user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            user.failed_count = 0
        s.add(user)
        s.commit()
        raise HTTPException(401, BAD_CREDENTIALS)
    if user.status != "Active":  # only revealed to someone who knows the password
        raise HTTPException(403, DISABLED)
    user.failed_count = 0
    user.locked_until = None
    user.last_login_at = now
    token = secrets.token_urlsafe(32)
    expires = now + (timedelta(days=REMEMBER_DAYS) if body.remember else timedelta(hours=SESSION_HOURS))
    s.add(AuthSession(token=token, user_id=user.id, expires_at=expires, persistent=body.remember))
    s.add(user)
    s.commit()
    response.set_cookie(
        COOKIE, token, httponly=True, samesite="lax", secure=SECURE_COOKIES,
        max_age=REMEMBER_DAYS * 86400 if body.remember else None,
    )
    return _out(user)


def current_user(
    bsj_session: str | None = Cookie(default=None), s: Session = Depends(get_session)
) -> User:
    if not bsj_session:
        raise HTTPException(401, "Not signed in")
    sess = s.get(AuthSession, bsj_session)
    if sess is None or sess.expires_at < _now():
        raise HTTPException(401, "Session expired")
    user = s.get(User, sess.user_id)
    if user is None or user.status != "Active":
        raise HTTPException(401, "Not signed in")
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "Admin":
        raise HTTPException(403, "Admin settings are for users with the Admin role.")
    return user


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return _out(user)


@router.post("/logout")
def logout(response: Response, bsj_session: str | None = Cookie(default=None),
           s: Session = Depends(get_session)):
    if bsj_session and (sess := s.get(AuthSession, bsj_session)):
        s.delete(sess)
        s.commit()
    response.delete_cookie(COOKIE)
    return {"ok": True}
