# 🎟️ E-Summit 2027 Check-In

A simple, fast, two-panel QR check-in and attendance management platform built for college event registration desks. It helps organizers import attendees, generate and email branded QR passes, scan tickets smoothly at the gate, and keep live attendance synced across devices.

**Live App:** [eventcampusgate.vercel.app](https://eventcampusgate.vercel.app)

---

## How It Works

The platform uses a **4-digit PIN gate** to separate organizers from registration desk volunteers while keeping all data synced in real time:

```text
Attendee List (Excel / CSV / Google Sheet / Manual)
                    │
                    ▼
        Super Admin Panel (CTO / DTO)
   Manage Users · QR Passes · Team PINs · Emails
                    │
         Real-Time Cloud Sync
                    │
                    ▼
      Team Member Panel (Entry Desks)
   Camera Scan · Upload QR · Manual Check-In
                    │
                    ▼
  Live Attendance Counts · Logs · Excel & Sheets Export
```

- Every change made by the Super Admin (new attendee, edited QR code, new volunteer PIN) appears immediately at all desks.
- Every scan made by a Team Member immediately updates the Super Admin overview, team leaderboards, and export files.
- Login sessions stay active across browser reloads until you explicitly click **Sign Out**.

---

## Features by Panel

### 🔐 1. PIN Sign-In Screen
- Clean numeric keypad with physical keyboard support (`0–9`, `Backspace`, `Enter`, `Escape`).
- Separate tabs for **Team Member** and **Super Admin**.
- Subtle tactile press feedback and soft error shake on incorrect PIN entry.

### 🛠️ 2. Super Admin Panel (CTO / DTO)

- **Overview & Report:** Live counters for Total Registered, Checked In, Remaining, and Emails Sent. Includes per-team-member check-in breakdown and one-click **Export Team Report**.
- **Registered Users:** Add attendees manually, edit details, search/filter by status (`All`, `Checked In`, `Remaining`), reset a mistaken check-in, delete entries, or bulk-import lists via Excel, CSV, or Google Sheet link.
- **QR Codes (Pass Studio):**
  - Preview every attendee's official **Pass Template** or **Plain QR Only** with an interactive flip-card preview.
  - Edit or save custom/existing QR values per attendee (or reset back to their generated Pass ID).
  - Download high-resolution PNG passes individually or generate an A4 **Print Sheet** containing all passes.
- **Team Members:** Create desk volunteer accounts by domain (`Web Dev`, `Creative`, `SMM`, `Technical`, `Operations`, `Logistics`), automatically assign unique 4-digit PINs, pause/reactivate accounts, and track how many guests each member has checked in.
- **Sheets & Export:** Connect Google Sheets & Drive (with one-click sync), push attendance data safely, or download a complete multi-sheet Excel workbook (`.xlsx`).
- **Email QR Passes:** Connect Gmail and send personalized emails containing each attendee's branded QR pass **inline in the email body** plus a downloadable **PNG attachment**. Includes confirmation prompts before sending and live status tracking (`Pending`, `Sent`, `Failed`).
- **Settings:** Upload your full horizontal event logo (automatically scaled cleanly without cropping), customize Event Name, Date, Venue, email subject/message templates, and update the shared Super Admin PIN.

### 📱 3. Team Member Panel (Registration Desk)
- **Live Camera Scanner:** Works on phones and laptops with camera switcher support.
- **Upload QR Image:** Scan a ticket screenshot or image file directly if a camera isn't available.
- **Manual Lookup:** Check in attendees quickly using a QR value, Pass ID, email address, or phone number.
- **Instant Check-In Popups & Audio Feedback:** Clear color- and text-coded outcomes with distinct chimes:
  - **Checked In** (valid entry marked successfully)
  - **Already Checked In** (prevents duplicate entries and shows who scanned them & when)
  - **New from QR** / **Invalid** (clear warning feedback)
- **Live Activity Log:** Switch between **My Scans** and **All Scans**, paired with real-time total, checked-in, remaining, and personal scan counters.

---

## Handling Existing / External Tickets (e.g., Concept QRs)

If some attendees already received QR codes from another platform before event day, you can handle them in two ways:

1. **Import & Add Existing Buyers:** Upload an Excel/CSV file or paste a Google Sheet link under **Import Users** (or add individuals manually). Duplicate emails/Pass IDs are automatically detected and skipped.
2. **Choose Your QR Flow:**
   - **Option A — Use Existing QRs:** Map the external QR text/ticket ID column during import (or paste it into the **QR Value** field in **QR Codes**). Desk scanners will recognize those exact existing QR codes and mark attendees checked in normally.
   - **Option B — Issue New Branded QRs:** Leave the QR value as the generated Pass ID and send each attendee their fresh official E-Summit pass card directly through **Email QR Passes**.

---

## Branded QR Pass Template

Email passes and pass downloads automatically combine:
- The official event pass template artwork
- A high-contrast, easy-to-scan QR code (preserving imported external QR codes exactly)
- The attendee's full name and pass type badge

Every email includes the pass **inline in the message** and as a **`.png` file attachment** (`{PassID}-qr-pass.png`) so attendees can easily save it offline before reaching the gate.

---

## Operational Notes

- **Security:** Super Admin PINs are stored as salted SHA-256 hashes. Google Workspace connections stay strictly in browser memory during the active session.
- **Data Persistence:** All registrations, team accounts, settings, and scan logs sync through Cloud Firestore so deployments and page refreshes never wipe event records. Event name and logo settings are also cached locally for instant, flicker-free loading.
- **Capacity Guidance:** Designed comfortably for standard college summit turnouts (up to ~1,500 pre-loaded registrations and 200 team accounts in live view; Gmail sending limits apply per Google account — typically 500 emails/day for personal Gmail and 2,000/day for Workspace accounts).

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your Firebase and Google Workspace configuration values.
3. **Run in development:**
   ```bash
   npm run dev
   ```
4. **Build for production:**
   ```bash
   npm run build
   ```

---

## Tech Stack

React · TypeScript · Vite · Tailwind CSS · Express · Firebase Firestore & Auth · Google Sheets, Drive & Gmail APIs · jsQR & QRCode · SheetJS (xlsx)
