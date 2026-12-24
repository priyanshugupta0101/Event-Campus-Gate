# CampusGate

A college event QR gate check-in, attendee verification, and attendance tracking web application built with React, TypeScript, Tailwind CSS, Firebase (Auth + Firestore), Google Sheets API, and Excel export (`xlsx`).

## Features

- **Gate QR Scanner** — Verify attendee passes via live webcam/mobile camera, QR image upload, or handheld USB scanner / manual pass ID input with duplicate-entry protection.
- **Attendee Roster Management** — Add individual students, bulk import registrations from Excel (`.xlsx`/`.xls`) or CSV files, search/filter by department or status, and undo check-ins if needed.
- **QR Entry Pass Studio** — Generate unique QR codes for every attendee, download individual PNG entry badges, or print pass sheets.
- **Google Sheets & Excel Sync** — Create a new attendance Google Sheet or link an existing Google Form response sheet to auto-append verified check-ins, and download formatted Excel (`.xlsx`) or CSV reports.

## Project Structure

```text
├── docs/
│   └── SECURITY.md                 # Data invariants & Firestore rule specification
├── src/
│   ├── config/
│   │   └── firebase.ts             # Firebase & Google OAuth setup (env-first loader)
│   ├── constants/
│   │   └── sampleData.ts           # Sample college roster for quick testing
│   ├── types/
│   │   └── event.ts                # Shared TypeScript interfaces & validation limits
│   ├── services/
│   │   ├── eventService.ts         # Firestore CRUD & gate verification logic
│   │   ├── excelService.ts         # Excel (.xlsx/.csv) import & multi-tab export
│   │   └── sheetsService.ts        # Google Sheets API v4 sync & import
│   ├── utils/
│   │   ├── qrPass.ts               # QR code generation & PNG badge renderer
│   │   ├── security.ts             # URL validation & spreadsheet cell sanitization
│   │   └── sound.ts                # Audio feedback tones for gate scans
│   ├── components/
│   │   ├── auth/                   # Sign-in screen & Google Sign-In button
│   │   ├── common/                 # Error boundary & confirmation dialog
│   │   └── modals/                 # Event & attendee creation modals
│   ├── features/
│   │   ├── scanner/                # Gate QR scanner & recent scan log
│   │   ├── roster/                 # Attendee table, import & search
│   │   ├── passes/                 # Printable/downloadable QR pass studio
│   │   └── sync/                   # Google Sheets & Excel export panel
│   ├── App.tsx                     # Application shell & navigation
│   ├── main.tsx                    # React entry point
│   └── index.css                   # Tailwind theme & global styles
├── .env.example                    # Environment variable template (no secrets)
├── firebase-applet-config.example.json  # Firebase config template for local setup
├── firebase-blueprint.json         # Firestore entity & collection schema blueprint
├── firestore.rules                 # Firestore security rules
├── eslint.config.js                # ESLint configuration (including security rules)
├── index.html                      # HTML entry point
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment credentials** (never commit real secrets):
   - Option A: Copy `.env.example` to `.env.local` and fill in your `VITE_FIREBASE_*` values.
   - Option B: Copy `firebase-applet-config.example.json` to `firebase-applet-config.json` and fill in your Firebase project settings.

3. **Run the development server**
   ```bash
   npm run dev
   ```

4. **Type-check & build for production**
   ```bash
   npm run lint && npm run build
   ```

## Security & GitHub Hygiene

- Real credentials, `.env*` files, and `firebase-applet-config.json` are excluded via `.gitignore`.
- Google OAuth access tokens are held **only in memory** and never saved to `localStorage` or `sessionStorage`.
- All attendee, event, and scan-log records are protected by organizer-scoped Firestore security rules in `firestore.rules`.
- Spreadsheet exports neutralize formula-injection prefixes, and external links are validated to allow only `http:` / `https:` URLs.
- If `firebase-applet-config.json` was previously committed to GitHub, remove it from tracking with:
  ```bash
  git rm --cached firebase-applet-config.json
  git commit -m "Stop tracking local Firebase config"
  ```
