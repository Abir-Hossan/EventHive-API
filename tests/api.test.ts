import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import type { Express } from 'express';
import type { Pool } from 'pg';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let app: Express;
let pool: Pool;
let schemaCreated = false;
const schema = 'eventhive_test_' + randomBytes(8).toString('hex');
const secret = randomBytes(32).toString('hex');
const password = 'securePassword123';
const base = '/api/v1';
const eventInput = {
  title: 'TypeScript Masterclass',
  description: 'A deep dive into PostgreSQL concurrency.',
  category: 'tech',
  date: new Date(Date.now() + 86400000).toISOString(),
  location: 'Dhaka Tech Hub',
  total_seats: 5,
  price: 0.29,
};

type Role = 'attendee' | 'organizer';

function sign(id: number, role: Role, expiresIn = 3600) {
  return jwt.sign({ id, role }, secret, { algorithm: 'HS256', expiresIn });
}

async function actor(email: string, role: Role) {
  const signup = await request(app).post(base + '/auth/signup')
    .send({ name: email.split('@')[0], email, password, role }).expect(201);
  const id: number = signup.body.data.id;
  return { id, token: sign(id, role) };
}

async function event(token: string, overrides: Partial<typeof eventInput> = {}) {
  const response = await request(app).post(base + '/events').set('Authorization', token)
    .send({ ...eventInput, ...overrides }).expect(201);
  return response.body.data;
}

const bookings = () => request(app).post(base + '/bookings');
const book = (token: string, id: number, count: number) => bookings().set('Authorization', token)
  .send({ event_id: id, tickets_booked: count });
const readEvent = (id: number) => request(app).get(base + '/events/' + id);
const patch = (token: string, id: number) => request(app).patch(base + '/events/' + id).set('Authorization', token);
const remove = (token: string, id: number) => request(app).delete(base + '/events/' + id).set('Authorization', token);
const cancel = (token: string, id: number) => request(app).patch(base + '/bookings/' + id + '/cancel')
  .set('Authorization', token);
const history = (token: string) => request(app).get(base + '/bookings').set('Authorization', token);

async function raceWhileEventLocked<T>(id: number, start: () => Promise<T>): Promise<T> {
  const client = await pool.connect();
  // Use allSettled so a rejected HTTP request cannot go unhandled during lock polling.
  let settled: Promise<PromiseSettledResult<T>[]> | undefined;
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [id]);
    settled = Promise.allSettled([start()]);
    const deadline = Date.now() + 3000;
    while (true) {
      const { rows } = await pool.query<{ waiting: number }>(
        'SELECT COUNT(*)::integer AS waiting FROM pg_stat_activity WHERE application_name = $1 AND wait_event_type = $2',
        [schema, 'Lock'],
      );
      if (rows[0].waiting === 2) break;
      if (Date.now() >= deadline) throw new Error('Both API requests did not reach the held event lock.');
      await delay(25);
    }
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
      await settled;
    }
  }
  const [result] = await settled;
  if (result.status === 'rejected') throw result.reason;
  return result.value;
}

