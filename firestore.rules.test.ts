/**
 * Phase 0 Security TDD Suite — منصة موجو (Mojo School Lost & Found)
 * Verifies all 12 "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 *
 * Run against the Firebase Emulator Suite with @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: {
    uid: string | null;
    email?: string;
    email_verified?: boolean;
  };
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedByPillar: string;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on Claim Create',
    actor: { uid: 'parent_attacker', email: 'attacker@example.com', email_verified: true },
    operation: 'create',
    path: '/claimRequests/claim_spoof_1',
    payload: {
      itemId: 'item_101',
      itemTitle: 'جاكيت مدرسي كحلي',
      itemReferenceCode: 'MJ-101',
      claimantUid: 'parent_victim',
      parentName: 'أحمد العتيبي',
      parentPhone: '0551234567',
      studentName: 'خالد',
      studentClass: 'الصف الرابع',
      verificationNote: 'علامة على الكم',
      status: 'pending',
      adminNote: '',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2: Identity Integrity (incoming().claimantUid == request.auth.uid)',
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Escalation',
    actor: { uid: 'parent_attacker', email: 'attacker@example.com', email_verified: true },
    operation: 'create',
    path: '/admins/parent_attacker',
    payload: {
      email: 'attacker@example.com',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 3/4: Admin RBAC isolation (isAdmin() required to write /admins)',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on UserProfile',
    actor: { uid: 'parent_a', email: 'parenta@example.com', email_verified: true },
    operation: 'create',
    path: '/users/parent_a',
    payload: {
      fullName: 'سارة محمد',
      phone: '0559876543',
      studentName: 'نورة',
      studentClass: 'الصف الثالث',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2: Strict Keys hasOnly() validation blueprint',
  },
  {
    id: 4,
    name: 'Unverified Email Admin Spoofing',
    actor: { uid: 'spoof_uid', email: 'ibnaljawzircy@gmail.com', email_verified: false },
    operation: 'create',
    path: '/lostItems/item_fake',
    payload: {
      title: 'قلم حبر',
      category: 'stationery',
      description: 'وصف',
      foundLocation: 'الفصل',
      foundDate: '2026-12-02',
      referenceCode: 'MJ-999',
      imageUrl: '',
      status: 'available',
      activeClaimId: '',
      claimedByUid: '',
      handedOverTo: '',
      createdBy: 'spoof_uid',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Verified Email Mandate (request.auth.token.email_verified == true)',
  },
  {
    id: 5,
    name: 'PII Blanket Read on ClaimRequests',
    actor: { uid: 'parent_b', email: 'parentb@example.com', email_verified: true },
    operation: 'get',
    path: '/claimRequests/claim_of_parent_a',
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 6: PII Isolation (claimantUid == request.auth.uid || isAdmin())',
  },
  {
    id: 6,
    name: 'PII Blanket Read on Users',
    actor: { uid: 'parent_b', email: 'parentb@example.com', email_verified: true },
    operation: 'get',
    path: '/users/parent_a',
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 6: PII Isolation (userId == request.auth.uid || isAdmin())',
  },
  {
    id: 7,
    name: 'State Shortcutting to Received',
    actor: { uid: 'parent_a', email: 'parenta@example.com', email_verified: true },
    operation: 'update',
    path: '/lostItems/item_101',
    payload: {
      status: 'received',
      handedOverTo: 'parent_a',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 4: Tiered Identity & Action-Based Update (only Admin can mark received)',
  },
  {
    id: 8,
    name: 'Orphaned Claim Write Without Atomic Item Transition',
    actor: { uid: 'parent_a', email: 'parenta@example.com', email_verified: true },
    operation: 'create',
    path: '/claimRequests/claim_orphan',
    payload: {
      itemId: 'item_101',
      itemTitle: 'جاكيت مدرسي كحلي',
      itemReferenceCode: 'MJ-101',
      claimantUid: 'parent_a',
      parentName: 'أحمد العتيبي',
      parentPhone: '0551234567',
      studentName: 'خالد',
      studentClass: 'الصف الرابع',
      verificationNote: '',
      status: 'pending',
      adminNote: '',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 7: Atomicity Guarantee (getAfter on lostItems status == claimed)',
  },
  {
    id: 9,
    name: 'Double-Claiming Already Received Item',
    actor: { uid: 'parent_b', email: 'parentb@example.com', email_verified: true },
    operation: 'update',
    path: '/lostItems/item_already_received',
    payload: {
      status: 'claimed',
      activeClaimId: 'claim_hijack',
      claimedByUid: 'parent_b',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Terminal State Locking (existing().status == available required)',
  },
  {
    id: 10,
    name: 'Path Variable Poisoning',
    actor: { uid: 'parent_a', email: 'parenta@example.com', email_verified: true },
    operation: 'create',
    path: '/users/' + 'a'.repeat(150),
    payload: {
      fullName: 'Test User',
      phone: '0551234567',
      studentName: 'Student',
      studentClass: 'Grade 5',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 3: Path Variable Hardening (isValidId <= 128 chars regex)',
  },
  {
    id: 11,
    name: 'Value Poisoning with Invalid Phone & Oversized String',
    actor: { uid: 'parent_a', email: 'parenta@example.com', email_verified: true },
    operation: 'create',
    path: '/users/parent_a',
    payload: {
      fullName: 'X'.repeat(500),
      phone: 'INVALID_PHONE_TEXT',
      studentName: 'Student',
      studentClass: 'Grade 5',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Pillar 2: Boundary Limits & Phone Regex Guard',
  },
  {
    id: 12,
    name: 'Timestamp Tampering on Create',
    actor: { uid: 'parent_a', email: 'parenta@example.com', email_verified: true },
    operation: 'create',
    path: '/users/parent_a',
    payload: {
      fullName: 'سارة محمد',
      phone: '0559876543',
      studentName: 'نورة',
      studentClass: 'الصف الثالث',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    enforcedByPillar: 'Temporal Integrity (createdAt == request.time && updatedAt == request.time)',
  },
];
