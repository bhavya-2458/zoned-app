# Zoned Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. `beta_users/{userId}` contains PII (`email`, `name`, `photoURL`). Only the authenticated verified owner (`request.auth.uid == userId`) or the verified Host can `get` it; only the verified Host can `list` the roster.
2. `beta_users/{userId}` can never store arbitrary/shadow fields or spoof another user's `uid` or `email`. `last_seen` must strictly equal `request.time`.
3. `feedback_reports/{reportId}` can be created by any verified signed-in user with `uid == request.auth.uid`, `email == request.auth.token.email`, `status == 'open'`, `createdAt == request.time`, `updatedAt == request.time`, and bounded `message` (3–2000 chars) and `bug_logs` (<= 20 entries).
4. `feedback_reports/{reportId}` can only be read by its author or the Host; `list` enforces `isHost() || resource.data.uid == request.auth.uid`. Only the Host can update `status` (`open` <-> `fixed`) and `updatedAt`.
5. `app_meta/{docId}` only permits `docId == 'banner'`. Public `get` is permitted for displaying the non-PII update announcement; `list` is denied; `create`/`update`/`delete` are strictly restricted to the verified Host.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Beta Check-In**: Write to `beta_users/u1` with `auth == null`.
2. **Shadow Field Injection on BetaUser**: Create `beta_users/u1` with `{ ..., isAdmin: true }`.
3. **Cross-User PII Read**: Signed-in user `u2` reads `beta_users/u1`.
4. **Blanket Roster Scrape**: Non-host user `u2` runs `list` on `beta_users`.
5. **Email Spoofing Attack**: User with `email: 'bhavya.panchal2458@gmail.com'` and `email_verified: false` reads `beta_users` or writes `app_meta/banner`.
6. **ID Poisoning**: Create `feedback_reports/<150-char-or-invalid-chars-id>` failing `isValidId()`.
7. **Feedback Identity Spoofing**: User `u1` creates `feedback_reports/r1` with `uid: 'u2'`.
8. **Feedback Status Shortcutting**: User `u1` creates `feedback_reports/r1` with `status: 'fixed'`.
9. **Client Timestamp Forgery**: Create `feedback_reports/r1` with `createdAt != request.time`.
10. **Non-Host Status Tampering**: Author `u1` updates `feedback_reports/r1` to set `status: 'fixed'`.
11. **Oversized Array / Value Poisoning**: Create `feedback_reports/r1` with 25 items in `bug_logs` or a 5000-char `message`.
12. **Unauthorized Banner Hijack**: Non-host user `u1` writes `app_meta/banner` or writes `app_meta/other_doc`.