beforeAll(async () => {
  try {
    loadEnvFile();
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.');
  const url = new URL(process.env.TEST_DATABASE_URL);
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  if (!/^[a-z0-9_]+[_-]test$/i.test(databaseName)) {
    throw new Error('The dedicated database name must end in _test or -test.');
  }
  url.searchParams.set('options', '-c search_path=' + schema);
  url.searchParams.set('application_name', schema);
  process.env.DATABASE_URL = url.toString();
  process.env.JWT_SECRET = secret;
  process.env.JWT_EXPIRES_IN = '7d';
  ({ pool } = await import('../src/config/db.js'));
  ({ app } = await import('../src/app.js'));
  const { rows } = await pool.query<{ database_name: string; search_path: string }>(
    "SELECT current_database() AS database_name, current_setting('search_path') AS search_path",
  );
  if (rows[0].database_name !== databaseName || rows[0].search_path !== schema) {
    throw new Error('PostgreSQL did not select the dedicated test database and isolated schema.');
  }
  await pool.query('CREATE SCHEMA ' + schema);
  schemaCreated = true;
  await pool.query(readFileSync('database/schema.sql', 'utf8'));
}, 15000);

beforeEach(async () => {
  await pool.query(`TRUNCATE ${schema}.bookings, ${schema}.events, ${schema}.users RESTART IDENTITY`);
});

afterAll(async () => {
  if (!pool) return;
  try {
    if (schemaCreated) await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
  } finally {
    await pool.end();
  }
});

describe('authentication and authorization', () => {
  it('registers default and explicit roles, hashes passwords, and handles conflicts and invalid roles', async () => {
    const input = { name: 'Sarah Connor', email: 'Sarah@eventhive.com', password };
    const result = await request(app).post(base + '/auth/signup').send(input).expect(201);
    expect(result.body).toEqual({
      success: true, message: 'User registered successfully',
      data: { id: expect.any(Number), name: input.name, email: 'sarah@eventhive.com', role: 'attendee',
        created_at: expect.any(String), updated_at: expect.any(String) },
    });
    const saved = await pool.query<{ password: string }>('SELECT password FROM users WHERE id = $1', [result.body.data.id]);
    expect(saved.rows[0].password).not.toBe(password);
    expect(await bcrypt.compare(password, saved.rows[0].password)).toBe(true);
    await request(app).post(base + '/auth/signup').send(input).expect(409);
    await request(app).post(base + '/auth/signup').send({ ...input, role: 'admin' }).expect(400);
    await actor('attendee@example.com', 'attendee');
    await actor('organizer@example.com', 'organizer');
  });

  it('issues signed expiring tokens and returns the same response for unknown email and wrong password', async () => {
    const email = 'organizer@example.com';
    const { id } = await actor(email, 'organizer');
    const login = (credentials: { email: string; password: string }) =>
      request(app).post(base + '/auth/login').send(credentials);
    const result = await login({ email, password }).expect(200);
    expect(result.body).toEqual({
      success: true, message: 'Login successful',
      data: { token: expect.any(String), user: { id, name: 'organizer', email, role: 'organizer' } },
    });
    expect(jwt.verify(result.body.data.token, secret)).toMatchObject({
      id, role: 'organizer', exp: expect.any(Number),
    });
    await history('Bearer ' + result.body.data.token).expect(200);
    const wrong = await login({ email, password: 'wrong' }).expect(401);
    const unknown = await login({ email: 'unknown@example.com', password }).expect(401);
    expect(unknown.body).toEqual(wrong.body);
    await login({ email: 'invalid', password }).expect(400);
  });

  it('accepts raw and Bearer tokens, rejects invalid credentials, and enforces roles', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const attendee = await actor('attendee@example.com', 'attendee');
    await request(app).get(base + '/bookings').expect(401);
    await history('Bearer x.y.z').expect(401);
    await history(sign(owner.id, 'organizer', -1)).expect(401);
    await history(jwt.sign({ id: owner.id, role: 'organizer' }, secret)).expect(401);
    await history(owner.token).expect(200);
    await history('Bearer ' + owner.token).expect(200);
    await request(app).post(base + '/events').set('Authorization', attendee.token).send(eventInput).expect(403);
    const created = await event('Bearer ' + owner.token);
    expect(created).toMatchObject({ organizer_id: owner.id, available_seats: eventInput.total_seats });
    await patch(attendee.token, created.id).send({ title: 'New title' }).expect(403);
    await patch(attendee.token, 999999).send({ title: 'New title' }).expect(404);
    await remove(attendee.token, created.id).expect(403);
    await remove(attendee.token, 999999).expect(404);
    await request(app).post(base + '/events').set('Authorization', owner.token)
      .send({ ...eventInput, organizer_id: attendee.id }).expect(400);
  });
});

