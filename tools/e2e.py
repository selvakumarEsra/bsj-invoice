"""End-to-end walk of the visit flow through the real UI (Playwright).

    python3 tools/e2e.py [--app http://127.0.0.1:8010]
"""
from __future__ import annotations

import argparse
import re
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


SAMPLE_EID = Path(__file__).resolve().parent.parent / "backend" / "app" / "assets" / "sample-eid-front.jpg"


def run(app: str, out: str | None) -> None:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 1440, "height": 1000})
        page = ctx.new_page()

        # unauthenticated → login (REQ-BSJ-002.A6)
        page.goto(f"{app}/visit/1/services")
        expect(page).to_have_url(re.compile(r"/login$"))

        # wrong password → design alert (A2); show/hide (A4)
        page.fill("#user", "cashier01")
        page.fill("#pw", "wrong-pass")
        page.get_by_role("button", name="Show").click()
        expect(page.locator("#pw")).to_have_attribute("type", "text")
        page.get_by_role("button", name="Hide").click()
        page.get_by_role("button", name="Sign in").click()
        expect(page.get_by_role("alert")).to_have_text("Username or password is incorrect.")

        page.fill("#pw", "elite123")
        page.get_by_role("button", name="Sign in").click()
        expect(page).to_have_url(re.compile(r"/visit/new/registration$"))
        expect(page.get_by_text("Cashier: [Cashier 1]")).to_be_visible()
        expect(page.get_by_text("Admin settings")).to_have_count(0)  # REQ-BSJ-009.A2
        page.goto(f"{app}/admin/users")
        expect(page).to_have_url(re.compile(r"/patients$"))
        page.goto(f"{app}/visit/new/registration")

        # registration: required fields, image upload → card read, save (REQ-BSJ-003, REQ-BSJ-008)
        page.get_by_role("button", name="Save & continue to payment").click()
        expect(page.get_by_role("alert")).to_contain_text("Fill in")
        expect(page.get_by_text("Scan the Emirates ID", exact=True)).to_be_visible()
        bad = Path(tempfile.mkdtemp()) / "notes.png"
        bad.write_bytes(b"this is not an image")
        upload = page.locator("input[type=file]").first
        upload.set_input_files(str(bad))
        expect(page.get_by_text("Couldn’t read this card")).to_be_visible()
        upload.set_input_files(str(SAMPLE_EID))
        expect(page.get_by_text("Card read from sample-eid-front.jpg")).to_be_visible()
        expect(page.get_by_text("7 details filled · 1 to check")).to_be_visible()
        expect(page.get_by_text("Check", exact=True)).to_be_visible()
        expect(page.locator("#name")).to_have_value("Ahmed Khalil Rahman")
        expect(page.locator("#name")).to_have_class(re.compile("auto"))
        page.fill("#exp", "01-01-2020")
        expect(page.get_by_text("EXPIRED", exact=True)).to_be_visible()
        page.fill("#exp", "18-06-2030")
        expect(page.get_by_text("Valid", exact=True)).to_be_visible()
        page.fill("#mob", "+971 55 000 1111")
        page.fill("#name", "E2E Patient")
        page.get_by_role("button", name="Save & continue to payment").click()
        expect(page).to_have_url(re.compile(r"/visit/\d+/payment$"))
        vid = re.search(r"/visit/(\d+)/", page.url).group(1)
        pid = ctx.request.get(f"{app}/api/visits/{vid}").json()["patient"]["id"]
        img = ctx.request.get(f"{app}/api/patients/{pid}/eid-image")
        assert img.ok and img.body() == SAMPLE_EID.read_bytes(), "stored Emirates ID image differs"
        expect(page.get_by_text(re.compile(r"E2E Patient · EBSJ-PT-\d{5}"))).to_be_visible()

        # payment (REQ-BSJ-004): default cash, insurer → tier, co-pay fields, card required
        expect(page.get_by_text("Insurance details are hidden in Cash mode.")).to_be_visible()
        page.get_by_role("button", name="Insurance + co-pay").click()
        page.get_by_role("button", name="Daman", exact=True).first.click()
        expect(page.get_by_role("button", name="Thiqa")).to_be_visible()
        expect(page.get_by_role("button", name="Basic / Abu Dhabi Plan")).to_have_attribute("aria-pressed", "true")
        page.get_by_role("button", name="Custom / Other").click()
        expect(page.locator("#cp")).to_be_visible()
        page.get_by_role("button", name="Thiqa").click()
        expect(page.locator("#dd")).to_be_visible()
        page.get_by_role("button", name="Insurance (direct billing)").click()
        expect(page.locator("#dd")).to_have_count(0)
        expect(page.get_by_text("AED 250.00").last).to_be_visible()
        page.get_by_role("button", name="Insurance + co-pay").click()
        page.get_by_role("button", name="Continue to services").click()
        expect(page.get_by_role("alert")).to_contain_text("member card")
        page.fill("#mc", "DM-1234")
        page.get_by_role("button", name="Continue to services").click()
        expect(page).to_have_url(re.compile(rf"/visit/{vid}/services$"))

        # services (REQ-BSJ-005)
        expect(page.get_by_text("Subtotal · 0 items")).to_be_visible()
        page.get_by_role("button", name="+ Initial assessment").click()
        page.get_by_role("button", name="+ Manual therapy & rehab").click()
        page.fill("#desc", "")
        page.get_by_role("button", name="+ Add to bill").click()
        expect(page.get_by_text("Add a description for the bill.")).to_be_visible()
        page.fill("#desc", "Dry needling")
        page.fill("#q", "1.5")
        page.get_by_role("button", name="+ Add to bill").click()
        expect(page.get_by_text("Quantity must be a whole number, 1 or more.")).to_be_visible()
        page.fill("#q", "1")
        page.fill("#d", "500")
        page.get_by_role("button", name="+ Add to bill").click()
        expect(page.get_by_text("Discount can’t be more than the line amount.")).to_be_visible()
        page.fill("#d", "0")
        page.get_by_role("button", name="+ Add to bill").click()
        expect(page.get_by_text("Subtotal · 3 items")).to_be_visible()
        page.get_by_role("button", name="Remove Dry needling").click()
        expect(page.get_by_text("Subtotal · 2 items")).to_be_visible()
        # 250 subtotal, 20 % co-pay → patient 50, payer 200
        expect(page.locator("text=Patient payable").locator("..")).to_contain_text("AED 50.00")
        expect(page.get_by_text("AED Fifty only")).to_be_visible()
        page.get_by_role("button", name="Card", exact=True).click()
        page.fill("#ref", "4242")
        page.select_option("#doc", index=2)
        page.get_by_role("button", name="Save & create bill copy").click()
        expect(page).to_have_url(re.compile(rf"/visit/{vid}/bill$"))

        # bill copy (REQ-BSJ-006)
        expect(page.get_by_text("TAX INVOICE")).to_be_visible()
        expect(page.get_by_text("E2E Patient")).to_be_visible()
        expect(page.get_by_text(re.compile(r"EBSJ/\d\d-\d\d/ORD/RC-\d{5}"))).to_be_visible()
        expect(page.get_by_text("Card", exact=True)).to_be_visible()
        expect(page.get_by_text("4242")).to_be_visible()
        expect(page.get_by_text("AED Fifty only")).to_be_visible()
        expect(page.get_by_text("[Physiotherapist 2] / Physiotherapy")).to_be_visible()
        expect(page.get_by_text(re.compile(r"Office#208.*Ajman, UAE · P\.O\. Box \[number\]"))).to_be_visible()
        if out:
            page.screenshot(path=f"{out}/e2e-bill.png", full_page=True)
        pdf = page.pdf(prefer_css_page_size=True, print_background=True)
        pages = len(re.findall(rb"/Type\s*/Page[^s]", pdf))
        assert pages == 1, f"print produced {pages} pages"

        # bills list
        page.goto(f"{app}/bills")
        expect(page.get_by_role("row", name=re.compile("E2E Patient")).first).to_be_visible()

        # all patients: search, edit with audit, new visit carries insurance (REQ-BSJ-013)
        page.goto(f"{app}/patients")
        page.fill("#q", "e2e PATIENT")
        expect(page.get_by_text(re.compile(r"Showing \d+ of \d+ patients"))).to_be_visible()
        expect(page.get_by_role("rowheader", name=re.compile("Ahmed"))).to_have_count(0)
        page.get_by_role("button", name="Edit E2E Patient", exact=True).first.click()
        expect(page.get_by_role("heading", name="Edit patient · E2E Patient")).to_be_visible()
        page.fill("#e-email", "e2e@example.com")
        page.get_by_role("button", name="Save changes").click()
        expect(page.get_by_text("Saved · change recorded in the audit log")).to_be_visible()
        page.fill("#q", "zz-no-such-patient")
        expect(page.get_by_text("No patients match")).to_be_visible()
        page.fill("#q", "e2e patient")
        page.get_by_role("button", name="New visit for E2E Patient").first.click()
        expect(page).to_have_url(re.compile(r"/visit/\d+/payment$"))
        expect(page.locator("#mc")).to_have_value("DM-1234")

        # admin settings feed the front desk (REQ-BSJ-009 … 012)
        actx = b.new_context(viewport={"width": 1440, "height": 1000})
        ap = actx.new_page()
        ap.goto(f"{app}/login")
        ap.fill("#user", "admin01")
        ap.fill("#pw", "admin123")
        ap.get_by_role("button", name="Sign in").click()
        expect(ap.get_by_text("Admin: [Admin name]")).to_be_visible()
        ap.get_by_role("link", name="Clinic details").click()
        ap.fill("#c-po", "4321")
        expect(ap.get_by_text(re.compile(r"P\.O\. Box 4321"))).to_be_visible()  # live preview
        ap.get_by_role("button", name="Save clinic details").click()
        expect(ap.get_by_role("status")).to_contain_text("Saved")
        ap.goto(f"{app}/visit/{vid}/bill")
        expect(ap.get_by_text(re.compile(r"P\.O\. Box 4321"))).to_be_visible()
        ap.goto(f"{app}/admin/physios")
        ap.get_by_role("button", name="+ Add to list").click()
        expect(ap.get_by_text("Enter a name.")).to_be_visible()
        ap.fill("#p-name", "Dr. E2E")
        ap.select_option("#p-dept", "Sports rehab")
        ap.get_by_role("button", name="+ Add to list").click()
        expect(ap.get_by_role("rowheader", name="Dr. E2E")).to_be_visible()
        ap.goto(f"{app}/admin/services")
        ap.fill("#s-code", "pt-e2e")
        ap.fill("#s-name", "E2E Session")
        ap.get_by_role("button", name="+ Add service").click()
        expect(ap.get_by_text("Enter a rate in AED.")).to_be_visible()
        ap.fill("#s-rate", "90")
        ap.get_by_role("button", name="+ Add service").click()
        expect(ap.get_by_role("cell", name="PT-E2E")).to_be_visible()
        ap.goto(f"{app}/visit/new/registration")
        expect(ap.locator("#th option", has_text="Dr. E2E – Sports rehab")).to_have_count(1)
        ap.goto(f"{app}/visit/1/services")
        expect(ap.get_by_role("button", name="+ E2E Session")).to_be_visible()
        # clean up so the run is repeatable
        ap.goto(f"{app}/admin/services")
        ap.once("dialog", lambda d: d.accept())
        ap.get_by_role("button", name="Remove E2E Session").click()
        expect(ap.get_by_role("cell", name="PT-E2E")).to_have_count(0)
        ap.goto(f"{app}/admin/physios")
        ap.once("dialog", lambda d: d.accept())
        ap.get_by_role("button", name="Remove Dr. E2E").click()
        expect(ap.get_by_role("rowheader", name="Dr. E2E")).to_have_count(0)
        ap.goto(f"{app}/admin/clinic")
        ap.fill("#c-po", "")
        ap.get_by_role("button", name="Save clinic details").click()
        expect(ap.get_by_role("status")).to_contain_text("Saved")
        actx.close()

        # responsive: no horizontal scroll at 1024 (REQ-BSJ-001.A3)
        for path in ("/visit/1/registration", "/visit/1/payment", "/visit/1/services", "/patients"):
            page.set_viewport_size({"width": 1024, "height": 900})
            page.goto(f"{app}{path}")
            page.wait_for_load_state("networkidle")
            sw = page.evaluate("document.documentElement.scrollWidth")
            assert sw <= 1024, f"{path} scrollWidth {sw}"
        b.close()
    print("E2E PASS")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--app", default="http://127.0.0.1:8010")
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    try:
        run(a.app, a.out)
    except Exception as e:  # noqa: BLE001
        print("E2E FAIL:", e)
        sys.exit(1)
