import type { Response } from 'express';

export function respond(res: Response, status: number, message: string, data: unknown): void {
  res.status(status).json({ success: true, message, data });
}
