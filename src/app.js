import { randomInt } from 'node:crypto';
import express from 'express';

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CODE_LENGTH = 5;
const MAX_URL_LENGTH = 2048;
const MAX_ATTEMPTS = 5;

function generateCode() {
  return Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}

/** Returns the normalized URL, or null if it isn't a usable http(s) URL. */
function parseUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function createApp(pool, { newCode = generateCode } = {}) {
  const app = express();
  app.use(express.json({ limit: '10kb' }));

  // Kept free of database calls, so a database outage doesn't get the app restarted.
  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  app.post('/shorten', async (req, res) => {
    const url = parseUrl(req.body?.url);
    if (!url) {
      return res.status(400).json({ error: 'url must be a valid http or https URL' });
    }

    // Codes are random, so retry in the unlikely case one is already taken.
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const { rows } = await pool.query(
        'INSERT INTO links (code, url) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING RETURNING code',
        [newCode(), url],
      );
      if (rows.length) return res.status(201).json({ code: rows[0].code });
    }
    res.status(503).json({ error: 'could not generate a unique code, try again' });
  });

  app.get('/stats/:code', async (req, res) => {
    const { rows } = await pool.query('SELECT code, url, clicks FROM links WHERE code = $1', [
      req.params.code,
    ]);
    if (!rows.length) return res.status(404).json({ error: 'not found' });
    // pg returns BIGINT as a string.
    res.json({ ...rows[0], clicks: Number(rows[0].clicks) });
  });

  app.get('/:code', async (req, res) => {
    // Express also sends HEAD here; link checkers using it shouldn't count as clicks.
    const sql =
      req.method === 'HEAD'
        ? 'SELECT url FROM links WHERE code = $1'
        : 'UPDATE links SET clicks = clicks + 1 WHERE code = $1 RETURNING url';
    const { rows } = await pool.query(sql, [req.params.code]);
    if (!rows.length) return res.status(404).json({ error: 'not found' });
    // 302, not 301: browsers cache a 301 and later clicks would never reach us.
    res.redirect(302, rows[0].url);
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'internal error' : 'invalid request' });
  });

  return app;
}
