"""Database engine — PostgreSQL only (REQ-BSJ-014).

`DATABASE_URL` selects the server; unset means the development PostgreSQL from
docker-compose.dev.yml (`docker compose -f docker-compose.dev.yml up -d --wait`).
Production (docker-compose.yml) always sets it.
"""
from __future__ import annotations

import os

from sqlalchemy import inspect, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine, select

from .models import Counter


DEV_DATABASE_URL = "postgresql+psycopg://bsj:bsj@127.0.0.1:5433/bsj"
START_DEV_DB = "docker compose -f docker-compose.dev.yml up -d --wait"


def database_url() -> str:
    """Normalise DATABASE_URL to the psycopg 3 driver; refuse anything that isn't PostgreSQL."""
    url = os.environ.get("DATABASE_URL", "").strip() or DEV_DATABASE_URL
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            url = "postgresql+psycopg://" + url[len(prefix):]
    if not url.startswith("postgresql+psycopg://"):
        raise RuntimeError("DATABASE_URL must point at PostgreSQL (postgresql+psycopg://…); "
                           "other databases are not supported.")
    return url


def make_engine(url: str) -> Engine:
    return create_engine(url, pool_pre_ping=True, pool_recycle=1800)


engine = make_engine(database_url())


def set_engine(url: str) -> None:
    """Used by tests to point at a throwaway database."""
    global engine
    engine = make_engine(url)


def init_db() -> None:
    try:
        with engine.connect():
            pass
    except OperationalError as e:
        where = engine.url.render_as_string(hide_password=True)
        raise RuntimeError(f"Cannot reach PostgreSQL at {where}. For development, start it from the repo "
                           f"root with `{START_DEV_DB}` (or set DATABASE_URL).") from e
    SQLModel.metadata.create_all(engine)
    _add_missing_columns()
    _drop_retired_columns()


def _literal(v) -> str:
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def _add_missing_columns() -> None:
    """Tiny forward-only migration: add columns that newer models declare to existing tables."""
    insp = inspect(engine)
    q = engine.dialect.identifier_preparer.quote
    with engine.begin() as conn:
        for table in SQLModel.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl = col.type.compile(dialect=engine.dialect)
                default = col.default.arg if col.default is not None and not callable(col.default.arg) else None
                clause = "" if default is None else f" DEFAULT {_literal(default)}"
                conn.execute(text(f"ALTER TABLE {q(table.name)} ADD COLUMN {q(col.name)} {ddl}{clause}"))


# Columns removed from the models; dropped so their NOT NULL constraints can't break inserts.
RETIRED_COLUMNS = {"user": ["failed_count", "locked_until"]}  # sign-in lockout, removed (REQ-BSJ-002.A3)


def _drop_retired_columns() -> None:
    q = engine.dialect.identifier_preparer.quote
    with engine.begin() as conn:
        for table, cols in RETIRED_COLUMNS.items():
            for col in cols:
                conn.execute(text(f"ALTER TABLE IF EXISTS {q(table)} DROP COLUMN IF EXISTS {q(col)}"))


def get_session():
    with Session(engine) as s:
        yield s


def next_seq(s: Session, name: str) -> int:
    """Increment and return a named counter under a row lock (REQ-BSJ-014.A4).

    Callers commit with their own write, which releases the lock.
    """
    c = s.exec(select(Counter).where(Counter.name == name).with_for_update()).first()
    if c is None:
        c = Counter(name=name, value=0)
    c.value += 1
    s.add(c)
    s.flush()
    return c.value


def peek_seq(s: Session, name: str) -> int:
    c = s.exec(select(Counter).where(Counter.name == name)).first()
    return (c.value if c else 0) + 1
