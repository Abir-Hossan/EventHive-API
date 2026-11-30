import type { RequestHandler, Response } from 'express';
import { z } from 'zod';
import { positiveInteger } from '../types/principal';
import { AppError } from '../utils/AppError';

type RequestInput = { body: unknown; params: unknown; query: unknown };

export const idParams = z.object({
  id: z.string().regex(/^\d+$/).transform(Number).pipe(positiveInteger),
});

// Pass parsed values straight to the controller without mutating Express's request getters.
export function validate<T>(
  schema: z.ZodType<T>,
  controller: (input: T, req: Parameters<RequestHandler>[0], res: Response) => Promise<void>,
): RequestHandler {
  return async (req, res) => {
    const input: RequestInput = { body: req.body, params: req.params, query: req.query };
    const { data, error } = schema.safeParse(input);
    if (error) {
      const details = error.issues.map(issue => ({
        field: issue.path.slice(1).join('.') || String(issue.path[0] ?? 'request'),
        message: issue.message,
      }));
      throw new AppError(400, 'Validation Error', details);
    }
    await controller(data, req, res);
  };
}
