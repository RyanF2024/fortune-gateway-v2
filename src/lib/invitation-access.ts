import { z } from 'zod';

export const invitationIdSchema = z.string().uuid();
export function invitationDestination(id: string): string {
  return `/invite?id=${invitationIdSchema.parse(id)}`;
}