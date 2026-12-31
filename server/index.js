import { env } from './config/env.js';
import { ensureRunIndexes } from './config/runIndexes.js';
import { connectDatabase } from './config/db.js';
import { startActionsSync } from './runner/actionsSync.js';
import { createApp } from './app.js';
import { requeueIncompleteRuns } from './runner/runQueue.js';

async function startServer() {
  try {
    await connectDatabase();
    await ensureRunIndexes();
    await requeueIncompleteRuns();
    const app = createApp();

    app.listen(env.port, () => {
      startActionsSync();
      console.log(`ReproTrace server listening on http://localhost:${env.port}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
