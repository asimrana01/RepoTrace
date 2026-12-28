import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { env } from './env.js';

export const SESSION_COOKIE_NAME = 'reprotrace.sid';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const SESSION_MAX_AGE_MS = SESSION_TTL_SECONDS * 1000;

export function getCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/',
  };
}

export function createSessionMiddleware() {
  return session({
    name: SESSION_COOKIE_NAME,
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      client: mongoose.connection.getClient(),
      collectionName: 'sessions',
      ttl: SESSION_TTL_SECONDS,
      autoRemove: 'native',
    }),
    cookie: {
      ...getCookieOptions(),
      maxAge: SESSION_MAX_AGE_MS,
    },
  });
}
