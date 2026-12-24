# e-Summit Check-In

A two-panel QR check-in and attendance platform built for college e-Summit registration desks — **4-digit PIN login for CTO/DTO and desk members**, organized Firebase collections, compact Stamp QR pass studio, Excel/CSV/Google Sheet import, one-click **Google Sheets & Drive** syncing, and direct **Gmail** stamp QR sending.

## Project Structure

- `server.ts` — Express server (Vite middleware in dev, static serving in production, safe Sheet link fetcher)
- `firestore.rules` — Schema-validated security rules for `registrations`, `members`, `check_ins`, and `settings`
- `docs/` — Data schema blueprint (`firebase-blueprint.json`) and security notes
- `config/` — ESLint rules config and example Firebase config template
- `src/`
  - `components/auth/` — 4-digit numeric PIN login screen (Team Member & Super Admin)
  - `components/admin/` — CTO / DTO Super Admin panel (Overview & Report, Users, Stamp QR Studio, Team Members, Sheet & Drive Sync, Email QR Passes, Settings)
  - `components/desk/` — Registration desk Team Member panel (QR Scanner + instant check-in popup + live dashboard)
  - `services/` — Firebase/localStorage data layer and direct Gmail / Google Sheets client
  - `utils/` — Salted SHA-256 PIN hashing, Stamp QR canvas renderer, universal file/sheet parser, spreadsheet sanitization

## Firebase Collections

- `registrations` — Event attendees, pass details, QR payload, email status, and check-in state
- `members` — Desk team members, technical domain, unique 4-digit PIN, and scan count
- `check_ins` — Immutable chronological scan log
- `settings/event` — Event name, logo, stamp defaults, and connected Google Sheet/Drive links
- `settings/security` — Salted SHA-256 hash of the shared CTO / DTO Super Admin PIN
