import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validate.middleware';
import * as controller from './booking.controller';
import { bookRequest, cancelRequest } from './booking.validation';

export const bookingRouter = Router();
bookingRouter.use(authenticate);
bookingRouter.post('/', validate(bookRequest, controller.create));
bookingRouter.get('/', controller.list);
bookingRouter.patch('/:id/cancel', validate(cancelRequest, controller.cancel));
