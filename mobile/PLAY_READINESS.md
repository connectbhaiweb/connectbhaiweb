# Connect Bhai Android: Stage 6 readiness report (2026-11-29)

Status: prepared without the emulator (laptop heat) and without any release build. Nothing was published and no live server, database or account was touched.

## 1. What is verified and what is not

| Area | State |
|---|---|
| Typecheck, lint, 69 unit tests | Pass |
| Stage 0 and Stage 1 rows marked Covered in INVENTORY.md | Seen running on the Android emulator (360 x 640, debug build, local API, English) |
| Stage 1 rows marked Not verified | Still not verified |
| Admin, Customer, DSA and TIP dashboards (Stages 2 to 5) | Written; not run on any device. Every row is still open |
| Full lead flow across the four roles | Not run. Covered only by code review and unit tests of the flow rules |
| Payments: success, cancel, UPI, card, wallet, netbanking | Not run. Earlier: netbanking test payment and cancel message worked in Stage 0 |
| Release build, large phone, offline use, Hindi everywhere, real phone | Not done |
| 360 px website reference screenshots | Not taken for Stages 2 to 5 |

To close this, the emulator must run for about 2 hours (every dashboard row in English and Hindi, the lead flow, payments). The release build needs the API addresses below.

## 2. Decisions and inputs needed from you

1. `EXPO_PUBLIC_API_URL` for staging and for production (no release build until these are given).
2. Permission to run the emulator again (heats the laptop), or a real Android phone with USB debugging.
3. Whether the review accounts below go on staging or on the live server (see section 5).
4. Play developer account type: personal or organization (decides the 12 tester rule, section 7).
5. Whether Android is released before iOS starts.

## 3. Permissions

The merged manifest of the last debug build (from `D:\m`) lists these:

| Permission | Source | Needed | Action |
|---|---|---|---|
| INTERNET, ACCESS_NETWORK_STATE | App, Razorpay | Yes | Keep |
| ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION | expo-location | Yes, only when the user taps "Use my current location" | Keep; declare in Data safety and privacy policy |
| CAMERA | expo-image-picker | Yes, only for a DSA / TIP document photo | Keep; declare |
| NFC | Razorpay SDK | No (card tap not used) | Remove with `blockedPermissions` or accept; ask Razorpay if tap-to-pay needs it |
| READ_BASIC_PHONE_STATE | Razorpay SDK | No for the app; the SDK uses it for fraud checks | Remove if payments still work; test before release |
| ACCESS_LOCAL_NETWORK | Library on Android 17 | No | Check if it stays in the release manifest |
| RECORD_AUDIO, SYSTEM_ALERT_WINDOW, VIBRATE, USE_BIOMETRIC, USE_FINGERPRINT, ACCESS_WIFI_STATE | Debug tools and libraries | No | Listed in `app.json` `blockedPermissions`, yet still in the debug manifest |

Finding: `app.json` already blocks six of these, but the generated `android/` folder (git-ignored) was created before that list. A fresh `expo prebuild --clean` and a release build are needed to confirm they are gone. Until then this list is unverified. NFC and READ_BASIC_PHONE_STATE are not in `blockedPermissions` yet; adding them is an `app.json` change (app code, not frontend or backend) that needs your yes plus a payment test.

## 4. Privacy policy and in-app disclosure gaps

The website policy (`/privacy`, last updated 14 November 2026) does not mention:

- Location: the app asks for precise location to find the PIN code or pin a home, only on a tap. Not stored unless the user saves it. The policy must say what is collected, why, and whether it is stored or shared.
- Camera and photos: DSA / TIP document photos (KYC) are uploaded. The policy lists KYC data but not the camera or photo access.
- Device data from the payment SDK (Razorpay collects device and fraud signals) and from the speed test (network type, speed, ping).
- Push or WhatsApp consent text matches the policy (WhatsApp, SMS, email are listed).
- Children, data retention periods and a contact for data requests (a named grievance officer for India).

The website's Account Deletion page says to call or write. The app now deletes the account in the menu (Delete account). The page should mention the in-app path, and Play needs this page's URL as the deletion web link. Both pages are in `frontend/`, which this task may not change, so these are listed for you.

## 5. Review accounts (proposal, nothing created)

Google asks for login access for reviewers. Four accounts, fake mobile numbers in a range you control, each password 14+ characters set by you at creation and given only in the Play Console "App access" form (this report does not carry passwords):

| Role | Mobile (proposal) | Test data |
|---|---|---|
| Customer | 9000000101 | One request with a plan (booked), one installed connection with a router card (stand-in modem), one open payment of a small amount, one ticket |
| DSA | 9000000102 | Active account, PIN 452010, three leads (new, booked, installed), one commission |
| TIP | 9000000103 | Active account, one booked lead assigned, one installed customer, one open fee |
| Admin | 9000000104 | Admin role with the above data only |

