import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { tokenClaimsSchema } from '../types/principal';
import { AppError } from '../utils/AppError';

export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.get('authorization');
  if (!header) throw new AppError(401, 'Authorization token is required');

  const token = /^(?:Bearer\s+)?([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header.trim())?.[1];
  if (!token) throw new AppError(401, 'Invalid or expired token');

  try {
    const claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    const { id, role } = tokenClaimsSchema.parse(claims);
    req.user = { id, role };
  } catch {
    throw new AppError(401, 'Invalid or expired token');
  }
  next();
};
