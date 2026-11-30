import type { PoolClient } from 'pg';
import { pool } from '../../config/db';
import type { CreateEvent, UpdateEvent } from './event.validation';

export type Event = Omit<CreateEvent, 'date'> & {
  id: number;
  date: Date;
  available_seats: number;
  organizer_id: number;
  created_at: Date;
  updated_at: Date;
};

type Organizer = { id: number; name: string; email: string };

export async function insertEvent(event: CreateEvent, organizerId: number): Promise<Event> {
  const result = await pool.query<Event>(
    `INSERT INTO events (title, description, category, date, location, total_seats, available_seats, price, organizer_id)
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8) RETURNING *`,
    [event.title, event.description, event.category, event.date, event.location, event.total_seats, event.price, organizerId],
  );
  return result.rows[0];
}

export async function listEvents(search?: string): Promise<Event[]> {
  if (search === undefined) {
    const result = await pool.query<Event>('SELECT * FROM events ORDER BY created_at DESC, id DESC');
    return result.rows;
  }
  const pattern = '%' + search.replace(/[\\%_]/g, char => '\\' + char) + '%';
  const result = await pool.query<Event>(
    `SELECT * FROM events WHERE title ILIKE $1 OR description ILIKE $1
     ORDER BY created_at DESC, id DESC`,
    [pattern],
  );
  return result.rows;
}

export async function findEvent(id: number): Promise<(Event & { organizer: Organizer }) | undefined> {
  const result = await pool.query<Event & { organizer: Organizer }>(
    `SELECT e.*, json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS organizer
     FROM events e JOIN users u ON u.id = e.organizer_id WHERE e.id = $1`,
    [id],
  );
  return result.rows[0];
}

export async function lockEvent(client: PoolClient, id: number): Promise<Event | undefined> {
  const result = await client.query<Event>('SELECT * FROM events WHERE id = $1 FOR UPDATE', [id]);
  return result.rows[0];
}

export async function countConfirmedTickets(client: PoolClient, eventId: number): Promise<number> {
  const result = await client.query<{ sold: number }>(
    `SELECT COALESCE(SUM(tickets_booked), 0)::integer AS sold
     FROM bookings WHERE event_id = $1 AND status = 'confirmed'`,
    [eventId],
  );
  return result.rows[0].sold;
}

type Changes = UpdateEvent & { available_seats?: number };
const updateColumns = [
  'title', 'description', 'category', 'date', 'location', 'total_seats', 'price', 'available_seats',
] as const;

export async function updateEvent(client: PoolClient, id: number, changes: Changes): Promise<Event> {
  const values: (number | string)[] = [id];
  const assignments: string[] = [];
  for (const column of updateColumns) {
    const value = changes[column];
    if (value !== undefined) {
      values.push(value);
      assignments.push(`${column} = $${values.length}`);
    }
  }
  const result = await client.query<Event>(
    `UPDATE events SET ${assignments.join(', ')}, updated_at = clock_timestamp() WHERE id = $1 RETURNING *`,
    values,
  );
  return result.rows[0];
}

export async function deleteEvent(client: PoolClient, id: number): Promise<void> {
  await client.query('DELETE FROM events WHERE id = $1', [id]);
}

export async function changeInventory(client: PoolClient, id: number, delta: number): Promise<void> {
  await client.query(
    'UPDATE events SET available_seats = available_seats + $2, updated_at = clock_timestamp() WHERE id = $1',
    [id, delta],
  );
}
