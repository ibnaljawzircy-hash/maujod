# Security Specification — منصة موجود (Mawjood School Lost & Found)

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth**:
  - `/admins/{adminId}` and the bootstrapped verified school admin email (`ibnaljawzircy@gmail.com`) control full catalog management, permanent deletion, homepage hero settings, and staff delegation.
  - `/staffMembers/{staffId}` stores delegated school team members (student name, normalizedName, admin-managed accessCode, active live toggle, tokenVersion). Strictly readable and writable ONLY by verified `isAdmin()` (never readable by non-admins or public users).
  - `/lostItems/{itemId}` stores non-PII lost item records (`hidden: false` is publicly readable; `hidden: true` is restricted to admins/active staff). Supports an optional bounded `images` array (1..4 strings, each `<= 200000` chars) in addition to primary `imageUrl`. Active staff have full create/update permissions for publishing, delivering, visibility, and adding/changing item photos (`imageUrl`, `images`), while permanent deletion remains strictly `isAdmin()`-only.
  - `/claimRequests/{claimId}` belongs to a specific `LostItem` (`itemId`) and a specific verified user (`claimantUid`). Creating a claim MUST verify via `exists()` and `get()` that the target `LostItem` exists, is visible (`hidden == false`), and is `available`, and MUST atomically transition that `LostItem` to `claimed` with `activeClaimId == claimId` verified via `getAfter()`.
  - `/siteSettings/{settingId}` (`public` doc only) stores hero image URL, permanent demo deletion flag, and aggregate visit/star-rating totals. Only `isAdmin()` can create, delete, or modify `heroImageUrl` / `demosPermanentlyDeleted`; verified users can increment `visitCount` by `+1` or add a single `1..5` star rating atomically.
  - `/users/{userId}` stores private parent mobile numbers and student info. Strictly readable/writable only by `isOwner(userId)` or `isAdmin()`.
- **PII & Credential Isolation**:
  - Mobile phone numbers (`phone`, `parentPhone`) and team `accessCode` values exist ONLY inside `/users/{userId}`, `/staffMembers/{staffId}`, and `/claimRequests/{claimId}`. None of these collections permit public reads or blanket `isSignedIn()` reads, and `/staffMembers/{staffId}` is strictly `isAdmin()`-only.
- **Terminal State Locking**:
  - Once a `LostItem` or `ClaimRequest` reaches `status == 'received'` (تم الاستلام), non-management updates are strictly blocked; only `isAdmin()` or `isActiveStaff()` may override.
- **Temporal Integrity**:
  - `createdAt` must equal `request.time` on creation and remain immutable thereafter. `updatedAt` must equal `request.time` on every create and update.

## 2. The "Dirty Dozen" Attack Payloads
Every one of these 12 adversarial payloads MUST result in `PERMISSION_DENIED`:

1. **Identity Spoofing on Claim Create**: Parent A tries to create a `ClaimRequest` with `claimantUid: "victim_uid"`.
2. **Self-Assigned Admin/Staff Privilege Escalation**: Non-admin user tries to create `/admins/{myUid}` or `/staffMembers/{myUid}`.
3. **Shadow Field Injection (Ghost Field)**: User adds an unexpected key `isVerified: true` to `/lostItems/{id}`, `/siteSettings/public`, or `/claimRequests/{id}`.
4. **Unverified Email Spoofing**: User with `email: "ibnaljawzircy@gmail.com"` and `email_verified: false` tries to write `/lostItems/{id}` or `/siteSettings/public`.
5. **PII Blanket Read on ClaimRequests & StaffMembers**: Authenticated Parent B tries to `get` or `list` Parent A's `/claimRequests/{claimId}` or `/staffMembers/{staffId}`.
6. **Hidden Item Leak**: Unauthenticated visitor tries to `get` or `list` a `/lostItems/{itemId}` where `hidden == true`.
7. **State Shortcutting (Skip to Received)**: Parent tries to update `/lostItems/{itemId}` directly to `status: "received"` instead of `status: "claimed"`.
8. **Orphaned Claim Write (No Atomic Batch)**: Parent creates `/claimRequests/{claimId}` without atomically updating `/lostItems/{itemId}` to `status: "claimed"` and `activeClaimId: claimId`.
9. **Double-Claiming or Claiming Hidden Item**: Parent B tries to claim a `/lostItems/{itemId}` whose `status` is already `"claimed"`/`"received"` or `hidden == true`.
10. **Staff Unauthorized Delete**: Delegated staff member tries to `delete` a `/lostItems/{itemId}` or modify `/siteSettings/public`.
11. **Metric Manipulation**: Non-admin tries to inflate `visitCount` by `+100` or submit a `ratingSum` delta of `+99` or overwrite `heroImageUrl` on `/siteSettings/public`.
12. **Path Variable Poisoning & Timestamp Tampering**: Attacker tries to write `/lostItems/bad..id$space` or forge `createdAt` to a past timestamp or mutate `createdBy` / `createdAt` during an update.