describe('events', () => {
  it('lists newest first, searches both fields case-insensitively, and exposes the selected organizer fields', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const list = () => request(app).get(base + '/events');
    const empty = await list().expect(200);
    expect(empty.body).toEqual({ success: true, message: 'Events retrieved successfully', data: [] });
    const first = await event(owner.token);
    const second = await event(owner.token, { title: 'Music 100%', description: 'Concert' });
    const all = await list().expect(200);
    expect(all.body.data.map((entry: { id: number }) => entry.id)).toEqual([second.id, first.id]);
    for (const search of ['tYpEsCrIpT', 'poSTGResql']) {
      const filtered = await list().query({ search }).expect(200);
      expect(filtered.body.data.map((entry: { id: number }) => entry.id)).toEqual([first.id]);
    }
    const literal = await list().query({ search: '%' }).expect(200);
    expect(literal.body.data.map((entry: { id: number }) => entry.id)).toEqual([second.id]);
    const single = await readEvent(first.id).expect(200);
    expect(single.body.data.organizer).toEqual({ id: owner.id, name: 'owner', email: 'owner@example.com' });
    await request(app).get(base + '/events/1.5').expect(400);
    await readEvent(999999).expect(404);
  });

  it('checks existence and ownership, updates partial fields, and recalculates capacity and future prices', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const other = await actor('other@example.com', 'organizer');
    const { id, created_at } = await event(owner.token);
    const original = await book(other.token, id, 3).expect(201);
    expect(original.body.data.total_price).toBe('0.87');
    await patch(other.token, 999999).send({ title: 'New title' }).expect(404);
    await patch(other.token, id).send({ title: 'New title' }).expect(403);
    await patch(owner.token, id).send({}).expect(400);
    await patch(owner.token, id).send({ organizer_id: other.id }).expect(400);
    const renamed = await patch(owner.token, id).send({ title: 'New title' }).expect(200);
    expect(renamed.body.data).toMatchObject({ title: 'New title', available_seats: 2, created_at });
    const increased = await patch(owner.token, id).send({ total_seats: 8 }).expect(200);
    expect(increased.body.data.available_seats).toBe(5);
    const decreased = await patch(owner.token, id).send({ total_seats: 4, price: 1.25 }).expect(200);
    expect(decreased.body.data.available_seats).toBe(1);
    await patch(owner.token, id).send({ total_seats: 2 }).expect(400);
    const next = await book(other.token, id, 1).expect(201);
    expect(next.body.data.total_price).toBe('1.25');
    const listed = await history(other.token).expect(200);
    expect(listed.body.data.map((item: { total_price: string }) => item.total_price)).toEqual(['1.25', '0.87']);
  });

  it('blocks deletion with confirmed bookings and cascades cancelled bookings', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const other = await actor('other@example.com', 'organizer');
    const empty = await event(owner.token);
    const response = await remove(owner.token, empty.id).expect(200);
    expect(response.body).toEqual({ success: true, message: 'Event deleted successfully', data: null });
    const { id } = await event(owner.token);
    const booking = await book(other.token, id, 2).expect(201);
    await remove(other.token, 999999).expect(404);
    await remove(other.token, id).expect(403);
    await remove(owner.token, id).expect(400);
    await expect(pool.query('DELETE FROM events WHERE id = $1', [id])).rejects.toMatchObject({
      code: '23514',
      constraint: 'events_no_confirmed_bookings_on_delete',
    });
    await cancel(other.token, booking.body.data.id).expect(200);
    await remove(owner.token, id).expect(200);
    await readEvent(id).expect(404);
    const listed = await history(other.token).expect(200);
    expect(listed.body.data).toEqual([]);
  });
});

