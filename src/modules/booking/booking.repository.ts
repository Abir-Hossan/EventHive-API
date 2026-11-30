import type { PoolClient } from 'pg';
import { pool } from '../../config/db';
import type { BookTickets } from './booking.validation';

export type Booking = BookTickets & {
  id: number;
  attendee_id: number;
  total_price: string;
  status: 'confirmed' | 'cancelled';
  created_at: Date;
  updated_at: Date;
};

type BookingHistory = Pick<Booking, 'id' | 'tickets_booked' | 'total_price' | 'status' | 'created_at'> & {
  event: { id: number; title: string; date: Date; location: string };
};

export async function insertBooking(client: PoolClient, input: BookTickets, attendeeId: number, price: string) {
  const result = await client.query<Booking>(
    `INSERT INTO bookings (event_id, attendee_id, tickets_booked, total_price)
     VALUES ($1, $2, $3::integer, $4::numeric * $3::integer) RETURNING *`,
    [input.event_id, attendeeId, input.tickets_booked, price],
  );
  return result.rows[0];
}

export async function listBookings(attendeeId: number): Promise<BookingHistory[]> {
  type FlatRow = Omit<BookingHistory, 'event'> & { event_id: number; title: string; date: Date; location: string };
  const result = await pool.query<FlatRow>(
    `SELECT b.id, b.tickets_booked, b.total_price, b.status, b.created_at,
       e.id AS event_id, e.title, e.date, e.location
     FROM bookings b JOIN events e ON e.id = b.event_id
     WHERE b.attendee_id = $1 ORDER BY b.created_at DESC, b.id DESC`,
    [attendeeId],
  );
  // Build the object from a native Date so the timestamp serializes to UTC like other dates.
  return result.rows.map(({ event_id, title, date, location, ...booking }) => ({
    ...booking, event: { id: event_id, title, date, location },
  }));
}

export async function findBooking(client: PoolClient, id: number, lock = false): Promise<Booking | undefined> {
  const sql = lock ? 'SELECT * FROM bookings WHERE id = $1 FOR UPDATE' : 'SELECT * FROM bookings WHERE id = $1';
  const result = await client.query<Booking>(sql, [id]);
  return result.rows[0];
}

export async function cancelBooking(client: PoolClient, id: number): Promise<Booking> {
  const result = await client.query<Booking>(
    `UPDATE bookings SET status = 'cancelled', updated_at = clock_timestamp() WHERE id = $1 RETURNING *`,
    [id],
  );
  return result.rows[0];
}
