require('dotenv').config();
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { pool } = require('./db');
const { login, authenticate } = require('./auth');
const { answer } = require('./chat');

const app = express();
const allowedOrigins = String(process.env.CHATBOT_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
app.use(cors({ origin(origin, callback) { if (!origin || allowedOrigins.includes(origin)) return callback(null, true); return callback(new Error('Origin not allowed')); }, methods: ['GET', 'POST'], allowedHeaders: ['Content-Type', 'Authorization'], maxAge: 600 }));
const port = Number(process.env.CHATBOT_PORT || 5110);
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: {
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    connectSrc: ["'self'"],
    imgSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"]
  }
} }));
app.use(express.json({ limit: '12kb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { etag: true, maxAge: '1h' }));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please wait 15 minutes.' }
});
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many questions. Please wait a moment.' }
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'nalam-chatbot' }));
app.post('/api/login', loginLimiter, async (req, res, next) => {
  try {
    const result = await login(req.body?.email, req.body?.password);
    res.json(result);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    next(error);
  }
});
app.get('/api/me', authenticate, (req, res) => {
  res.json({ user: { id: req.user.id, full_name: req.user.full_name, email: req.user.email, role: req.user.role } });
});
app.post('/api/chat', authenticate, chatLimiter, async (req, res, next) => {
  try {
    const question = String(req.body?.question || '').trim();
    if (!question || question.length > 300) {
      return res.status(400).json({ message: 'Enter a question up to 300 characters.' });
    }
    const result = await answer(question, req.user);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  // Do not expose SQL text, table names, credentials, or stack traces to users.
  console.error('Chatbot request failed:', error.message);
  res.status(500).json({ message: 'Sorry, the Academy information could not be loaded. Please try again.' });
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Nalam Academy Chatbot listening on port ${port}`);
});

async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
