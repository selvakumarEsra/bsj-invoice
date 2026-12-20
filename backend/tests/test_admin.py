"""Admin settings, patients directory and Emirates ID image storage (REQ-BSJ-008 … 013)."""
import base64
import json

from sqlmodel import Session, select

from app import db
from app.models import AuditLog, Patient, User

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")


def _img(raw=PNG, mime="image/png", name="card-front.png"):
    return {"name": name, "mime": mime, "data": "data:%s;base64,%s" % (mime, base64.b64encode(raw).decode())}


def _reg(**kw):
    body = {"full_name": "Test Patient", "emirates_id": "784-2000-0000000-1", "mobile": "+971 50 000 0000",
            "physio_id": 1, "gender": "Male"}
    body.update(kw)
    return body


def test_eid_image_stored_on_patient(authed):
    """REQ-BSJ-008.A1, A3"""
    scan = authed.post("/api/eid/scan", json=_img())
    assert scan.status_code == 200 and scan.json()["check"] == ["nationality"]
    v = authed.post("/api/visits", json=_reg(eid_image=_img(), scanned=True)).json()
    pid = v["patient"]["id"]
    assert v["patient"]["has_eid_image"] and v["patient"]["eid_image_name"] == "card-front.png"
    assert "eid_image" not in v["patient"]
    with Session(db.engine) as s:
        p = s.get(Patient, pid)
        assert p.eid_image == PNG and p.eid_image_mime == "image/png"
    r = authed.get(f"/api/patients/{pid}/eid-image")
    assert r.status_code == 200 and r.content == PNG and r.headers["content-type"] == "image/png"
    # saving again without a new image keeps it
    authed.put(f"/api/visits/{v['visit']['id']}/registration", json=_reg(full_name="Renamed"))
    assert authed.get(f"/api/patients/{pid}/eid-image").content == PNG


def test_eid_scan_rejects_non_image(authed):
    """REQ-BSJ-008.A2"""
    r = authed.post("/api/eid/scan", json=_img(raw=b"%PDF-1.4 not an image", mime="image/png"))
    assert r.status_code == 400 and "isn’t an image" in r.json()["detail"]
    big = b"\xff\xd8\xff" + b"0" * (8 * 1024 * 1024 + 10)
    assert authed.post("/api/eid/scan", json=_img(raw=big, mime="image/jpeg")).status_code == 413
    r = authed.post("/api/visits", json=_reg(eid_image=_img(raw=b"nope")))
    assert r.status_code == 400


def test_admin_routes_require_admin(authed):
    """REQ-BSJ-009.A1 — a cashier gets 403 everywhere under /api/admin and on settings writes."""
    assert authed.get("/api/auth/me").json()["role"] == "Cashier"
    for method, url in [("get", "/api/admin/users"), ("get", "/api/admin/staff"), ("get", "/api/admin/services"),
                        ("get", "/api/admin/clinic"), ("put", "/api/admin/clinic"), ("post", "/api/admin/staff")]:
        r = getattr(authed, method)(url, **({"json": {}} if method != "get" else {}))
        assert r.status_code == 403, url
    assert authed.put("/api/settings", json={"values": {"vat_rate": "5"}}).status_code == 403


def test_disabled_user_cannot_sign_in(client):
    """REQ-BSJ-009.A3"""
    assert client.post("/api/auth/login", json={"username": "admin01", "password": "admin123"}).status_code == 200
    users = {u["username"]: u for u in client.get("/api/admin/users").json()}
    c1 = users["cashier01"]
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as other:
        assert other.post("/api/auth/login", json={"username": "cashier01", "password": "elite123"}).status_code == 200
        r = client.put(f"/api/admin/users/{c1['id']}", json={**c1, "status": "Disabled"})
        assert r.status_code == 200
        assert other.get("/api/auth/me").status_code == 401  # existing session ended
        r = other.post("/api/auth/login", json={"username": "cashier01", "password": "elite123"})
        assert r.status_code == 403 and "disabled" in r.json()["detail"]
    client.put(f"/api/admin/users/{c1['id']}", json={**c1, "status": "Active"})


def test_admin_user_edit_and_guards(admin):
    """REQ-BSJ-010.A1-A3"""
    users = {u["username"]: u for u in admin.get("/api/admin/users").json()}
    me, c2 = users["admin01"], users["cashier02"]
    r = admin.put(f"/api/admin/users/{c2['id']}", json={**c2, "name": "Noor", "mobile": "+971 55 1", "status": "Active"})
    assert r.json()["name"] == "Noor" and r.json()["status"] == "Active"
    r = admin.put(f"/api/admin/users/{me['id']}", json={**me, "role": "Cashier"})
    assert r.status_code == 400 and "your own admin access" in r.json()["detail"]
    temp = admin.post(f"/api/admin/users/{c2['id']}/reset-password").json()["temporary_password"]
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as other:
        assert other.post("/api/auth/login", json={"username": "cashier02", "password": temp}).status_code == 200
    with Session(db.engine) as s:
        assert s.exec(select(AuditLog).where(AuditLog.entity == "user")).first() is not None
        u = s.exec(select(User).where(User.username == "cashier02")).one()
        u.status, u.display_name = "Disabled", "[Cashier 2]"
        s.add(u)
        s.commit()


