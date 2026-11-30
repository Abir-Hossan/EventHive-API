import express from 'express';
import { handleError } from './middleware/error.middleware';
import { authRouter } from './modules/auth/auth.route';
import { bookingRouter } from './modules/booking/booking.route';
import { eventRouter } from './modules/event/event.route';
import { AppError } from './utils/AppError';

export const app = express();
app.disable('x-powered-by');
app.use(express.json());
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/events', eventRouter);
app.use('/api/v1/bookings', bookingRouter);
app.use(() => { throw new AppError(404, 'Route not found'); });
app.use(handleError);
