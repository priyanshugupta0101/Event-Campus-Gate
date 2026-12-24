# CampusGate

A college event QR gate check-in, attendee verification, and attendance tracking web application built with React, TypeScript, Tailwind CSS, Firebase (Auth + Firestore), Google Sheets API, and Excel export (`xlsx`).

## Features

- **Gate QR Scanner** — Verify attendee passes via live webcam/mobile camera, QR image upload, or handheld USB scanner / manual pass ID input with duplicate-entry protection.
- **Attendee Roster Management** — Add individual students, bulk import registrations from Excel (`.xlsx`/`.xls`) or CSV files, search/filter by department or status, and undo check-ins if needed.
- **QR Entry Pass Studio** — Generate unique QR codes for every attendee, download individual PNG entry badges, or print pass sheets.
- **Google Sheets & Excel Sync** — Create a new attendance Google Sheet or link an existing Google Form response sheet to auto-append verified check-ins, and download formatted Excel (`.xlsx`) or CSV reports.

## Project Structure

```text
├── config/
│   ├── eslint.config.js                # ESLint config (includes Firestore rule checks)
│   └── firebase-applet-config.example.json  # Safe Firebase config template
├── docs/
│   ├── SECURITY.md                     # Security invariants & rule checklist
│   └── firebase-blueprint.json         # Firestore entity & collection schema blueprint
├── src/
│   ├── components/
│   │   ├── auth/                       # Sign-in screen & Google Sign-In button
│   │   ├── common/                     # Error boundary & confirmation dialog
│   │   └── modals/                     # Event & attendee creation modals
│   ├── config/
│   │   └── firebase.ts                 # Firebase & Google OAuth setup (env-first loader)
│   ├── constants/
│   │   └── sampleData.ts               # Sample college roster for quick testing
│   ├── features/
│   │   ├── scanner/                    # Gate QR scanner & recent scan log
│   │   ├── roster/                     # Attendee table, import & search
│   │   ├── passes/                     # Printable/downloadable QR pass studio
│   │   └── sync/                       # Google Sheets & Excel export panel
│   ├── services/
│   │   ├── eventService.ts             # Firestore CRUD & gate verification logic
│   │   ├── excelService.ts             # Excel (.xlsx/.csv) import & multi-tab export
│   │   └── sheetsService.ts            # Google Sheets API v4 sync & import
│   ├── types/
│   │   └── event.ts                    # Shared TypeScript interfaces & validation limits
│   ├── utils/
│   │   ├── qrPass.ts                   # QR code generation & PNG badge renderer
│   │   ├── security.ts                 # URL validation & spreadsheet cell sanitization
│   │   └── sound.ts                    # Audio feedback tones for gate scans
│   ├── App.tsx                         # Application shell & navigation
│   ├── index.css                       # Tailwind theme & global styles
│   └── main.tsx                        # React entry point
├── .env.example                        # Environment variable template (no secrets)
├── .gitignore                          # Excludes local secrets, configs & build output
├── firestore.rules                     # Deployed Firestore security rules
├── index.html                          # Vite HTML entry point
├── package.json                        # Dependencies & scripts
├── tsconfig.json                       # TypeScript configuration
├── vercel.json                         # Vercel Vite build, SPA rewrite & headers
└── vite.config.ts                      # Vite build configuration
```

## Deploy to Vercel

1. Push/sync this repository to GitHub (keep `firebase-applet-config.json` and `.env.local` out of Git).
2. In **Vercel**, import the GitHub repository (Vercel auto-detects Vite using `vercel.json`: build command `npm run build`, output directory `dist`).
3. Go to **Vercel → Project Settings → Environment Variables** and add these values from your local `firebase-applet-config.json` (or Firebase Console → Project Settings):
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_DATABASE_ID` *(required if using a named Firestore database like `ai-studio-...`)*
4. **Redeploy** the project in Vercel so Vite bakes the environment variables into the production bundle.
5. In **Firebase Console → Authentication → Settings → Authorized domains**, add your deployed Vercel domain (e.g. `your-app.vercel.app`) so Google Sign-In works.

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment credentials** (never commit real secrets):
   - Option A: Copy `.env.example` to `.env.local` and fill in your `VITE_FIREBASE_*` values.
   - Option B: Copy `config/firebase-applet-config.example.json` to `firebase-applet-config.json` and fill in your Firebase project settings.

3. **Run the development server**
   ```bash
   npm run dev
   ```

4. **Type-check, lint rules & build**
   ```bash
   npm run lint && npm run build
   npx eslint --config config/eslint.config.js firestore.rules
   ```

## Security & GitHub Hygiene

- Real credentials, `.env*` files, and `firebase-applet-config.json` are excluded via `.gitignore`.
- Google OAuth access tokens are held **only in memory** and never saved to `localStorage` or `sessionStorage`.
- All attendee, event, and scan-log records are protected by organizer-scoped Firestore security rules in `firestore.rules`.
- If `firebase-applet-config.json` was previously pushed to GitHub, remove it from tracking with:
  ```bash
  git rm --cached firebase-applet-config.json
  git commit -m "Stop tracking local Firebase config"
  ```
