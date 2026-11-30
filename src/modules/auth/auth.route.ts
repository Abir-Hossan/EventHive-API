import { Router } from 'express';
import { validate } from '../../middleware/validate.middleware';
import { register, signIn } from './auth.controller';
import { loginRequest, signupRequest } from './auth.validation';

export const authRouter = Router();
authRouter.post('/signup', validate(signupRequest, register));
authRouter.post('/login', validate(loginRequest, signIn));
