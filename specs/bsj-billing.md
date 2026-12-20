---
id: BSJ-DOC
title: Elite BSJ – Patient Intake & Billing
owner: "@selvakumar"
priority: high
version: 2
---

<!-- id: BSJ-DOC -->
# Elite BSJ – Patient Intake & Billing

The front-desk web app for Elite Bone, Spine, Joint and Physiotherapy Center (Ajman, UAE). A cashier signs in and then works through a four-step visit flow: patient registration, then payment mode and insurance, then services and bill, then the bill copy (an A4 tax invoice).

The visual contract is the Claude Design export "Elite BSJ – Patient Intake & Billing". Revision 2 of the export (`…-project_v2.zip`) has ten artboards: `Login`, `Main`, `Payment`, `Services`, `BillCopy`, `Patients`, `Admin` (Users), `AdminPhysios`, `AdminServices` and `AdminClinic`. A copy is kept at `design/` in this repo. The app MUST reproduce those artboards pixel-for-pixel.

Stack (user-chosen): Python FastAPI backend, React (Vite + TypeScript) frontend, PostgreSQL database (the only supported engine, in development, tests and production — REQ-BSJ-014). Deployment: Docker Compose on Coolify — see REQ-BSJ-015.

Sample data note from the design: the patient, prices and insurer picks are placeholders. Logo is supplied; TRN, P.O. Box, phone, email, real service codes and rates and the VAT decision (0 % or 5 %) are still pending from the clinic. These MUST be configurable, not hard-coded.

Non-goals: real insurer claim submission (e-claims / DHPO), real OCR of the Emirates ID image (the read stays a stub that returns the sample card), creating new user accounts from the UI ("Accounts are created outside the billing system" — the CLI does it), e-mail delivery of password resets, and multi-clinic / multi-branch tenancy.

Test plan: backend acceptance tests (pytest: `backend/tests/`), a Playwright screenshot-diff (`tools/pixel_diff.py`) for REQ-BSJ-001 and a Playwright end-to-end flow (`tools/e2e.py`).

<!-- id: REQ-BSJ-001 -->
## Every screen MUST visually match its design artboard

Each screen renders with the design's fonts (Inter, Space Grotesk), colours, spacing, radii and copy. Screen-to-artboard mapping: `/login` → Login (1440×900), `/visit/:id/registration` → Main (1440×1240), `/visit/:id/payment` → Payment (1440×1320), `/visit/:id/services` → Services (1440×1240), `/visit/:id/bill` → BillCopy (794×1123), `/patients` → Patients (1440×1700), `/admin/users` → Admin (1440×960), `/admin/physios` → AdminPhysios (1440×860), `/admin/services` → AdminServices (1440×1060), `/admin/clinic` → AdminClinic (1440×820).

implementations:
  - frontend/src/components/Shell.tsx:Shell
  - frontend/src/styles.css

verifies:
  - tools/pixel_diff.py:main

## Acceptance
<!-- id: REQ-BSJ-001.A1 -->
- With the seeded sample visit, a 1440-px-wide screenshot of each of the four app screens differs from the matching artboard screenshot in no more than 1 % of pixels (per-channel threshold 0.1). The seeded visit is in Cash mode, matching the Services and BillCopy artboards. Payment is compared after clicking "Insurance + co-pay", because that is the state the artboard shows, with Sukoon Insurance / NextCare / Silver pre-filled on the seeded visit.
<!-- id: REQ-BSJ-001.A2 -->
- The bill copy screenshot at 794×1123 differs from the BillCopy artboard in no more than 1 % of pixels.
<!-- id: REQ-BSJ-001.A4 -->
- With the seeded sample data, the Patients screen (after choosing "Edit" on Fatima Noor Hassan) and the four admin screens (signed in as the seeded admin; Users after choosing "Edit" on cashier01) each differ from their artboard in no more than 1 % of pixels.
<!-- id: REQ-BSJ-001.A3 -->
- Layout reflows at narrower widths the way the design's flex-wrap does: the sidebar stacks above the content, with no horizontal page scroll at 1024 px.

