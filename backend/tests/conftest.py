import os
import tempfile

import pytest

_tmp = tempfile.mkdtemp()
os.environ["BSJ_DB"] = os.path.join(_tmp, "test.sqlite3")
# Run the same suite on PostgreSQL / MariaDB (REQ-BSJ-014.A1):
#   TEST_DATABASE_URL=postgresql+psycopg://bsj:bsj@127.0.0.1:55433/bsj_test uv run pytest
# The tables in that database are dropped first — point it at a throwaway database only.
if os.environ.get("TEST_DATABASE_URL"):
    os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
    from sqlmodel import SQLModel  # noqa: E402

    from app import models  # noqa: E402,F401
    from app.db import engine  # noqa: E402
    SQLModel.metadata.drop_all(engine)
else:
    os.environ.pop("DATABASE_URL", None)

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
