import express from 'express';
import { env } from './config/env.js';
import { createSessionMiddleware } from './config/session.js';
import authRoutes from './routes/authRoutes.js';
import apiRoutes from './routes/apiRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');

  // Trust the first proxy hop in production so secure cookies work behind TLS termination.
  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  app.use(express.json());
  app.use(createSessionMiddleware());

  app.use('/auth', authRoutes);
  app.use('/api', apiRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  app.use(errorHandler);

  return app;
}
