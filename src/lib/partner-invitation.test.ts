import { describe, expect, it } from 'vitest';
import { invitationState, partnerInvitationSchema } from './partner-invitation';

describe('workspace invitation contract', () => {
  it('requires a workspace destination', () => {
    expect(partnerInvitationSchema.safeParse({ email: 'partner@example.com' }).success).toBe(false);
    expect(partnerInvitationSchema.parse({ email: 'partner@example.com', workspace: 'Design partner' }).role).toBe('ORG_OWNER');
  });
  it('accepts an existing workspace with an explicit member role', () => {
    const result = partnerInvitationSchema.parse({ email: 'partner@example.com', organizationId: '00000000-0000-4000-8000-000000000001', role: 'VIEWER' });
    expect(result.role).toBe('VIEWER');
    expect(result.organizationId).toBe('00000000-0000-4000-8000-000000000001');
  });
  it('never offers platform owner through invitations', () => {
    expect(partnerInvitationSchema.safeParse({ email: 'partner@example.com', workspace: 'Partner', role: 'PLATFORM_OWNER' }).success).toBe(false);
  });
  it('shows a pending invitation as expired at its expiry boundary', () => {
    const now = Date.parse('2026-11-05T10:30:00Z');
    expect(invitationState('PENDING', '2026-11-05T10:30:00Z', now)).toBe('EXPIRED');
    expect(invitationState('ACCEPTED', '2026-11-04T10:30:00Z', now)).toBe('ACCEPTED');
    expect(invitationState('PENDING', '2026-11-06T10:30:00Z', now)).toBe('PENDING');
  });
});