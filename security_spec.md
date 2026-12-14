# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. `catalogMovies/{movieId}`:
   - Public users may only `get` or `list` documents where `resource.data.published == true`.
   - Only verified admin users (`email_verified == true` and bootstrapped admin email or `/admins/{uid}` doc) may `create`, `update`, or `delete` documents.
   - `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
   - All string lengths, `yearNum` (`1900..2030`), `ottHub`, `streamKind`, and document IDs (`^[a-zA-Z0-9_\-]+$`, max 128 chars) are strictly bounded.
2. `users/{userId}`:
   - Strict owner-only access (`isOwner(userId)` or `isAdmin()`), never readable by arbitrary signed-in users.
   - `uid` must match `{userId}` and remain immutable.
3. `users/{userId}/watchlist/{itemId}` and `users/{userId}/history/{itemId}`:
   - Master Gate enforces parent `exists(/databases/$(database)/documents/users/$(userId))`, owner match, and verified email.
   - `ownerId` and `createdAt` are immutable; `updatedAt == request.time`.
4. `admins/{adminId}`:
   - Client writes are strictly forbidden (`allow write: if false`).

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Catalog Write**: `create /catalogMovies/m1` with `request.auth == null`.
2. **Non-Admin Catalog Write**: `create /catalogMovies/m1` by verified non-admin user.
3. **Admin Email Spoofing**: `create /catalogMovies/m1` with `email == 'by7484040420@gmail.com'` and `email_verified == false`.
4. **Shadow Field Injection**: `create /catalogMovies/m1` by admin with extra key `isSystemVerified: true`.
5. **ID Poisoning**: `create /catalogMovies/<1500-char-id>` or invalid characters (`../hack`).
6. **Timestamp Forgery**: `create /catalogMovies/m1` with client `createdAt` != `request.time`.
7. **Immutable Owner Tampering**: `update /catalogMovies/m1` modifying `ownerId` or `createdAt`.
8. **Unpublished Data Scraping**: `list /catalogMovies` without filtering `published == true` as unauthenticated user.
9. **Cross-User Profile Snooping**: `get /users/victimUid` by `attackerUid`.
10. **Cross-User Watchlist Write**: `create /users/victimUid/watchlist/item1` by `attackerUid` claiming `ownerId: attackerUid`.
11. **Self-Privilege Escalation**: `create /admins/attackerUid` with `{ uid: 'attackerUid', role: 'admin' }`.
12. **Value Type Poisoning**: `update /catalogMovies/m1` setting `yearNum: "hack"` or 50KB `title`.