<!-- id: REQ-BSJ-002 -->
## Cashier sign-in MUST authenticate against stored accounts

Cashier accounts live in the database and are created or reset outside the UI, through a CLI command. Passwords are stored as salted one-way hashes.

implementations:
  - backend/app/auth.py:login
  - backend/app/auth.py:current_user
  - frontend/src/pages/Login.tsx:Login

verifies:
  - backend/tests/test_api.py:test_wrong_password_never_locks
  - backend/tests/test_api.py:test_staff_id_login_and_me
  - backend/tests/test_api.py:test_requires_auth
  - tools/e2e.py:run

## Acceptance
<!-- id: REQ-BSJ-002.A1 -->
- Correct username or staff ID plus password creates a session and lands on a new visit's Registration step.
<!-- id: REQ-BSJ-002.A2 -->
- A wrong password or unknown username shows the red alert "Username or password is incorrect."
<!-- id: REQ-BSJ-002.A3 -->
- Failed attempts never lock an account: the correct password signs in no matter how many wrong ones preceded it.
<!-- id: REQ-BSJ-002.A4 -->
- The Show/Hide toggle switches the password field's visibility and its `aria-pressed` state.
<!-- id: REQ-BSJ-002.A5 -->
- "Keep me signed in on this counter" extends the session to 7 days. Without it, the session ends when the browser closes. [needs review: durations]
<!-- id: REQ-BSJ-002.A6 -->
- Every API route except sign-in and health returns 401 without a valid session. The frontend redirects to `/login` on 401.
<!-- id: REQ-BSJ-002.A7 -->
- The sidebar footer shows "Cashier: <display name>" of the signed-in user.

<!-- id: REQ-BSJ-003 -->
## Patient registration MUST create or update a patient with an auto-generated MPI

implementations:
  - backend/app/api.py:create_visit
  - backend/app/api.py:scan_eid
  - frontend/src/pages/Registration.tsx:Registration

verifies:
  - backend/tests/test_api.py:test_full_visit_flow
  - tools/e2e.py:run

## Acceptance
<!-- id: REQ-BSJ-003.A1 -->
- Saving a new patient assigns an MPI `EBSJ-PT-NNNNN` (5-digit, zero-padded, monotonically increasing). The MPI card shows it with a barcode and the compact form `EBSJPTNNNNN`.
<!-- id: REQ-BSJ-003.A2 -->
- "Upload image" or "Take photo" sends the card image to a scan endpoint that returns a card read (a mock read until OCR is integrated) and fills the identity fields, which are tinted to show they were auto-filled; fields the read is unsure of carry a "Check" badge. All fields stay editable. The scan zone shows the empty, reading, done ("Card read from <file name>") and error states from the design.
<!-- id: REQ-BSJ-003.A3 -->
- The expiry badge reads "Valid" (teal) when the ID expiry date is today or later, and "EXPIRED" (red) when it is earlier.
<!-- id: REQ-BSJ-003.A4 -->
- Save is refused, with an inline message, when full name, Emirates ID, mobile or assigned physiotherapist is empty.
<!-- id: REQ-BSJ-003.A5 -->
- "Save & continue to payment" persists the patient and the visit (encounter), then navigates to the Payment step.

<!-- id: REQ-BSJ-004 -->
## Payment step MUST capture billing mode and insurance details

implementations:
  - backend/app/api.py:update_payment
  - frontend/src/pages/Payment.tsx:Payment

verifies:
  - backend/tests/test_billing.py:test_copay_split_matches_design_sample
  - backend/tests/test_api.py:test_full_visit_flow
  - tools/e2e.py:run

