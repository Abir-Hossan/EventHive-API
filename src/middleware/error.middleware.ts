import type { ErrorRequestHandler } from 'express';
import { DatabaseError } from 'pg';
import jwt from 'jsonwebtoken';
import { AppError } from '../utils/AppError';

function normalize(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof jwt.JsonWebTokenError) return new AppError(401, 'Invalid or expired token');
  if (error instanceof DatabaseError) {
    if (error.code === '23514' && error.constraint === 'events_no_confirmed_bookings_on_delete') {
      return new AppError(400, 'Cannot delete an event with confirmed bookings');
    }
    if (error.code === '23505' && error.constraint === 'users_email_key') {
      return new AppError(409, 'Email already registered');
    }
    if (error.code === '23505') return new AppError(409, 'Resource already exists');
    if (error.code === '23503') return new AppError(400, 'Invalid resource reference');
  }
  if (error instanceof Error && 'type' in error) {
    if (error.type === 'entity.parse.failed') return new AppError(400, 'Invalid JSON body');
    if (error.type === 'entity.too.large') return new AppError(400, 'Request body is too large');
    if (error.type === 'encoding.unsupported' || error.type === 'charset.unsupported') {
      return new AppError(400, 'Unsupported request encoding');
    }
  }
  if (error instanceof URIError) return new AppError(400, 'Invalid URL encoding');
  return new AppError(500, 'Internal server error');
}

export const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, message, errors } = normalize(error);
  if (status === 500) {
    console.error('Unexpected API error', error instanceof DatabaseError ? error.code : undefined);
  }
  res.status(status).json({ success: false, message, ...(errors && { errors }) });
};
