# CampusGate Security Specification

## 1. Data Invariants
1. An `Event` cannot be created or modified unless `request.auth != null` and `request.auth.token.email_verified == true` and `organizerUid == request.auth.uid`.
2. An `Attendee` cannot exist without an existing parent `Event` whose `organizerUid` equals `request.auth.uid`.
3. Once an `Attendee` transitions from `status: "registered"` to `status: "checked_in"`, non-reset actions cannot overwrite `checkedInAt` or re-check-in; only an explicit organizer undo (`resetCheckIn`) or sync-flag update (`markSynced`) can modify allowed fields.
4. `ScanLog` documents are append-only by the verified organizer of the parent event and cannot be updated once written.
5. `createdAt`, `updatedAt`, and `scannedAt` must match `request.time`.

## 2. Client & Credential Hygiene
- `firebase-applet-config.json`, `.env*`, service account keys, and private certificates are excluded in `.gitignore`.
- No Firebase project IDs, database IDs, API keys, or personal emails are hardcoded in TypeScript source files.
- Google OAuth access tokens are stored strictly in runtime memory and cleared on sign-out.
- External links (`googleFormUrl`, `sheetUrl`) are restricted to `http:` and `https:` schemes.
- Spreadsheet exports (`.xlsx` / `.csv`) sanitize formula-injection prefixes while preserving valid international phone numbers.

## 3. Firestore Rules Test Scenarios (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Event Creation**: `auth = null` attempting `create /events/ev1`.
2. **Unverified Email Event Creation**: `email_verified = false` attempting `create /events/ev1`.
3. **Identity Spoofing on Event**: Authenticated user `uid_A` attempting `create /events/ev1` with `organizerUid: "uid_B"`.
4. **Shadow Ghost Field on Event**: Valid organizer attempting `create /events/ev1` with extra key `isAdminOverride: true`.
5. **Path ID Poisoning**: Creating `/events/invalid$id!with*badchars` or >128 char ID.
6. **Oversized String Exhaustion**: Creating an `Attendee` with `fullName` of 5,000 characters.
7. **Orphaned Attendee**: Creating `/events/nonexistent/attendees/att1`.
8. **Cross-Tenant Attendee Read/List**: `uid_B` attempting `list /events/ev1/attendees` owned by `uid_A`.
9. **Immutable Field Mutation**: Updating `Attendee.createdAt`, `Attendee.eventId`, or `Attendee.organizerUid`.
10. **Client Timestamp Forgery**: Creating `ScanLog` with `scannedAt` set to a past client timestamp instead of `serverTimestamp()`.
11. **Terminal Status Bypass**: Updating `Attendee` from `checked_in` to `checked_in` again via `checkIn` action, or injecting invalid `status: "vip_bypass"`.
12. **Blanket List Query Scraping**: Querying `/events` without filtering `organizerUid == request.auth.uid`.