## Acceptance
<!-- id: REQ-BSJ-004.A1 -->
- Three mode cards are shown: Cash (self-pay), Insurance (direct billing), Insurance + co-pay. Cash is the default for a new visit.
<!-- id: REQ-BSJ-004.A2 -->
- In Cash mode the insurance panel is replaced by the "Insurance details are hidden in Cash mode" notice.
<!-- id: REQ-BSJ-004.A3 -->
- Insurer, TPA and policy-tier chips come from master lists held in the database, using the design's 17 insurers and 11 TPAs. The tier list depends on the insurer (ADNIC, Daman and Cigna have their own lists; everyone else gets the standard list). Picking an insurer selects its first tier.
<!-- id: REQ-BSJ-004.A4 -->
- Choosing "Custom / Other" shows a "Custom policy name" field.
<!-- id: REQ-BSJ-004.A5 -->
- The Deductible and Co-pay fields appear only in Insurance + co-pay mode.
<!-- id: REQ-BSJ-004.A6 -->
- The "Who pays what" panel recomputes for a sample bill of AED 250.00: cash → patient 250 / insurer 0, insurance → 0 / 250, co-pay 20 % → 50 / 200.
<!-- id: REQ-BSJ-004.A7 -->
- "Continue to services" persists the mode and insurance fields on the visit.
<!-- id: REQ-BSJ-004.A8 -->
- In either insurance mode, saving is refused with an inline message when the member card number is empty. Cash mode never requires it.

<!-- id: REQ-BSJ-005 -->
## Services step MUST build the bill and compute totals

implementations:
  - backend/app/billing.py:compute_totals
  - backend/app/billing.py:amount_in_words
  - backend/app/api.py:update_services
  - frontend/src/pages/Services.tsx:Services

verifies:
  - backend/tests/test_billing.py:test_cash_totals
  - backend/tests/test_billing.py:test_vat_and_discount
  - backend/tests/test_billing.py:test_amount_in_words
  - tools/e2e.py:run

## Acceptance
<!-- id: REQ-BSJ-005.A1 -->
- Quick-add buttons (Initial assessment 150, Manual therapy & rehab 100, Electrotherapy / modality 80, Session package 540) add one line at the catalogue rate. Catalogue codes and rates come from the database.
<!-- id: REQ-BSJ-005.A2 -->
- The add form rejects input with these exact messages: empty description → "Add a description for the bill."; quantity that isn't a whole number ≥ 1 → "Quantity must be a whole number, 1 or more."; missing rate → "Enter a rate in AED."; discount above qty × rate → "Discount can’t be more than the line amount."
<!-- id: REQ-BSJ-005.A3 -->
- Line total = max(0, qty × rate − discount). Subtotal = sum of line totals. Removing a line updates every total.
<!-- id: REQ-BSJ-005.A4 -->
- Tax = round(subtotal × VAT %, 2). The VAT rate is a clinic setting (0 or 5, default 0) and is shown in the label "Tax (VAT n%)".
<!-- id: REQ-BSJ-005.A5 -->
- Split by mode. Cash: self-pay = subtotal and payer = 0. Insurance: payer = subtotal − deductible. Co-pay mode: co-pay = subtotal × co-pay %, payer = subtotal − deductible − co-pay. Patient payable = self-pay + deductible + co-pay + admin charge + tax. [needs review: whether VAT is billed to the patient or the payer in insurance modes]
<!-- id: REQ-BSJ-005.A6 -->
- "Amount paid now" defaults to patient payable. Patient balance due = patient payable − paid now. The amount in words follows the design's format, e.g. "AED Two Hundred Fifty only" or "AED Ten and Fifty Fils only".
<!-- id: REQ-BSJ-005.A7 -->
- Payment method (Cash, Card, Bank transfer, Online link) is a single-select toggle, and the reference field is saved with it.
<!-- id: REQ-BSJ-005.A8 -->
- "Save & create bill copy" persists the line items and payment, allocates a receipt number, and opens the bill copy. Saving with zero lines is refused.

<!-- id: REQ-BSJ-006 -->
## Bill copy MUST render the saved invoice as a printable A4 tax invoice

implementations:
  - backend/app/billing.py:receipt_no
  - backend/app/billing.py:encounter_no
  - frontend/src/pages/BillCopy.tsx:BillCopy

verifies:
  - backend/tests/test_billing.py:test_numbering
  - backend/tests/test_api.py:test_sample_visit_seeded
  - tools/e2e.py:run

