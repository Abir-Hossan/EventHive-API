import { transaction } from '../../config/db';
import { AppError } from '../../utils/AppError';
import { changeInventory, lockEvent } from '../event/event.repository';
import * as bookings from './booking.repository';
import type { BookTickets } from './booking.validation';

export function bookTickets(input: BookTickets, attendeeId: number) {
  return transaction(async client => {
    const event = await lockEvent(client, input.event_id);
    if (!event) throw new AppError(404, 'Event not found');
    if (event.organizer_id === attendeeId) throw new AppError(403, 'You cannot book your own event');
    if (event.date.getTime() <= Date.now()) throw new AppError(400, 'Event date has passed');
    if (input.tickets_booked > event.available_seats) throw new AppError(400, 'Insufficient available seats');

    await changeInventory(client, event.id, -input.tickets_booked);
    return bookings.insertBooking(client, input, attendeeId, event.price);
  });
}

export function listBookings(attendeeId: number) {
  return bookings.listBookings(attendeeId);
}

function assertCancellable(booking: bookings.Booking | undefined, attendeeId: number): asserts booking is bookings.Booking {
  if (!booking) throw new AppError(404, 'Booking not found');
  if (booking.attendee_id !== attendeeId) throw new AppError(403, 'You do not own this booking');
  if (booking.status === 'cancelled') throw new AppError(409, 'Booking is already cancelled');
}

export function cancelBooking(id: number, attendeeId: number) {
  return transaction(async client => {
    const initial = await bookings.findBooking(client, id);
    assertCancellable(initial, attendeeId);

    // Take the event lock first, matching deletion and its cascade lock order.
    const event = await lockEvent(client, initial.event_id);
    const booking = await bookings.findBooking(client, id, true);
    assertCancellable(booking, attendeeId);
    if (!event) throw new AppError(404, 'Event not found');
    if (event.date.getTime() <= Date.now()) throw new AppError(400, 'Event date has passed');

    const cancelled = await bookings.cancelBooking(client, id);
    await changeInventory(client, event.id, booking.tickets_booked);
    return cancelled;
  });
}
