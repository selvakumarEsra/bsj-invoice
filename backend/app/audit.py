"""Audit trail for edits made outside the visit flow (REQ-BSJ-013.A2, admin pages)."""
from __future__ import annotations

import json
from typing import Any

from sqlmodel import Session

from .models import AuditLog, User


def diff(before: dict[str, Any], after: dict[str, Any]) -> dict[str, list[Any]]:
    return {k: [before.get(k), v] for k, v in after.items() if before.get(k) != v}


def record(s: Session, user: User | None, entity: str, entity_id: int, action: str,
           changes: dict[str, Any] | None = None) -> None:
    s.add(AuditLog(user_id=user.id if user else None, entity=entity, entity_id=entity_id,
                   action=action, changes=json.dumps(changes or {}, default=str, ensure_ascii=False)))
