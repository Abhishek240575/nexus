process.on('uncaughtException', (err) => { console.error('[Server] Uncaught exception:', err.message); });
process.on('unhandledRejection', (err) => { console.error('[Server] Unhandled rejection:', err); });

import { sendEventReminders } from './controllers/events.controller';
import { refreshReputation } from './services/reputation.service';
import { publishDueScheduled } from './services/scheduler.service';
import { processDueDeletions } from './services/account-deletion.service';
import { recheckOutageHolds } from './services/screening.service';
import 'dotenv/config';
import http        from 'http';
import { Server }  from 'socket.io';
import app from './proxy-fix';
import { connectDB } from './config/db';
import { redis }   from './config/redis';
import { registerSocketHandlers } from './services/socket.service';
import { recordHashtagVelocitySnapshot } from './services/velocity-cron.service';

const PORT = process.env.PORT || 4000;

const httpServer = http.createServer(app);

export const io = new Server(httpServer, {
  cors: {
    origin:      (process.env.CORS_ORIGIN || process.env.CLIENT_URL || 'http://localhost:5173').split(','),
    credentials: true,
  },
  pingTimeout:  60000,
  pingInterval: 25000,
});

registerSocketHandlers(io);

const start = async (): Promise<void> => {
  await connectDB();

  // Redis is optional - server starts even if Redis is unavailable
  try {
    await redis.connect();
    console.log('[Redis] Connected');
  } catch (err: any) {
    console.error('[Redis] Failed to connect (non-fatal):', err.message);
    console.log('[Redis] Continuing without Redis...');
  }

  httpServer.listen(PORT, () => {
    console.log(`[Nexus API] Running on http://localhost:${PORT}`);
    console.log(`[Nexus API] Environment: ${process.env.NODE_ENV}`);
  });

  setTimeout(async () => {
    try {
      await recordHashtagVelocitySnapshot();
      console.log('[VelocityCron] Initial snapshot complete');
    } catch (err: any) {
      console.error('[VelocityCron] Initial snapshot failed:', err.message);
    }
  }, 30000);

  // Publish scheduled posts every minute.
  setInterval(async () => {
    try { const n = await publishDueScheduled(); if (n) console.log(`[Scheduler] published ${n} scheduled post(s)`); }
    catch (err: any) { console.error('[Scheduler] failed:', err.message); }
  }, 60 * 1000);

  // Carry out account deletions whose 30-day grace period has ended.
  setInterval(async () => {
    try { const n = await processDueDeletions(); if (n) console.log(`[Privacy] completed ${n} scheduled account deletion(s)`); }
    catch (err: any) { console.error('[Privacy] scheduled deletions failed:', err.message); }
  }, 60 * 60 * 1000);

  // Re-check posts held only because moderation was down; clean ones publish automatically.
  setInterval(async () => {
    try {
      const r = await recheckOutageHolds();
      if (r.checked) console.log(`[Moderation] outage re-check: ${r.checked} checked, ${r.published} published`);
    } catch (err: any) {
      console.error('[Moderation] outage re-check failed:', err.message);
    }
  }, 2 * 60 * 1000);

  // Event reminders (once, 24 hours before start).
  setInterval(async () => {
    try { const n = await sendEventReminders(); if (n) console.log(`[Events] sent ${n} reminder(s)`); }
    catch (err: any) { console.error('[Events] reminders failed:', err.message); }
  }, 5 * 60 * 1000);

  // Refresh reputation scores for recently active people.
  setInterval(async () => {
    try { const n = await refreshReputation(200); if (n) console.log(`[Reputation] refreshed ${n} score(s)`); }
    catch (err: any) { console.error('[Reputation] refresh failed:', err.message); }
  }, 30 * 60 * 1000);

  setInterval(async () => {
    try {
      await recordHashtagVelocitySnapshot();
    } catch (err: any) {
      console.error('[VelocityCron] Hourly snapshot failed:', err.message);
    }
  }, 60 * 60 * 1000);
};

start().catch((err) => {
  console.error('[Nexus API] Failed to start:', err);
  process.exit(1);
});
