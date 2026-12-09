const jwt = require('jsonwebtoken');
const { readOnlyQuery } = require('./db');

const ALLOWED_ROLES = new Set(['super_admin', 'admin', 'incharge', 'teacher']);

async function login(email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password || String(password).length > 200) {
    const error = new Error('Enter your ERP email and password.');
    error.status = 400;
    throw error;
  }
  const apiBase = String(process.env.EPFT_API_URL || '').replace(/\/$/, '');
  if (!apiBase) throw new Error('EPFT_API_URL is not configured.');
  const response = await fetch(`${apiBase}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail, password: String(password) }),
    signal: AbortSignal.timeout(8000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload?.success || !payload?.data?.token || !payload?.data?.user) {
    const error = new Error('Invalid ERP login or chatbot access is not enabled for this account.');
    error.status = response.status === 429 ? 429 : 401;
    throw error;
  }
  const user = payload.data.user;
  if (!ALLOWED_ROLES.has(user.role)) {
    const error = new Error('This ERP account is not permitted to use the Academy Assistant.');
    error.status = 403;
    throw error;
  }
  // Reuse the existing ERP-issued JWT; no duplicate password handling or password-hash access.
  return { token: payload.data.token, user };
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return res.status(401).json({ message: 'Please sign in again.' });
  try {
    const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    const result = await readOnlyQuery(
      'SELECT id, full_name, email, role, is_active FROM users WHERE id=$1 LIMIT 1',
      [payload.id]
    );
    const user = result.rows[0];
    if (!user || !user.is_active || !ALLOWED_ROLES.has(user.role) || user.role !== payload.role) {
      return res.status(401).json({ message: 'Your account is inactive or not permitted to use this assistant.' });
    }
    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Session expired. Please sign in again.' });
    }
    next(error);
  }
}

module.exports = { login, authenticate, ALLOWED_ROLES };

