import { pool } from '../../config/db';
import type { Principal } from '../../types/principal';

type User = Principal & { name: string; email: string };
type Profile = User & { created_at: Date; updated_at: Date };
type Credentials = User & { password: string };

export async function insertUser(user: Omit<Credentials, 'id'>): Promise<Profile> {
  const result = await pool.query<Profile>(
    `INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, role, created_at, updated_at`,
    [user.name, user.email, user.password, user.role],
  );
  return result.rows[0];
}

export async function findCredentials(email: string): Promise<Credentials | undefined> {
  const result = await pool.query<Credentials>(
    'SELECT id, name, email, role, password FROM users WHERE email = $1',
    [email],
  );
  return result.rows[0];
}
