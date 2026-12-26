# DAR AL-TAJ Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Every document write requires an authenticated user with a verified email (`request.auth != null && request.auth.token.email_verified == true`), except `/admins` which is strictly read-only for the owner/admin.
2. PII (`email`, `phone`, `maskedId`, `customerName`, `city`) is isolated inside `/users/{userId}/private/info` and `/orders/{orderId}` and is strictly readable only by the owning user (`request.auth.uid == ownerId`) or a verified admin.
3. Public `/listings/{listingId}` documents contain zero PII (`email`, `phone`) and cannot be modified or deleted by non-owners.
4. `ownerId` / `uid` and `createdAt` fields are immutable after creation; `createdAt` and `updatedAt` must match `request.time`.
5. Terminal order statuses (`completed`, `cancelled`) cannot be overwritten by non-admin users.
6. All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars) and all strings/arrays enforce strict `.size()` bounds.
7. Saved chat threads (`/users/{userId}/chatThreads/{threadId}`) and their messages subcollection (`/users/{userId}/chatThreads/{threadId}/messages/{messageId}`) are strictly owner-scoped via `isOwner(userId)` and relational parent checks (`exists()`/`existsAfter()`).

## 2. Dirty Dozen Attack Payloads
1. **Unauthenticated read of PII**: `GET /users/userA/private/info` with `auth = null` -> `PERMISSION_DENIED`.
2. **Cross-user PII read**: `GET /users/userA/private/info` as `userB` -> `PERMISSION_DENIED`.
3. **Unverified email write**: `CREATE /listings/lst_1` with `email_verified: false` -> `PERMISSION_DENIED`.
4. **Identity spoofing on listing create**: `CREATE /listings/lst_2` by `userB` with `ownerId: "userA"` -> `PERMISSION_DENIED`.
5. **Shadow/Ghost field injection**: `CREATE /users/userA` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Self-promotion to admin**: `CREATE /admins/userB` as `userB` -> `PERMISSION_DENIED`.
7. **ID poisoning (1.5KB or invalid characters)**: `CREATE /listings/bad$id` -> `PERMISSION_DENIED`.
8. **Timestamp forgery**: `CREATE /listings/lst_3` with client-backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Immutable ownerId hijack on update**: `UPDATE /listings/lst_1` changing `ownerId` -> `PERMISSION_DENIED`.
10. **Terminal state mutation on order**: `UPDATE /orders/ord_1` (currently `status: "completed"`) by owner -> `PERMISSION_DENIED`.
11. **Unfiltered list scraping of orders**: `LIST /orders` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
12. **Unbounded array / oversized string DoW**: `CREATE /listings/lst_4` with `descriptionAr` > 1200 chars or `imageUrls.size() > 10` -> `PERMISSION_DENIED`.
