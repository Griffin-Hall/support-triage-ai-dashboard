import ordersRouter from './routes/orders';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import ticketsRouter from './routes/tickets';
import statsRouter from './routes/stats';
import aiSettingsRouter from './routes/aiSettings';
import { backfillMissingTicketAnalyses, ensureDemoTickets } from './seedDemoTickets';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;
const AUTO_CLASSIFY_INTERVAL_MS = Math.max(
  0,
  Number.parseInt(process.env.AUTO_CLASSIFY_INTERVAL_MS || '300000', 10) || 300000,
);
let backfillInFlight = false;

app.set('trust proxy', 1);

app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
  }),
);
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/orders', ordersRouter);
app.use('/tickets', ticketsRouter);
app.use('/stats', statsRouter);
app.use('/ai', aiSettingsRouter);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function runBackfill(context: 'startup' | 'interval'): Promise<void> {
  if (backfillInFlight) {
    return;
  }

  backfillInFlight = true;
  try {
    const count = await backfillMissingTicketAnalyses();
    if (count > 0) {
      console.log(`Auto-classified ${count} tickets without AI analysis (${context}).`);
    }
  } catch (error) {
    console.error(`Failed to auto-classify tickets (${context}):`, error);
  } finally {
    backfillInFlight = false;
  }
}

async function startServer() {
  try {
    await ensureDemoTickets();
  } catch (error) {
    console.error('Failed to seed demo tickets:', error);
  }

  app.listen(Number(PORT), process.env.HOST || '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/health`);

    void runBackfill('startup');

    if (AUTO_CLASSIFY_INTERVAL_MS > 0) {
      const interval = setInterval(() => {
        void runBackfill('interval');
      }, AUTO_CLASSIFY_INTERVAL_MS);

      interval.unref();
    }
  });
}

void startServer();
