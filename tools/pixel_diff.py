"""Screenshot-diff every app screen against its design artboard (REQ-BSJ-001).

Needs: the API serving the built SPA (default http://127.0.0.1:8010) on a freshly
seeded database, and the design export served statically
(cd design && python3 -I -m http.server 8765).

    python3 tools/pixel_diff.py [--app URL] [--design URL] [--out DIR] [--threshold 1.0]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.sync_api import sync_playwright

SCREENS = [
    # name, design file, app path, width, height, prep, user
    ("login", "Login.dc.html", "/login", 1440, 900, None, None),
    ("registration", "Main.dc.html", "/visit/1/registration", 1440, 1240, None, "cashier01"),
    ("payment", "Payment.dc.html", "/visit/1/payment", 1440, 1320, "split", "cashier01"),
    ("services", "Services.dc.html", "/visit/1/services", 1440, 1240, None, "cashier01"),
    ("bill", "BillCopy.dc.html", "/visit/1/bill", 794, 1123, None, "cashier01"),
    ("patients", "Patients.dc.html", "/patients", 1440, 1700, "edit:Fatima Noor Hassan", "cashier01"),
    ("users", "Admin.dc.html", "/admin/users", 1440, 960, "edit:cashier01", "admin01"),
    ("physios", "AdminPhysios.dc.html", "/admin/physios", 1440, 860, None, "admin01"),
    ("admin-services", "AdminServices.dc.html", "/admin/services", 1440, 1060, None, "admin01"),
    ("clinic", "AdminClinic.dc.html", "/admin/clinic", 1440, 820, None, "admin01"),
]
PASSWORDS = {"cashier01": "elite123", "admin01": "admin123"}


def settle(page):
    page.wait_for_load_state("networkidle")
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(400)


def diff(a: Path, b: Path, out: Path) -> float:
    ia = np.asarray(Image.open(a).convert("RGB"), dtype=np.int16)
    ib = np.asarray(Image.open(b).convert("RGB"), dtype=np.int16)
    h, w = min(ia.shape[0], ib.shape[0]), min(ia.shape[1], ib.shape[1])
    ia, ib = ia[:h, :w], ib[:h, :w]
    mask = (np.abs(ia - ib).max(axis=2) / 255.0) > 0.1
    vis = (ia * 0.3).astype(np.uint8)
    vis[mask] = [255, 0, 80]
    Image.fromarray(vis).save(out)
    return 100.0 * mask.sum() / mask.size


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--app", default="http://127.0.0.1:8010")
    ap.add_argument("--design", default="http://127.0.0.1:8765")
    ap.add_argument("--out", default="pixel-out")
    ap.add_argument("--threshold", type=float, default=1.0)
    ap.add_argument("--only", default=None)
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    failed = False
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for name, dfile, path, w, h, prep, user in SCREENS:
            if a.only and name != a.only:
                continue
            ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
            page = ctx.new_page()
            page.goto(f"{a.design}/{dfile}")
            settle(page)
            page.screenshot(path=out / f"{name}-design.png", clip={"x": 0, "y": 0, "width": w, "height": h})
            if user:
                r = ctx.request.post(f"{a.app}/api/auth/login", data={"username": user, "password": PASSWORDS[user]})
                assert r.ok, r.text()
            page.goto(f"{a.app}{path}")
            settle(page)
            if prep == "split":
                page.get_by_role("button", name="Insurance + co-pay").click()
                page.wait_for_timeout(200)
            elif prep and prep.startswith("edit:"):
                page.get_by_role("button", name=f"Edit {prep[5:]}", exact=True).click()
                settle(page)
            page.mouse.move(w - 1, h - 1)
            page.screenshot(path=out / f"{name}-app.png", clip={"x": 0, "y": 0, "width": w, "height": h})
            pct = diff(out / f"{name}-design.png", out / f"{name}-app.png", out / f"{name}-diff.png")
            ok = pct <= a.threshold
            failed |= not ok
            print(f"{'PASS' if ok else 'FAIL'}  {name:13s} {pct:6.3f}% pixels differ")
            ctx.close()
        browser.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
