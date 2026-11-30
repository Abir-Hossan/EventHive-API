import type { Request, RequestHandler } from 'express';
import type { Principal } from '../types/principal';
import { AppError } from '../utils/AppError';

export function currentUser(req: Request): Principal {
  if (!req.user) throw new AppError(401, 'Authorization token is required');
  return req.user;
}

export function requireRole(role: Principal['role']): RequestHandler {
  return (req, _res, next) => {
    if (currentUser(req).role !== role) throw new AppError(403, 'Insufficient permissions');
    next();
  };
}
