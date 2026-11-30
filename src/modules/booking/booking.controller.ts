import type { Request, Response } from 'express';
import { currentUser } from '../../middleware/role.middleware';
import { respond } from '../../utils/response';
import * as bookings from './booking.service';
import type { BookTickets } from './booking.validation';

export async function create({ body }: { body: BookTickets }, req: Request, res: Response) {
  const booking = await bookings.bookTickets(body, currentUser(req).id);
  respond(res, 201, 'Tickets booked successfully', booking);
}

export async function list(req: Request, res: Response) {
  respond(res, 200, 'Bookings retrieved successfully', await bookings.listBookings(currentUser(req).id));
}

export async function cancel({ params }: { params: { id: number } }, req: Request, res: Response) {
  const booking = await bookings.cancelBooking(params.id, currentUser(req).id);
  respond(res, 200, 'Booking cancelled successfully', booking);
}
