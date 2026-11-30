import { loadEnvFile } from 'node:process';
import { z } from 'zod';

try {
  loadEnvFile();
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
}

const config = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  JWT_SECRET: z.string().refine(value => value.trim().length > 0, 'JWT_SECRET must not be blank'),
  JWT_EXPIRES_IN: z.string().trim().default('7d').transform((value, ctx) => {
    const match = /^([1-9]\d*)\s*(s|m|h|d|w)?$/i.exec(value);
    const factors: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
    const seconds = match ? Number(match[1]) * factors[(match[2] ?? 's').toLowerCase()] : 0;
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 2147483647) {
      ctx.addIssue({ code: 'custom', message: 'Use a positive number of seconds or a duration such as 7d' });
      return z.NEVER;
    }
    return seconds;
  }),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
}).safeParse(process.env);

if (!config.success) {
  const invalidKeys = config.error.issues.map(issue => issue.path.join('.')).join(', ');
  throw new Error(`Invalid or missing environment variables: ${invalidKeys}`);
}

export const env = config.data;