## Acceptance
<!-- id: REQ-BSJ-006.A1 -->
- Every value on the bill copy comes from the saved visit: patient, MPI and barcode, encounter no, receipt no, doctor/department, dates, line items, the summary box and payment rows. (Revision 2 of the design dropped the token / room box.)
<!-- id: REQ-BSJ-006.A2 -->
- Encounter numbers follow `EBSJ/YY-YY/ENC-NNNNN` and receipt numbers follow `EBSJ/YY-YY/ORD/RC-NNNNN`. YY-YY is the clinic's financial year, and the counters never repeat.
<!-- id: REQ-BSJ-006.A3 -->
- Browser print produces exactly one A4 page with no app chrome.
<!-- id: REQ-BSJ-006.A4 -->
- Clinic name, TRN, street, emirate, P.O. Box, phone and email come from the clinic details saved on the admin Clinic details page (REQ-BSJ-012). An empty value prints its bracketed placeholder (e.g. `P.O. Box [number]`, `TRN: [TRN number]`).
<!-- id: REQ-BSJ-006.A5 -->
- Reopening a saved visit's bill copy reproduces the same document, and the "Bill copies" nav lists past bills.

<!-- id: REQ-BSJ-007 -->
## The app MUST run locally against a PostgreSQL database

implementations:
  - backend/app/seed.py:seed
  - backend/app/cli.py:main
  - backend/app/main.py:spa

verifies:
  - backend/tests/test_api.py:test_seed_idempotent

## Acceptance
<!-- id: REQ-BSJ-007.A1 -->
- One PostgreSQL database holds all data. First start creates the schema and seeds the master lists, the service catalogue, clinic settings and the sample visit.
<!-- id: REQ-BSJ-007.A2 -->
- A documented command creates a cashier account, e.g. `python -m app.cli create-user cashier01`.
<!-- id: REQ-BSJ-007.A3 -->
- The README documents one dev command for each side, and the backend serves the built frontend in production mode.
<!-- id: REQ-BSJ-007.A4 -->
- Re-running the seed on an existing database does not duplicate master data or the sample visit.

<!-- id: REQ-BSJ-008 -->
## The uploaded or photographed Emirates ID image MUST be stored on the patient record

The card image the front desk uploads or photographs during registration (or re-scans from All patients) is kept in the `patient` table itself, together with its original file name and media type, so it can be reopened later.

implementations:
  - backend/app/api.py:scan_eid
  - backend/app/api.py:_apply_eid_image
  - backend/app/api.py:get_eid_image
  - frontend/src/pages/Registration.tsx:Registration

verifies:
  - backend/tests/test_admin.py:test_eid_image_stored_on_patient
  - backend/tests/test_admin.py:test_eid_scan_rejects_non_image
  - tools/e2e.py:run

## Acceptance
<!-- id: REQ-BSJ-008.A1 -->
- Saving a registration after picking a JPEG, PNG, HEIC or WebP image stores the image bytes, file name and media type in the patient row; `GET /api/patients/{id}/eid-image` returns the same bytes with that media type.
<!-- id: REQ-BSJ-008.A2 -->
- A file that is not one of those image types, or is larger than 8 MB, is refused by the scan endpoint with a message, and the scan zone shows the "Couldn’t read this card" error state; nothing is stored.
<!-- id: REQ-BSJ-008.A3 -->
- Saving a registration without picking a new image keeps the previously stored image unchanged.

<!-- id: REQ-BSJ-009 -->
## Admin settings MUST be visible and usable only by users with the Admin role

implementations:
  - backend/app/auth.py:require_admin
  - backend/app/auth.py:login
  - frontend/src/components/Shell.tsx:Shell
  - frontend/src/App.tsx:AdminGuard

verifies:
  - backend/tests/test_admin.py:test_admin_routes_require_admin
  - backend/tests/test_admin.py:test_disabled_user_cannot_sign_in

## Acceptance
<!-- id: REQ-BSJ-009.A1 -->
- Every `/api/admin/*` endpoint and settings write returns 403 for a Cashier and succeeds for an Admin.
<!-- id: REQ-BSJ-009.A2 -->
- The "Admin settings" menu group (Users, Physiotherapists, Services & packages, Clinic details) appears in the sidebar only for Admins; the sidebar footer reads "Admin: <name>" or "Cashier: <name>".
<!-- id: REQ-BSJ-009.A3 -->
- A Disabled user cannot sign in and any existing session stops working.

