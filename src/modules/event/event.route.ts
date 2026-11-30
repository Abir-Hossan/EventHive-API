import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { validate } from '../../middleware/validate.middleware';
import * as controller from './event.controller';
import { createEventRequest, eventIdRequest, listEventsRequest, updateEventRequest } from './event.validation';

const organizer = requireRole('organizer');
export const eventRouter = Router();
eventRouter.post('/', authenticate, organizer, validate(createEventRequest, controller.create));
eventRouter.get('/', validate(listEventsRequest, controller.list));
eventRouter.get('/:id', validate(eventIdRequest, controller.get));
eventRouter.patch('/:id', authenticate, validate(updateEventRequest, controller.update));
eventRouter.delete('/:id', authenticate, validate(eventIdRequest, controller.remove));
