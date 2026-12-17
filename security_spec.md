# NestLoop (Hearth Family Hub) — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Private User & Household Boundary**: `/users/{userId}` stores the signed-in verified user's `householdId` and email (PII) and is strictly readable/writable only by the matching owner (`request.auth.uid == userId`, `request.auth.token.email_verified == true`).
2. **Multi-Household Master Gate**: A user can access `/households/{householdId}` and its subcollections ONLY if they are in `households/{householdId}.members` (verified dynamically via `get()` on the parent `/households/{householdId}` document) OR hold a verified legacy allowlist invite for `family-home`. Removing a UID from `members` synchronously revokes access to all subcollections.
3. **6-Digit Invite Code Lookup & Safe Join**: Invite code lookups query `/households` with `limit(1)` (`request.query.limit <= 1`), returning at most one matching household. Joining a household strictly enforces an atomic single-UID append (`affectedKeys().hasOnly(['members', 'updatedAt'])`, `members.size() == resource.data.members.size() + 1`, `request.auth.uid in members`, and bounded `members.size() <= 20`).
4. **Immutable Ownership & Temporal Integrity**: `createdAt`, `householdId`, `ownerUid`, `createdBy`, `inviteCode`, `addedByUid`, `createdByUid`, `authorUid`, and `uid` cannot be mutated after creation (except one-time backfill on legacy households lacking `inviteCode`/`createdBy`). Every `create` requires `createdAt == request.time && updatedAt == request.time`, and every `update` requires `updatedAt == request.time`.
5. **Action-Based Updates & Validation Blueprints**: Every `create` and `update` invokes its standalone `isValid[Entity](incoming())` helper enforcing strict key sets, types, enums, regex IDs, invite code regex (`^[A-HJ-NP-Z2-9]{6}$`), bounded array sizes (`<= 20`), and string length limits matching `firebase-blueprint.json` verbatim.
6. **Privilege Escalation Prevention**: Non-admin members cannot grant themselves `role: "admin"`, cannot rename/reseed another household's settings, and cannot alter another member's roster profile.
7. **Live Location Privacy & Owner-Only Writes**: `/households/{householdId}/liveLocations/{memberUid}` is readable only by verified household members, writable strictly by the matching owner (`request.auth.uid == memberUid`), bounded to valid lat/lng/accuracy coordinates, and explicitly revocable.

## 2. The "Dirty Dozen" Adversarial Payloads

All 12 payloads below MUST evaluate to `PERMISSION_DENIED`:

1. **Unauthenticated Read** — `GET /households/nest_abc/groceries/item_1` with `auth: null`.
2. **Unverified Email Spoof** — `GET /users/uid_1` or `GET /households/family-home` with `auth.token.email_verified = false`.
3. **Cross-User Profile Peek** — `GET /users/uid_other` or `LIST /users` by a different authenticated user (`uid_attacker`).
4. **Cross-Household Stranger Read** — `GET /households/nest_other/groceries/item_1` from verified user not in `nest_other.members`.
5. **Unbounded Household Scraping** — `LIST /households` without `limit(1)` from a user not in `resource.data.members`.
6. **Hijack Join Mutation** — `UPDATE /households/nest_abc` adding someone else's UID or changing `name`/`inviteCode` alongside `members`.
7. **Self-Admin Privilege Escalation** — `CREATE /households/nest_abc/members/uid_joiner` with `{ role: "admin", ... }` by a non-creator joiner.
8. **Shadow Ghost Field Injection** — `CREATE /households/nest_abc/groceries/item_2` containing valid fields plus `"isVerified": true`.
9. **Identity Spoofing on Grocery Add** — `CREATE /households/nest_abc/groceries/item_3` with `addedByUid: "someone_else"` != `request.auth.uid`.
10. **ID Poisoning / Resource Exhaustion** — `CREATE /households/nest_abc/groceries/bad$$id!with spaces` or invalid `inviteCode: "00OO11"`.
11. **Client Timestamp Forgery** — `CREATE /users/uid_1` with `createdAt: Timestamp(2020-01-01)` != `request.time`.
12. **Unbounded Array / Immutable Field Tamper** — `UPDATE /households/nest_abc/announcements/ann_1` setting `acknowledgedBy` to 21 entries OR mutating `authorUid`.