<!-- id: REQ-BSJ-010 -->
## The Users page MUST let an Admin edit accounts, change roles, reset passwords and disable access

implementations:
  - backend/app/admin.py:update_user
  - backend/app/admin.py:reset_user_password
  - frontend/src/pages/admin/Users.tsx:Users

verifies:
  - backend/tests/test_admin.py:test_admin_user_edit_and_guards

## Acceptance
<!-- id: REQ-BSJ-010.A1 -->
- Saving the edit form stores full name, role, mobile, email and status; the table shows name, username, role, status and last sign-in.
<!-- id: REQ-BSJ-010.A2 -->
- An Admin cannot disable or demote their own account, and the last active Admin cannot be removed; the save is refused with a message.
<!-- id: REQ-BSJ-010.A3 -->
- "Send password reset" replaces the password with a one-time temporary password shown once to the Admin.

<!-- id: REQ-BSJ-011 -->
## Physiotherapists and services managed by an Admin MUST drive the front-desk lists

implementations:
  - backend/app/admin.py:add_staff
  - backend/app/admin.py:save_service
  - backend/app/api.py:masters
  - frontend/src/pages/admin/Physios.tsx:Physios
  - frontend/src/pages/admin/ServicesAdmin.tsx:ServicesAdmin

verifies:
  - backend/tests/test_admin.py:test_admin_physios_feed_masters
  - backend/tests/test_admin.py:test_admin_services_validation

## Acceptance
<!-- id: REQ-BSJ-011.A1 -->
- A physiotherapist / doctor added on the Physiotherapists page appears in the "Assigned physiotherapist" and "Doctor / Physiotherapist" dropdowns; a removed one no longer appears there, while past visits keep their doctor. Adding without a name shows "Enter a name."
<!-- id: REQ-BSJ-011.A2 -->
- Services marked "Quick add" become the quick-add buttons under "What was done today"; every active service appears in the "Add a service" list, with its rate.
<!-- id: REQ-BSJ-011.A3 -->
- Saving a service is refused with the design's messages: "Enter a code and a name.", "Enter a rate in AED.", "Sessions must be a whole number, 1 or more." and "That code is already used by <name>." Codes are stored upper-case.

<!-- id: REQ-BSJ-012 -->
## Clinic details MUST be saved in the database and printed on every bill

implementations:
  - backend/app/admin.py:save_clinic
  - frontend/src/pages/admin/Clinic.tsx:Clinic
  - frontend/src/pages/BillCopy.tsx:BillCopy

verifies:
  - backend/tests/test_admin.py:test_clinic_details_saved
  - tools/e2e.py:run

## Acceptance
<!-- id: REQ-BSJ-012.A1 -->
- "Save clinic details" stores clinic name, street / area, emirate, P.O. Box, TRN, phone / WhatsApp and email in the settings table; the bill footer preview updates as the Admin types.
<!-- id: REQ-BSJ-012.A2 -->
- After saving, every bill copy (new or reopened) shows the saved name, address line, phone, email and TRN.
<!-- id: REQ-BSJ-012.A3 -->
- Saving with an empty clinic name is refused with "Enter the clinic name." and the stored details stay unchanged.

<!-- id: REQ-BSJ-013 -->
## All patients MUST support search, editing with an audit trail, and starting a new visit

implementations:
  - backend/app/api.py:list_patients
  - backend/app/api.py:update_patient
  - backend/app/api.py:new_visit_for_patient
  - frontend/src/pages/Patients.tsx:Patients

verifies:
  - backend/tests/test_admin.py:test_patients_search_and_edit
  - backend/tests/test_admin.py:test_new_visit_for_existing_patient

