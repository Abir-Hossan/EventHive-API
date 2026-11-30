import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';
import { findCredentials, insertUser } from './auth.repository';
import type { Login, Signup } from './auth.validation';

const saltRounds = 10;
// Perform a bcrypt comparison for unknown emails as well.
const dummyHash = '$2b$10$wXd12OmtpS44RqOs1KIxOe5po8E1J0J0ZYByG1bR4PBAOJa5HHuUm';

export async function signup(input: Signup) {
  const password = await bcrypt.hash(input.password, saltRounds);
  return insertUser({ ...input, password });
}

export async function login(input: Login) {
  const credentials = await findCredentials(input.email);
  const matches = await bcrypt.compare(input.password, credentials?.password ?? dummyHash);
  if (!credentials || !matches) throw new AppError(401, 'Invalid email or password');

  const { id, role, name, email } = credentials;
  const token = jwt.sign({ id, role }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
  });
  return { token, user: { id, name, email, role } };
}