describe('bookings', () => {
  it('validates quantity, inventory, event eligibility, price and account isolation', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const attendee = await actor('attendee@example.com', 'attendee');
    const other = await actor('other@example.com', 'attendee');
    const { id } = await event(owner.token);
    const past = await event(owner.token, { date: '2020-01-01T00:00:00.000Z' });
    await book(attendee.token, 999999, 1).expect(404);
    await book(owner.token, id, 1).expect(403);
    await book(attendee.token, past.id, 1).expect(400);
    await book(attendee.token, id, 0).expect(400);
    await book(attendee.token, id, 1.5).expect(400);
    await book(attendee.token, id, 6).expect(400);
    await bookings().set('Authorization', attendee.token)
      .send({ event_id: id, tickets_booked: 1, total_price: 0, attendee_id: other.id }).expect(400);
    const booking = await book(attendee.token, id, 2).expect(201);
    expect(booking.body).toEqual({
      success: true,
      message: 'Tickets booked successfully',
      data: {
        id: expect.any(Number),
        event_id: id,
        attendee_id: attendee.id,
        tickets_booked: 2,
        total_price: '0.58',
        status: 'confirmed',
        created_at: expect.any(String),
        updated_at: expect.any(String),
      },
    });
    expect((await readEvent(id).expect(200)).body.data.available_seats).toBe(3);
    expect((await history(other.token).expect(200)).body.data).toEqual([]);
    const listed = await history(attendee.token).expect(200);
    expect(listed.body.data).toEqual([{
      id: booking.body.data.id, tickets_booked: 2, total_price: '0.58', status: 'confirmed',
      created_at: expect.any(String), event: { id, title: eventInput.title, date: eventInput.date, location: eventInput.location },
    }]);
  });

  it('checks ownership and dates, updates timestamps, and restores inventory exactly once', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const attendee = await actor('attendee@example.com', 'attendee');
    const { id } = await event(owner.token);
    const reservation = await book(attendee.token, id, 2).expect(201);
    const booking = reservation.body.data;
    const beforeCancellation = await readEvent(id).expect(200);
    await cancel(owner.token, 999999).expect(404);
    await cancel(owner.token, booking.id).expect(403);
    await patch(owner.token, id).send({ date: '2020-01-01T00:00:00.000Z' }).expect(200);
    await cancel(attendee.token, booking.id).expect(400);
    await patch(owner.token, id).send({ date: eventInput.date }).expect(200);
    const cancelled = await cancel(attendee.token, booking.id).expect(200);
    expect(cancelled.body.data).toMatchObject({ status: 'cancelled', created_at: booking.created_at });
    expect(Date.parse(cancelled.body.data.updated_at)).toBeGreaterThan(Date.parse(booking.updated_at));
    await cancel(attendee.token, booking.id).expect(409);
    const after = await readEvent(id).expect(200);
    expect(after.body.data.available_seats).toBe(5);
    expect(Date.parse(after.body.data.updated_at)).toBeGreaterThan(Date.parse(beforeCancellation.body.data.updated_at));
  });
});

describe('concurrent inventory operations', () => {
  it('prevents overselling and duplicate cancellation', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const attendee = await actor('attendee@example.com', 'attendee');
    const { id } = await event(owner.token, { total_seats: 2 });
    const reservations = await raceWhileEventLocked(id, () =>
      Promise.all([book(attendee.token, id, 2), book(attendee.token, id, 2)]),
    );
    expect(reservations.map(result => result.status).sort()).toEqual([201, 400]);
    expect((await readEvent(id).expect(200)).body.data.available_seats).toBe(0);
    const winner = reservations.find(result => result.status === 201);
    const cancellations = await raceWhileEventLocked(id, () =>
      Promise.all([cancel(attendee.token, winner?.body.data.id), cancel(attendee.token, winner?.body.data.id)]),
    );
    expect(cancellations.map(result => result.status).sort()).toEqual([200, 409]);
    expect((await readEvent(id).expect(200)).body.data.available_seats).toBe(2);
  });

  it('rolls back seat changes if PostgreSQL rejects the booking insert', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const { id, updated_at } = await event(owner.token);
    await book(sign(999999, 'attendee'), id, 2).expect(400);
    expect((await readEvent(id).expect(200)).body.data).toMatchObject({ available_seats: 5, updated_at });
    const remaining = await pool.query('SELECT id FROM bookings WHERE event_id = $1', [id]);
    expect(remaining.rows).toEqual([]);
  });

  it('keeps capacity and bookings consistent when they change simultaneously', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const attendee = await actor('attendee@example.com', 'attendee');
    const { id } = await event(owner.token);
    const [updated, booked] = await raceWhileEventLocked(id, () => Promise.all([
      patch(owner.token, id).send({ total_seats: 2 }), book(attendee.token, id, 4),
    ]));
    expect([[200, 400], [400, 201]]).toContainEqual([updated.status, booked.status]);
    const current = await readEvent(id).expect(200);
    expect(current.body.data.available_seats).toBe(current.body.data.total_seats - (booked.status === 201 ? 4 : 0));
  });

  it('serializes event deletion against a competing booking', async () => {
    const owner = await actor('owner@example.com', 'organizer');
    const attendee = await actor('attendee@example.com', 'attendee');
    const { id } = await event(owner.token);
    const [deleted, booked] = await raceWhileEventLocked(id, () =>
      Promise.all([remove(owner.token, id), book(attendee.token, id, 1)]),
    );
    expect([[200, 404], [400, 201]]).toContainEqual([deleted.status, booked.status]);
    await readEvent(id).expect(deleted.status === 200 ? 404 : 200);
  });
});
