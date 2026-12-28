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

export function destroySessionAndClearCookie(req, res) {
  return new Promise((resolve) => {
    const finish = () => {
      res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions());
      resolve();
    };

    if (!req.session) {
      finish();
      return;
    }

    req.session.destroy((err) => {
      if (err) {
        console.error('Failed to destroy session:', err.message);
      }
      finish();
    });
  });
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
