from sqlmodel import Session, select

from app import db
from app.models import User
from app.seed import seed


def _reset_user():
    with Session(db.engine) as s:
        u = s.exec(select(User).where(User.username == "cashier01")).one()
        u.failed_count, u.locked_until = 0, None
        s.add(u)
        s.commit()


def test_requires_auth(client):
    assert client.get("/api/masters").status_code == 401
    assert client.get("/api/health").status_code == 200


def test_lockout_after_five_failures(client):
    _reset_user()
    for _ in range(5):
        r = client.post("/api/auth/login", json={"username": "cashier01", "password": "nope"})
        assert r.status_code == 401
        assert "After 5 failed tries" in r.json()["detail"]
    r = client.post("/api/auth/login", json={"username": "cashier01", "password": "elite123"})
    assert r.status_code == 423
    _reset_user()


def test_success_resets_counter(client):
    _reset_user()
    for _ in range(4):
        client.post("/api/auth/login", json={"username": "cashier01", "password": "nope"})
    assert client.post("/api/auth/login", json={"username": "cashier01", "password": "elite123"}).status_code == 200
    with Session(db.engine) as s:
        assert s.exec(select(User).where(User.username == "cashier01")).one().failed_count == 0


def test_staff_id_login_and_me(client):
    _reset_user()
    r = client.post("/api/auth/login", json={"username": "EBSJ-ST-001", "password": "elite123", "remember": True})
    assert r.status_code == 200
    assert "Max-Age" in r.headers["set-cookie"]
    assert client.get("/api/auth/me").json()["display_name"] == "[Cashier 1]"


def test_sample_visit_seeded(authed):
    v = authed.get("/api/visits/1").json()
    assert v["patient"]["mpi"] == "EBSJ-PT-00412"
    assert v["visit"]["encounter_no"] == "EBSJ/26-27/ENC-00981"
    assert v["visit"]["receipt_no"] == "EBSJ/26-27/ORD/RC-01544"
    assert v["totals"]["patient_payable"] == 250
    assert v["paidInWords"] == "AED Two Hundred Fifty only"


def test_seed_idempotent(authed):
    seed()
    seed()
    m = authed.get("/api/masters").json()
    assert len(m["insurers"]) == 17 and len(m["tpas"]) == 11
    assert len(authed.get("/api/bills").json()) >= 1
    assert m["tiers"]["byInsurer"]["Daman"][0] == "Basic / Abu Dhabi Plan"


def test_full_visit_flow(authed):
    reg = {"full_name": "", "emirates_id": "784", "mobile": "+971", "physio_id": 1}
    assert authed.post("/api/visits", json=reg).status_code == 400
    reg["full_name"] = "Test Patient"
    nxt = authed.get("/api/patients/next-mpi").json()["mpi"]
    v = authed.post("/api/visits", json=reg).json()
    vid = v["visit"]["id"]
    assert v["patient"]["mpi"] == nxt
    pay = {"mode": "split", "insurer": "Daman", "tier": "Thiqa", "member_card": ""}
    assert authed.put(f"/api/visits/{vid}/payment", json=pay).status_code == 400
    pay["member_card"] = "X-1"
    assert authed.put(f"/api/visits/{vid}/payment", json=pay).status_code == 200
    assert authed.put(f"/api/visits/{vid}/services", json={"lines": []}).status_code == 400
    bad = {"lines": [{"code": "X", "description": "d", "qty": 1, "rate": 10, "discount": 20}]}
    assert authed.put(f"/api/visits/{vid}/services", json=bad).status_code == 400
    ok = {"doctor_id": 1, "lines": [{"code": "PT-ASMT", "description": "Assessment", "qty": 1, "rate": 250}]}
    out = authed.put(f"/api/visits/{vid}/services", json=ok).json()
    assert out["totals"]["patient_payable"] == 50 and out["totals"]["payer_payable"] == 200
    rc = out["visit"]["receipt_no"]
    assert rc.startswith("EBSJ/") and "/ORD/RC-" in rc
    again = authed.put(f"/api/visits/{vid}/services", json=ok).json()
    assert again["visit"]["receipt_no"] == rc  # re-save keeps the same receipt number


def test_postgres_only(monkeypatch):
    """REQ-BSJ-014.A2 — no SQLite (or other) fallback; unset means the dev Postgres; unreachable is explained."""
    import pytest
    from app import db
    from app.db import DEV_DATABASE_URL, database_url
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert database_url() == DEV_DATABASE_URL
    monkeypatch.setattr(db, "engine", db.make_engine("postgresql+psycopg://u:p@127.0.0.1:1/none"))
    with pytest.raises(RuntimeError, match="Cannot reach PostgreSQL.*docker-compose.dev.yml"):
        db.init_db()
    monkeypatch.setenv("DATABASE_URL", "sqlite:///bsj.sqlite3")
    with pytest.raises(RuntimeError, match="must point at PostgreSQL"):
        database_url()
    monkeypatch.setenv("DATABASE_URL", "postgres://u:p@db:5432/bsj")
    assert database_url() == "postgresql+psycopg://u:p@db:5432/bsj"