Warning: an admin login on the live server shows real customer, partner and payment data. Do not give reviewers an admin account on production. Safer: put the review accounts on a staging server with fake data, and build a separate review build that points to staging (needs its own API address). If the review must use production, drop the admin account and describe admin screens with screenshots instead.

Payments in review: with live Razorpay keys a reviewer cannot test without paying real money. Use test keys on staging, or show the payment flow on the staging build.

The local seed (admin 9999999999, internal TIP 9000000000) is for the dev database only and must never be used in a store submission.

## 6. Google Play checks (rules read on 2026-11-29)

- Target API level: new apps and updates must target Android 16 (API 36) by 31 August 2026 ([Google Play help](https://support.google.com/googleplay/android-developer/answer/11926878)). React Native 0.88 in this app sets `targetSdk = 36` and `compileSdk = 37`, so the app meets it. Check the Play Console notice for the exact date.
- Account deletion: an app that creates accounts needs an in-app path and a web link to request deletion, and the Data safety form must answer the deletion questions ([Google Play help](https://support.google.com/googleplay/android-developer/answer/13327111)). The app has Delete account; the web page needs the update in section 4.
- New personal developer accounts (created after 13 November 2023) must run a closed test with at least 12 testers opted in for 14 days in a row before production access ([Google Play help](https://support.google.com/googleplay/android-developer/answer/14151465)). Organization accounts are exempt. A rejection restarts the clock.
- Payments policy: Connect Bhai sells real broadband installation and support services, which are physical or off-app services, so Razorpay is allowed and Google Play Billing is not required. Say this in the review notes.

## 7. Data safety answers (draft)

| Data type | Collected | Shared | Why | Optional |
|---|---|---|---|---|
| Name, email, phone, address | Yes | With the DSA / TIP serving the user and with payment and messaging services | Account, requests, support | Email optional |
| Precise location | Yes, on user action | No | Find PIN code, pin home | Yes |
| Photos (documents) | Yes, DSA / TIP only | With admin for KYC | KYC | Required for partners |
| Payment info | Handled by Razorpay, not stored by the app | Razorpay | Payments | Yes |
| Messages (chat, tickets) | Yes | With the other parties in the chat | Support | Yes |
| App activity: speed tests, Care plan readings | Yes | No | Service | Yes |
| Device or other IDs | By the payment SDK | Razorpay | Fraud checks | No |

Encryption in transit: yes (HTTPS). Deletion: in app and on the web page. Final answers must come from your lawyer or owner; this table is a draft from the code.

## 8. Store listing (draft)

- Title: Connect Bhai
- Short description (80): Compare broadband plans by PIN code in Indore and request a connection.
- Full description: compare fiber and Air Fiber plans, request a connection, track installation, pay, use Care plan and speed test; DSA and TIP partners manage leads, installations and earnings. Hindi and English.
- Screenshots: 360 x 640 shots are not enough. Play wants at least 2 phone screenshots (16:9 or 9:16, 320 to 3840 px). Take them from the release build once the emulator runs. A 1024 x 500 feature graphic is also needed.
- Review notes: login with the review accounts above; payments are for real broadband installation, plan and support services in India, taken through Razorpay; location is used only on a tap; the camera is used only for partner documents.

## 9. Testing plan

1. Emulator pass on a small (360 x 640) and a large phone (for example 412 x 915), English then Hindi, every inventory row.
2. Lead flow with four logins: customer request, DSA assigned, DSA books, DSA assigns TIP (telephone and order no.), TIP installs, commission created, admin pays out.
3. Payments: registration fee, install fee, Care plan fee, plan payment; success, cancel, failure; UPI, card, wallet, netbanking where test mode allows.
4. Offline: open with no network, login screen, pull to refresh, retry after reconnect.
5. Release build (after the API addresses): install on the emulator and on a real phone, check permissions with `adb shell dumpsys package`.
6. Closed test on Play: 12 testers for 14 days if the account is personal.

## 10. Not changed

`frontend/` and `backend/` untouched. `backend.zip` untouched. Nothing committed, pushed or merged.

## Update (2026-11-29): what was closed in code

- Privacy page now covers location, camera and photos, payment and network details, retention and a data contact; the Account Deletion page names the in-app path (Hindi lines added). The app copy was synced.
- `app.json` now blocks NFC and READ_BASIC_PHONE_STATE as well. Razorpay must be tested with a test payment on the next build to confirm it still works without them.
- Still needs a person: a fresh `expo prebuild --clean` and release build to read the final permission list, the four review accounts on a staging server, the closed test (12 testers, 14 days) if the account is personal, screenshots, the privacy contact name (grievance officer) and the API addresses.
