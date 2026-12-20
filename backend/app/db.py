"""Database engine (REQ-BSJ-014).

`DATABASE_URL` picks the engine:
  unset                              → SQLite file (`BSJ_DB`, default backend/bsj.sqlite3) — development
  postgresql+psycopg://u:p@host/db   → PostgreSQL — production default (docker-compose.yml)
  mysql+pymysql://u:p@host/db        → MariaDB / MySQL
"""
from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlmodel import Session, SQLModel, create_engine, select

from .models import Counter

DB_PATH = Path(os.environ.get("BSJ_DB", Path(__file__).resolve().parent.parent / "bsj.sqlite3"))


def database_url() -> str:
    url = os.environ.get("DATABASE_URL", "").strip()
    if url.startswith("postgres://"):  # Heroku/Coolify style → SQLAlchemy + psycopg 3
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    elif url.startswith(("mysql://", "mariadb://")):
        url = "mysql+pymysql://" + url.split("://", 1)[1]
    return url or f"sqlite:///{DB_PATH}"


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False})
    return create_engine(url, pool_pre_ping=True, pool_recycle=1800)


engine = make_engine(database_url())


def set_engine(url: str) -> None:
    """Used by tests to point at a throwaway database."""
    global engine
    engine = make_engine(url)


def init_db() -> None:
    SQLModel.metadata.create_all(engine)
    _add_missing_columns()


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
                # MySQL/MariaDB cannot give BLOB/TEXT columns a default; they stay NULL.
                clause = "" if default is None or "BLOB" in ddl or "TEXT" in ddl else f" DEFAULT {_literal(default)}"
                conn.execute(text(f"ALTER TABLE {q(table.name)} ADD COLUMN {q(col.name)} {ddl}{clause}"))


def get_session():
    with Session(engine) as s:
        yield s


def next_seq(s: Session, name: str) -> int:
    """Increment and return a named counter under a row lock (REQ-BSJ-014.A3).

    Callers commit with their own write, which releases the lock. SQLite ignores FOR UPDATE
    but serialises writers anyway.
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