## Acceptance
<!-- id: REQ-BSJ-013.A1 -->
- Search matches name, MPI, Emirates ID, mobile or insurance card number, ignoring case, spaces and hyphens; the All / Cash / Insurance filter narrows by usual payment; the count line reads "Showing all N patients" or "Showing X of N patients", and an empty result shows the "No patients match" message.
<!-- id: REQ-BSJ-013.A2 -->
- "Save changes" stores the edited details and writes an audit-log row naming the user, the patient and the changed fields; "Discard changes" restores the saved values.
<!-- id: REQ-BSJ-013.A3 -->
- "New visit" opens a new encounter for that patient on the Payment step, pre-filled with the insurance details of their previous visit.
<!-- id: REQ-BSJ-013.A4 -->
- "Recent visits & bills" lists the patient's last three billed visits with services, date, receipt number, doctor and amount, each linking to its bill copy.

<!-- id: REQ-BSJ-014 -->
## The app MUST use PostgreSQL as its only database

`DATABASE_URL` (`postgresql+psycopg://…`; `postgres://` and `postgresql://` are accepted) selects the database. When it is unset the app uses the development PostgreSQL from `docker-compose.dev.yml` (`127.0.0.1:5433`, database `bsj`); production sets it to the PostgreSQL in `docker-compose.yml`. There is no file-database fallback. The schema, seed and forward-only column migration run on start.

implementations:
  - backend/app/db.py:database_url
  - backend/app/db.py:_add_missing_columns
  - backend/app/db.py:next_seq

verifies:
  - backend/tests/test_api.py:test_seed_idempotent
  - backend/tests/test_admin.py:test_eid_image_stored_on_patient
  - backend/tests/test_api.py:test_postgres_only

## Acceptance
<!-- id: REQ-BSJ-014.A1 -->
- The full backend test suite runs against PostgreSQL.
<!-- id: REQ-BSJ-014.A2 -->
- Start-up is refused with a clear message when `DATABASE_URL` names a database other than PostgreSQL, or when the PostgreSQL server cannot be reached (the message says how to start the development database).
<!-- id: REQ-BSJ-014.A3 -->
- Emirates ID images up to 8 MB are stored intact (`bytea`).
<!-- id: REQ-BSJ-014.A4 -->
- Document-number counters are taken under a row lock, so two concurrent saves never receive the same encounter or receipt number.

<!-- id: REQ-BSJ-015 -->
## The app MUST deploy as a Docker Compose stack that Coolify can run

implementations:
  - Dockerfile
  - docker-compose.yml
  - scripts/release.sh

verifies:
  - tools/e2e.py:run
  - backend/tests/test_api.py:test_admin_password_follows_env

## Acceptance
<!-- id: REQ-BSJ-015.A1 -->
- `docker compose up --build` starts the app (API + built UI on one port) and PostgreSQL with a persistent volume; the app waits for the database to be healthy and passes its own health check.
<!-- id: REQ-BSJ-015.A2 -->
- Production starts without demo accounts or sample patients: the admin account comes from `BSJ_ADMIN_USERNAME` / `BSJ_ADMIN_PASSWORD`, and session cookies are `Secure` when `BSJ_SECURE_COOKIES=1`. A missing or short (under 8 characters) admin password is refused at start-up rather than creating an account without one.
<!-- id: REQ-BSJ-015.A6 -->
- `BSJ_ADMIN_PASSWORD` is the admin's password on every start: when the account already exists with a different password, start-up replaces it, so the configured password always signs in.
<!-- id: REQ-BSJ-015.A3 -->
- The compose file uses Coolify's generated `SERVICE_PASSWORD_*` / `SERVICE_FQDN_*` variables, so Coolify can deploy it with no edits, and still runs locally with defaults.
<!-- id: REQ-BSJ-015.A4 -->
- "Release" runs the tests, pushes `main` with a version tag to GitHub and triggers the Coolify deployment through its API; it stops before pushing if the tests fail or the working tree is dirty.
<!-- id: REQ-BSJ-015.A5 -->
- The stack includes a Cloudflare Tunnel connector authenticated by `CLOUDFLARED_TUNNEL_TOKEN`, which publishes the app through Cloudflare without opening inbound ports; it starts only after the app is healthy, and a missing token is refused at start-up. The local stack (`docker-compose.local.yml`) does not start the connector, so a developer machine never joins the production tunnel.
