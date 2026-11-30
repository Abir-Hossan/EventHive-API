import { z } from 'zod';
import { roleSchema } from '../../types/principal';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(1).refine(value => Buffer.byteLength(value, 'utf8') <= 72, {
  message: 'Password must be at most 72 UTF-8 bytes',
});

export const signupRequest = z.object({
  body: z.strictObject({
    name: z.string().trim().min(1).refine(value => !value.includes('\0')),
    email,
    password,
    role: roleSchema.default('attendee'),
  }),
});

export const loginRequest = z.object({ body: z.strictObject({ email, password }) });
export type Signup = z.infer<typeof signupRequest>['body'];
export type Login = z.infer<typeof loginRequest>['body'];
