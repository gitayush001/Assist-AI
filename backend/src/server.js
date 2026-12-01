import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);

dotenv.config({
  path: path.resolve(currentDir, '../.env')
});

// import 'dotenv/config';

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import api from './routes/api.js';

const app = express();
app.disable('x-powered-by');
app.use(helmet());

// Request diagnostics: log method, path, status, duration and a request ID.
// Never log request bodies, authorization headers, cookies or customer data.
import { randomUUID } from 'node:crypto';
app.use((req, res, next) => {
  const requestId = randomUUID();
  const startedAt = process.hrtime.bigint();
  req.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const safePath = req.path;
    const log = {
      level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      requestId,
      method: req.method,
      path: safePath,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100
    };
    const output = JSON.stringify(log);
    if (res.statusCode >= 500) console.error(output);
    else if (res.statusCode >= 400) console.warn(output);
    else if (process.env.NODE_ENV !== 'test') console.info(output);
  });
  next();
});
app.use(helmet());

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS.'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '30kb', strict: true }));
app.use(express.urlencoded({ extended: false, limit: '30kb', parameterLimit: 100 }));

// Reject MongoDB operator / dotted keys in client-supplied data. This helps
// prevent NoSQL operator injection in endpoints that accept request objects.
function containsUnsafeMongoKey(value, depth = 0) {
  if (depth > 10) return true;
  if (!value || typeof value !== 'object') return false;
  for (const [key, child] of Object.entries(value)) {
    if (key.startsWith('$') || key.includes('.')) return true;
    if (containsUnsafeMongoKey(child, depth + 1)) return true;
  }
  return false;
}

app.use('/api', (req, res, next) => {
  if (containsUnsafeMongoKey(req.body) || containsUnsafeMongoKey(req.query)) {
    return res.status(400).json({ message: 'Request contains unsupported data fields.' });
  }
  return next();
});

app.get('/api/health', (_req, res) => res.json({
  status: 'ok',
  service: 'Assist AI API',
  database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  timestamp: new Date().toISOString()
}));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Please try again in 15 minutes.' }
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// The one-time administrator setup endpoint gets a stricter per-IP limit.
const adminSetupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many administrator setup attempts. Please try again later.' }
});
app.use('/api/auth/bootstrap-admin', adminSetupLimiter);
app.use('/api', api);

app.use((req, res) => res.status(404).json({
  message: 'API endpoint not found.',
  requestId: req.requestId
}));

// Centralized error handler. Detailed diagnostics stay in server logs;
// clients receive safe, consistent messages and a request ID for support.
app.use((err, req, res, _next) => {
  const requestId = req.requestId || randomUUID();
  let status = 500;
  let message = 'Unexpected server error. Please try again.';
  let details;

  if (err.message === 'Origin is not allowed by CORS.') {
    status = 403;
    message = 'This application origin is not allowed.';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large.';
  } else if (err.type === 'entity.parse.failed' || err instanceof SyntaxError && err.status === 400) {
    status = 400;
    message = 'Request contains invalid JSON.';
  } else if (err.name === 'ValidationError') {
    status = 400;
    message = 'Validation failed.';
    details = Object.values(err.errors || {}).map((item) => item.message);
  } else if (err.code === 11000) {
    status = 409;
    message = 'A record with this value already exists.';
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid record ID.';
  } else if (err.name === 'UnauthorizedError') {
    status = 401;
    message = 'Authentication is required.';
  }

  const logEntry = {
    level: status >= 500 ? 'error' : 'warn',
    requestId,
    method: req.method,
    path: req.path,
    status,
    errorName: err.name || 'Error',
    errorCode: err.code || undefined,
    errorMessage: process.env.NODE_ENV === 'production' && status >= 500
      ? 'Internal server error'
      : String(err.message || 'Unknown error').slice(0, 300)
  };
  (status >= 500 ? console.error : console.warn)(JSON.stringify(logEntry));

  if (res.headersSent) return;
  return res.status(status).json({
    message,
    ...(details?.length ? { errors: details } : {}),
    requestId
  });
});

const port = Number(process.env.PORT) || 5000;
let httpServer;

async function startServer() {
  await connectDB();
  httpServer = app.listen(port, () => {
    console.log(`Assist AI API running at http://localhost:${port}`);
  });
}

async function shutdown(signal) {
  console.info(JSON.stringify({ level: 'info', message: `${signal} received; shutting down.` }));
  if (!httpServer) {
    await mongoose.disconnect().catch(() => {});
    process.exit(0);
  }
  httpServer.close(async () => {
    await mongoose.disconnect().catch((error) => {
      console.error(JSON.stringify({ level: 'error', message: 'Database disconnect failed.', error: error.message }));
    });
    process.exit(0);
  });
  setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 10000).unref();
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

startServer().catch((error) => {
  console.error(JSON.stringify({
    level: 'error',
    message: 'Server startup failed.',
    errorName: error.name,
    errorMessage: error.message
  }));
  process.exit(1);
});
