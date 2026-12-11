import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { getEnv } from './config';
import { errorHandler, notFoundHandler, asyncHandler } from './middleware/errorHandler';
import { authenticate, AuthenticatedRequest } from './middleware/auth';
import { initializeGemini } from './services/gemini';
import { initializeNotifications } from './services/notifications';
import ticketRoutes from './routes/tickets';
import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import departmentRoutes from './routes/departments';
import categoryRoutes from './routes/categories';
import mediaRoutes from './routes/media';
import notificationRoutes from './routes/notifications';
import dashboardRoutes from './routes/dashboard';
import slaRoutes from './routes/sla';
import priorityKeywordRoutes from './routes/priorityKeywords';
import { closeQueues } from './lib/queues';

dotenv.config();

const env = getEnv();

const app = express();

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: env.FRONTEND_URL,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const limiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.NODE_ENV === 'production' ? env.RATE_LIMIT_MAX_REQUESTS : Math.max(env.RATE_LIMIT_MAX_REQUESTS, 2000),
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', limiter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use(`${env.API_PREFIX}/auth`, authRoutes);
app.use(`${env.API_PREFIX}/tickets`, authenticate, ticketRoutes);
app.use(`${env.API_PREFIX}/users`, authenticate, userRoutes);
app.use(`${env.API_PREFIX}/departments`, authenticate, departmentRoutes);
app.use(`${env.API_PREFIX}/categories`, authenticate, categoryRoutes);
app.use(`${env.API_PREFIX}/media`, authenticate, mediaRoutes);
app.use(`${env.API_PREFIX}/notifications`, authenticate, notificationRoutes);
app.use(`${env.API_PREFIX}/dashboard`, authenticate, dashboardRoutes);
app.use(`${env.API_PREFIX}/sla`, authenticate, slaRoutes);
app.use(`${env.API_PREFIX}/priority-keywords`, authenticate, priorityKeywordRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

async function startServer() {
  try {
    initializeGemini();
    initializeNotifications();
    
    const server = app.listen(env.PORT, () => {
      console.log(`API server running on port ${env.PORT}`);
      console.log(`Environment: ${env.NODE_ENV}`);
    });
    
    const shutdown = async () => {
      console.log('Shutting down...');
      server.close();
      await closeQueues();
      process.exit(0);
    };
    
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
    
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

export default app;

