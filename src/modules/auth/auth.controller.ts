import type { Request, Response } from 'express';
import { respond } from '../../utils/response';
import { login, signup } from './auth.service';
import type { Login, Signup } from './auth.validation';

export async function register({ body }: { body: Signup }, _req: Request, res: Response) {
  respond(res, 201, 'User registered successfully', await signup(body));
}

export async function signIn({ body }: { body: Login }, _req: Request, res: Response) {
  respond(res, 200, 'Login successful', await login(body));
}
