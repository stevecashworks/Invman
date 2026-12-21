# INVMAN Security Specification & Payload-First TDD

## 1. Core Data Invariants
1. **Strict Tenant Isolation**: Every operational record lives under `/businesses/{businessId}/...` and carries a matching `businessId` field. Access requires an active membership doc at `/businesses/{businessId}/members/{request.auth.uid}`.
2. **No Self-Role Escalation**: A user may only hold `role: 'owner'` when creating a brand-new business where `ownerId == request.auth.uid`. Joining an existing business requires a matching pending `/invites/{inviteId}` doc verified against `request.auth.token.email` (`email_verified == true`), and the invite must atomically transition to `accepted`. Active employees cannot edit their own `role`, `permissions`, or `status`.
3. **Immutable Financial & Inventory Ledgers**: Documents in `inventoryMovements`, `payments`, and `activityLogs` disallow `update` and `delete`.
4. **No Hard Deletion of Catalog History**: Products referenced by transactions are archived (`status: 'archived'`), never deleted. Sales and purchases disallow hard deletion; cancelled/refunded sales and received/cancelled purchases enforce terminal state locking.
5. **PII Isolation**: User profiles (`/users/{uid}`) and membership pointers (`/users/{uid}/memberships/{businessId}`) are strictly readable/writable only by `request.auth.uid == uid`.
6. **Temporal & Schema Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`. All creates enforce `hasAll` + `hasOnly`. All updates enforce `isValid[Entity](incoming())` and action-scoped `affectedKeys().hasOnly(...)`.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Cross-Tenant Product Read**: User A (member of `biz-1`) attempts `get` / `list` on `/businesses/biz-2/products`. -> `PERMISSION_DENIED`.
2. **Cross-Tenant Sale Injection**: User A creates `/businesses/biz-2/sales/s1` with `businessId: 'biz-2'`. -> `PERMISSION_DENIED`.
3. **Self-Promotion Attack**: Sales staff updates `/businesses/biz-1/members/{salesUid}` with `{ role: 'owner', permissions: ['settings.manage'] }`. -> `PERMISSION_DENIED`.
4. **Uninvited Workspace Join**: Random verified user creates `/businesses/biz-1/members/{attackerUid}` without a valid pending `/invites/{inviteId}`. -> `PERMISSION_DENIED`.
5. **Email Spoof Invite Acceptance**: Unverified user (`email_verified: false`) attempts to read or accept `/invites/inv-1` matching victim email. -> `PERMISSION_DENIED`.
6. **Shadow Field Injection on Product**: Manager creates product with extra `{ isFeaturedAdminHack: true }`. -> `PERMISSION_DENIED` (`hasOnly`).
7. **ID Poisoning**: User attempts to create `/businesses/biz-1/products/${'a'.repeat(250)}`. -> `PERMISSION_DENIED` (`isValidId`).
8. **Ledger Tampering**: Owner attempts to `update` or `delete` `/businesses/biz-1/inventoryMovements/mov-1`. -> `PERMISSION_DENIED`.
9. **Audit Log Erasure**: Owner attempts to `delete` `/businesses/biz-1/activityLogs/log-1`. -> `PERMISSION_DENIED`.
10. **Terminal State Unlock**: Manager updates a `cancelled` sale back to `status: 'completed'`. -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: User creates an expense with `createdAt: Timestamp(2020-01-01)`. -> `PERMISSION_DENIED` (`createdAt == request.time`).
12. **PII Snooping**: User A attempts `get` on `/users/{userBUid}`. -> `PERMISSION_DENIED`.
