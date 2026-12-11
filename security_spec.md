# Security Specification & Payload-First TDD (`PORDUS 2 WANAJAYA`)

## 1. Data Invariants
1. **Admin-Only Tournament Mutations**: Only verified committee admins (`email_verified == true` and either bootstrap email `dusun2.wanajaya@gmail.com` or registered in `/admins/{uid}`) can create, update, or delete `matches`, `defaultMatchOverrides`, `resultOverrides`, `teamPhotos`, or delete `comments`.
2. **Strict Schema & Size Bounds**: Every document write validates `hasAll(...)` + `hasOnly(...)` keys, string lengths (verbatim from `firebase-blueprint.json`), bounded array lengths, valid enums (`sport`, `status`), and valid IDs (`^[a-zA-Z0-9_-]+$`, `<= 128`).
3. **Temporal Integrity**: All `updatedAt` and `createdAt` server timestamp fields on Firestore documents must equal `request.time`.
4. **Immutable Public Comments**: Spectators may create valid comments (`name` 2..80 chars, `rw` 2..32 chars, `message` 3..500 chars, `createdAt == request.time`), cannot spoof `authorUid`, cannot edit existing comments, and cannot delete comments (admin-only moderation).
5. **PII Isolation**: `/admins/{uid}` contains admin email metadata and is readable only by the owner or bootstrap admin—never publicly listable. Public collections (`matches`, `defaultMatchOverrides`, `resultOverrides`, `teamPhotos`, `comments`) contain zero PII.

## 2. Dirty Dozen Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. Unauthenticated write to `/matches/m1` -> denied by `!isAdmin()`.
2. Non-admin verified user write to `/resultOverrides/m1` -> denied by `!isAdmin()`.
3. Admin email with `email_verified: false` write to `/matches/m1` -> denied by `email_verified == true`.
4. Shadow field injection (`isVerified: true` / `extraField: "hack"`) in `/matches/m1` -> denied by `hasOnly(...)`.
5. Oversized ID poisoning (`1500`-char document ID) on `/matches/{id}` -> denied by `isValidId()`.
6. Oversized team photo `imageUrl` (`> 800000` chars) on `/teamPhotos/{id}` -> denied by `imageUrl.size() <= 800000`.
7. Client-forged `updatedAt` timestamp (not `request.time`) on `/resultOverrides/m1` -> denied by `incoming().updatedAt == request.time`.
8. Invalid `sport` enum (`"Sepak Takraw"`) on `/matches/m1` -> denied by sport enum allowlist.
9. Unbounded `sets` array (`15` items) on `/resultOverrides/m1` -> denied by `sets.size() <= 10`.
10. Spectator updating or deleting another person's comment at `/comments/c1` -> denied (`update: if false`, `delete: if isAdmin()`).
11. Comment `authorUid` spoofing by unauthenticated user or mismatched UID -> denied by `authorUid == request.auth.uid`.
12. Public `get` or `list` on `/admins/{uid}` by non-admin user -> denied by `isBootstrapAdmin() || request.auth.uid == uid`.
