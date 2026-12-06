# Security Specification — منصة موجو (Mojo School Lost & Found)

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth**:
  - `/admins/{adminId}` and the bootstrapped verified school admin email (`ibnaljawzircy@gmail.com`) control catalog management and final handover verification (`received`).
  - `/lostItems/{itemId}` stores public, non-PII lost item records. Only admins can create, edit item metadata, delete, or mark an item `received` (تم الاستلام).
  - `/claimRequests/{claimId}` belongs to a specific `LostItem` (`itemId`) and a specific verified user (`claimantUid`). Creating a claim MUST verify via `exists()` and `get()` that the target `LostItem` exists and is `available`, and MUST atomically transition that `LostItem` to `claimed` with `activeClaimId == claimId` verified via `getAfter()`.
  - `/users/{userId}` stores private parent mobile numbers and student info. Strictly readable/writable only by the owner (`request.auth.uid == userId`) or school admin.
- **PII Isolation**:
  - Mobile phone numbers (`phone`, `parentPhone`) exist ONLY inside `/users/{userId}` and `/claimRequests/{claimId}`. Neither collection permits public reads or blanket `isSignedIn()` reads.
- **Terminal State Locking**:
  - Once a `LostItem` or `ClaimRequest` reaches `status == 'received'` (تم الاستلام), non-admin updates are strictly blocked; only `isAdmin()` may override.
- **Temporal Integrity**:
  - `createdAt` must equal `request.time` on creation and remain immutable thereafter. `updatedAt` must equal `request.time` on every create and update.

## 2. The "Dirty Dozen" Attack Payloads
Every one of these 12 adversarial payloads MUST result in `PERMISSION_DENIED`:

1. **Identity Spoofing on Claim Create**: Parent A tries to create a `ClaimRequest` with `claimantUid: "victim_uid"`.
2. **Self-Assigned Admin Privilege Escalation**: Non-admin user tries to create `/admins/{myUid}` or inject `isAdmin: true` into `/users/{myUid}`.
3. **Shadow Field Injection (Ghost Field)**: Parent adds an unexpected key `isVerified: true` to `/users/{uid}` or `/claimRequests/{id}`.
4. **Unverified Email Spoofing**: User with `email: "ibnaljawzircy@gmail.com"` and `email_verified: false` tries to create a `/lostItems/{id}` document.
5. **PII Blanket Read on ClaimRequests**: Authenticated Parent B tries to `get` or `list` Parent A's `/claimRequests/{claimId}` containing `parentPhone`.
6. **PII Blanket Read on Users**: Authenticated Parent B tries to `get` `/users/parentA`.
7. **State Shortcutting (Skip to Received)**: Parent tries to update `/lostItems/{itemId}` directly to `status: "received"` instead of `status: "claimed"`.
8. **Orphaned Claim Write (No Atomic Batch)**: Parent creates `/claimRequests/{claimId}` without atomically updating `/lostItems/{itemId}` to `status: "claimed"` and `activeClaimId: claimId`.
9. **Double-Claiming an Already Claimed/Received Item**: Parent B tries to claim a `/lostItems/{itemId}` whose `status` is already `"claimed"` or `"received"`.
10. **Path Variable Poisoning (ID Injection)**: Attacker tries to write `/claimRequests/bad..id$with/spaces` or a 200-character ID.
11. **Value Poisoning & Denial-of-Wallet Oversized String**: Parent tries to write a 5000-character `parentName` or invalid `parentPhone: "not-a-phone"`.
12. **Timestamp Tampering & Immutable Field Mutation**: Parent tries to forge `createdAt` to a past timestamp or mutate `createdBy` / `createdAt` during an update.
