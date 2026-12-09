const { Pool } = require('pg');

const required = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'JWT_SECRET', 'EPFT_API_URL'];
for (const key of required) {
  if (!process.env[key] || process.env[key].startsWith('CHANGE_ME')) {
    throw new Error(`Missing required chatbot environment setting: ${key}`);
  }
}
if (process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters. Use the existing strong EPFT JWT secret.');
}

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  max: Math.min(Number(process.env.DB_POOL_MAX || 5), 5),
  idleTimeoutMillis: 15000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 8000,
  query_timeout: 10000,
  application_name: 'nalam-academy-chatbot'
});

pool.on('error', (error) => {
  console.error('Chatbot database pool error:', error.message);
});

// Every data query is run in an explicitly read-only transaction.
async function readOnlyQuery(sql, params = []) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const result = await client.query(sql, params);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch (_) { /* connection cleanup */ }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, readOnlyQuery };
