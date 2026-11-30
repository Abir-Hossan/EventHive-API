import { z } from 'zod';

export const positiveInteger = z.number().int().min(1).max(2147483647);
export const roleSchema = z.enum(['attendee', 'organizer']);
export const tokenClaimsSchema = z.object({
  id: positiveInteger,
  role: roleSchema,
  exp: z.number(),
});

export type Principal = Pick<z.infer<typeof tokenClaimsSchema>, 'id' | 'role'>;
