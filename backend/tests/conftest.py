import os

import pytest

# Tests run on PostgreSQL (REQ-BSJ-014.A1). Default: the dev database server from docker-compose.dev.yml,
# using a separate `bsj_test` database that is created if missing and wiped (all tables dropped) per run.
TEST_URL = os.environ.get("TEST_DATABASE_URL", "postgresql+psycopg://bsj:bsj@127.0.0.1:5433/bsj_test")
os.environ["DATABASE_URL"] = TEST_URL


def _ensure_database(url: str) -> None:
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    u = make_url(url)
    admin = create_engine(u.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as c:
        if not c.execute(text("SELECT 1 FROM pg_database WHERE datname = :d"), {"d": u.database}).scalar():
            c.execute(text(f'CREATE DATABASE "{u.database}"'))
    admin.dispose()


_ensure_database(TEST_URL)
from sqlmodel import SQLModel  # noqa: E402

from app import models  # noqa: E402,F401
from app.db import engine  # noqa: E402

SQLModel.metadata.drop_all(engine)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def authed(client):
    r = client.post("/api/auth/login", json={"username": "cashier01", "password": "elite123"})
    assert r.status_code == 200, r.text
    return client


@pytest.fixture()
def admin(client):
    r = client.post("/api/auth/login", json={"username": "admin01", "password": "admin123"})
    assert r.status_code == 200, r.text
    return client
