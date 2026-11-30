import { transaction } from '../../config/db';
import type { Principal } from '../../types/principal';
import { AppError } from '../../utils/AppError';
import * as events from './event.repository';
import type { CreateEvent, UpdateEvent } from './event.validation';

export function createEvent(input: CreateEvent, organizerId: number) {
  return events.insertEvent(input, organizerId);
}

export function listEvents(search?: string) {
  return events.listEvents(search);
}

export async function getEvent(id: number) {
  const event = await events.findEvent(id);
  if (!event) throw new AppError(404, 'Event not found');
  return event;
}

function assertOwned(event: events.Event | undefined, user: Principal): asserts event is events.Event {
  if (!event) throw new AppError(404, 'Event not found');
  if (user.role !== 'organizer') throw new AppError(403, 'Insufficient permissions');
  if (event.organizer_id !== user.id) throw new AppError(403, 'You do not own this event');
}

export function updateEvent(id: number, user: Principal, changes: UpdateEvent) {
  return transaction(async client => {
    const event = await events.lockEvent(client, id);
    assertOwned(event, user);

    if (changes.total_seats === undefined) return events.updateEvent(client, id, changes);
    const sold = await events.countConfirmedTickets(client, id);
    const available_seats = changes.total_seats - sold;
    if (available_seats < 0) throw new AppError(400, 'Total seats cannot be lower than confirmed tickets');
    return events.updateEvent(client, id, { ...changes, available_seats });
  });
}

export function deleteEvent(id: number, user: Principal) {
  return transaction(async client => {
    const event = await events.lockEvent(client, id);
    assertOwned(event, user);
    if (await events.countConfirmedTickets(client, id) > 0) {
      throw new AppError(400, 'Cannot delete an event with confirmed bookings');
    }
    await events.deleteEvent(client, id);
  });
}
