import type { Request, Response } from 'express';
import { currentUser } from '../../middleware/role.middleware';
import { respond } from '../../utils/response';
import * as events from './event.service';
import type { CreateEvent, UpdateEvent } from './event.validation';

type EventId = { params: { id: number } };

export async function create({ body }: { body: CreateEvent }, req: Request, res: Response) {
  respond(res, 201, 'Event created successfully', await events.createEvent(body, currentUser(req).id));
}

export async function list({ query }: { query: { search?: string } }, _req: Request, res: Response) {
  respond(res, 200, 'Events retrieved successfully', await events.listEvents(query.search));
}

export async function get({ params }: EventId, _req: Request, res: Response) {
  respond(res, 200, 'Event retrieved successfully', await events.getEvent(params.id));
}

export async function update({ params, body }: EventId & { body: UpdateEvent }, req: Request, res: Response) {
  const event = await events.updateEvent(params.id, currentUser(req), body);
  respond(res, 200, 'Event updated successfully', event);
}

export async function remove({ params }: EventId, req: Request, res: Response) {
  await events.deleteEvent(params.id, currentUser(req));
  respond(res, 200, 'Event deleted successfully', null);
}