def test_admin_physios_feed_masters(admin):
    """REQ-BSJ-011.A1"""
    assert admin.post("/api/admin/staff", json={"name": " ", "department": "Spine"}).json()["detail"] == "Enter a name."
    st = admin.post("/api/admin/staff", json={"name": "Dr. Test", "department": "Sports rehab", "licence": "DHA-1"}).json()
    assert any(x["id"] == st["id"] for x in admin.get("/api/masters").json()["staff"])
    assert admin.delete(f"/api/admin/staff/{st['id']}").status_code == 200
    assert not any(x["id"] == st["id"] for x in admin.get("/api/masters").json()["staff"])
    assert not any(x["id"] == st["id"] for x in admin.get("/api/admin/staff").json())


def test_admin_services_validation(admin):
    """REQ-BSJ-011.A2, A3"""
    def post(**kw):
        body = {"code": "PT-DN", "name": "Dry Needling Session", "type": "single", "sessions": 1, "rate": 120, "quick": True}
        body.update(kw)
        return admin.post("/api/admin/services", json=body)
    assert post(code="").json()["detail"] == "Enter a code and a name."
    assert post(rate=None).json()["detail"] == "Enter a rate in AED."
    assert post(type="package", sessions=2.5).json()["detail"] == "Sessions must be a whole number, 1 or more."
    assert post(code="pt-asmt").json()["detail"] == "That code is already used by Physiotherapy – Initial Assessment."
    svc = post(code="pt-dn").json()
    assert svc["code"] == "PT-DN"
    m = admin.get("/api/masters").json()["services"]
    assert any(x["code"] == "PT-DN" and x["quick_add"] and x["short"] == "Dry Needling Session" for x in m)
    r = admin.put(f"/api/admin/services/{svc['id']}", json={**svc, "quick": False, "rate": 130})
    assert r.json()["rate"] == 130 and not r.json()["quick"]
    admin.delete(f"/api/admin/services/{svc['id']}")
    assert not any(x["code"] == "PT-DN" for x in admin.get("/api/masters").json()["services"])


def test_clinic_details_saved(admin):
    """REQ-BSJ-012.A1, A2 — saved to the settings table and served to the bill copy."""
    before = admin.get("/api/admin/clinic").json()
    assert before["street"].startswith("Office#208") and before["po"] == "" and before["trn"] == ""
    r = admin.put("/api/admin/clinic", json={**before, "po": "4321", "trn": "100000000000003"})
    assert r.json()["po"] == "4321"
    st = admin.get("/api/masters").json()["settings"]
    assert st["clinic_po_box"] == "4321" and st["clinic_trn"] == "100000000000003"
    r = admin.put("/api/admin/clinic", json={**before, "name": "  "})
    assert r.status_code == 400 and r.json()["detail"] == "Enter the clinic name."
    assert admin.get("/api/admin/clinic").json()["po"] == "4321"
    admin.put("/api/admin/clinic", json=before)


def test_patients_search_and_edit(authed):
    """REQ-BSJ-013.A1, A2, A4"""
    allp = authed.get("/api/patients").json()
    assert allp["total"] >= 6
    names = [r["name"] for r in allp["rows"]]
    assert names.index("Ahmed Khalil Rahman") < names.index("Fatima Noor Hassan") < names.index("Aisha Rahim Siddiqui")
    assert [r["name"] for r in authed.get("/api/patients", params={"q": "sk 0099381"}).json()["rows"]] == ["Fatima Noor Hassan"]
    assert [r["name"] for r in authed.get("/api/patients", params={"q": "7841978"}).json()["rows"]] == ["Rajesh Kumar Menon"]
    ins = authed.get("/api/patients", params={"pay": "Insurance"}).json()["rows"]
    assert {r["name"] for r in ins} >= {"Fatima Noor Hassan", "Maria Santos Cruz", "Aisha Rahim Siddiqui"}
    assert all(r["pay"] == "Insurance" for r in ins)
    fatima = next(r for r in allp["rows"] if r["name"] == "Fatima Noor Hassan")
    assert fatima["visits"] == 6 and fatima["last_visit"] == "2026-12-13"
    d = authed.get(f"/api/patients/{fatima['id']}").json()
    assert [h["receipt_no"] for h in d["history"]] == ["EBSJ/26-27/ORD/RC-01470", "EBSJ/26-27/ORD/RC-01459",
                                                       "EBSJ/26-27/ORD/RC-01448"]
    p = d["patient"]
    body = {k: p[k] for k in ("full_name", "emirates_id", "eid_expiry", "nationality", "dob", "gender", "mobile",
                              "email", "address", "emergency_contact", "referring_doctor", "card_no",
                              "physio_id", "usual_payment")}
    r = authed.put(f"/api/patients/{fatima['id']}", json={**body, "email": "fatima@example.com"})
    assert r.status_code == 200 and r.json()["patient"]["email"] == "fatima@example.com"
    assert authed.put(f"/api/patients/{fatima['id']}", json={**body, "mobile": ""}).status_code == 400
    with Session(db.engine) as s:
        log = s.exec(select(AuditLog).where(AuditLog.entity == "patient", AuditLog.entity_id == fatima["id"])).all()[-1]
        assert json.loads(log.changes) == {"email": ["", "fatima@example.com"]} and log.user_id is not None
    authed.put(f"/api/patients/{fatima['id']}", json=body)


def test_new_visit_for_existing_patient(authed):
    """REQ-BSJ-013.A3"""
    fatima = next(r for r in authed.get("/api/patients").json()["rows"] if r["name"] == "Fatima Noor Hassan")
    v = authed.post(f"/api/patients/{fatima['id']}/visits").json()
    assert v["patient"]["id"] == fatima["id"] and v["visit"]["receipt_no"] is None
    assert v["visit"]["mode"] == "insurance" and v["visit"]["insurer"] == "Sukoon Insurance"
    assert v["visit"]["member_card"] == "SK-0099-381-22"
