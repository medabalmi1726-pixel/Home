# Hearth Family Hub — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Private Family Boundary**: Only the bootstrapped family owner (`medabalmi1726@gmail.com`, verified email) and verified Google accounts explicitly listed in `/familyInvites/{inviteKey}` (where `inviteKey == email.lower().replace('[^a-z0-9]', '_')` and `doc.email == request.auth.token.email.lower()`) can read or write any household document or subcollection.
2. **Master Gate Relational Sync**: Every subcollection document (`members`, `groceries`, `chores`, `announcements`) MUST belong to an existing parent `/households/{householdId}` document (`exists(...)` check) and carry a matching `householdId == householdId`. Revoking a family member's invite immediately removes access across all subcollections.
3. **PII Isolation**: Email addresses exist ONLY inside `/familyInvites/{inviteKey}`. Reading `/familyInvites` via `list` is restricted strictly to `isFamilyAdmin()`. Single-document `get` on `/familyInvites/{inviteKey}` is restricted to `isFamilyAdmin()` or the matching verified user checking their own invite key. `/households/{householdId}/members/{memberUid}` stores zero PII.
4. **Immutable Ownership & Temporal Integrity**: `createdAt`, `householdId`, `ownerUid`, `addedByUid`, `createdByUid`, `authorUid`, and `uid` cannot be mutated after creation. Every `create` requires `createdAt == request.time && updatedAt == request.time`, and every `update` requires `updatedAt == request.time`.
5. **Action-Based Updates & Validation Blueprints**: Every `create` and `update` invokes its standalone `isValid[Entity](incoming())` helper enforcing strict key sets, types, enums, regex IDs, bounded array sizes (`acknowledgedBy.size() <= 20`), and string length limits matching `firebase-blueprint.json` verbatim. Every `update` explicitly scopes allowed mutations via `incoming().diff(existing()).affectedKeys().hasOnly([...])`.
6. **Privilege Escalation Prevention**: Non-admin family members cannot grant themselves `role: "admin"`, cannot create/edit/delete `/familyInvites`, and cannot alter another member's roster profile.
7. **Live Location Privacy & Owner-Only Writes**: `/households/{householdId}/liveLocations/{memberUid}` is readable only by verified household members, writable strictly by the matching owner (`request.auth.uid == memberUid`), bounded to valid lat/lng/accuracy coordinates, and explicitly revocable (`isSharing: false` or document deletion).

## 2. The "Dirty Dozen" Adversarial Payloads

All 12 payloads below MUST evaluate to `PERMISSION_DENIED`:

1. **Unauthenticated Read** — `GET /households/family-home/groceries/item_1` with `auth: null`.
2. **Unverified Email Spoof** — `GET /households/family-home` with `auth.token.email = "medabalmi1726@gmail.com"` and `auth.token.email_verified = false`.
3. **Non-Family Stranger Read** — `GET /households/family-home/groceries/item_1` from verified `stranger@example.com` not in `/familyInvites`.
4. **PII Scraping Attack** — `LIST /familyInvites` from a regular non-admin invited family member.
5. **Cross-User Invite Peek** — `GET /familyInvites/other_gmail_com` from regular invited family member `alex@gmail.com`.
6. **Self-Admin Privilege Escalation** — `CREATE /households/family-home/members/uid_alex` with `{ role: "admin", ... }` by non-admin `uid_alex`.
7. **Shadow Ghost Field Injection** — `CREATE /households/family-home/groceries/item_2` containing valid fields plus `"isVerified": true`.
8. **Identity Spoofing on Grocery Add** — `CREATE /households/family-home/groceries/item_3` with `addedByUid: "someone_else"` != `request.auth.uid`.
9. **ID Poisoning / Resource Exhaustion** — `CREATE /households/family-home/groceries/bad$$id!with spaces` or a 200-character document ID.
10. **Client Timestamp Forgery** — `CREATE /households/family-home/announcements/ann_1` with `createdAt: Timestamp(2020-01-01)` != `request.time`.
11. **Value Poisoning on Update** — `UPDATE /households/family-home/groceries/item_1` changing `checked` to `"yes"` (string instead of bool) or `name` to a 500-char string.
12. **Unbounded Array / Immutable Field Tamper** — `UPDATE /households/family-home/announcements/ann_1` setting `acknowledgedBy` to 21 entries OR mutating `authorUid`.

## 3. Red Team Audit Matrix

Every collection (`/familyInvites`, `/households`, `/households/{householdId}/members`, `/households/{householdId}/groceries`, `/households/{householdId}/chores`, `/households/{householdId}/announcements`) is audited against:
- Shadow Update Test (`hasOnly` + `isValid[Entity]`)
- Email Spoofing Test (`email_verified == true` everywhere)
- PII Blanket Test (emails isolated to `/familyInvites`, admin or self only)
- Query Trust Test (`allow list` evaluates `resource.data` & family membership)
- Identity Spoofing, State Shortcutting, Resource Poisoning, Value Poisoning.
