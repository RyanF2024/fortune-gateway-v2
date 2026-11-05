import { z } from 'zod';

export const invitationRoles = ['ORG_OWNER', 'ADMIN', 'DEVELOPER', 'OPERATOR', 'VIEWER'] as const;
export const partnerInvitationSchema = z.object({
  email: z.string().trim().email().max(255),
  workspace: z.string().trim().max(80).optional(),
  organizationId: z.string().uuid().optional(),
  role: z.enum(invitationRoles).default('ORG_OWNER'),
}).superRefine((input, ctx) => {
  if (!input.organizationId && (!input.workspace || input.workspace.length < 2)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['workspace'], message: 'Name a new workspace or choose an existing one.' });
  }
});

export function invitationState(status: string, expiresAt: string, now = Date.now()) {
  return status === 'PENDING' && Date.parse(expiresAt) <= now ? 'EXPIRED' : status;
}