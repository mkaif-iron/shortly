import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db.js';

// Tests empty the links table, so they use their own database.
const databaseUrl = process.env.TEST_DATABASE_URL ?? 'postgres://localhost:5432/shortly_test';

let pool;
let server;
let base;

async function listen(app) {
  const s = app.listen(0);
  await new Promise((resolve) => s.once('listening', resolve));
  return s;
}

before(async () => {
  pool = await createPool(databaseUrl);
  server = await listen(createApp(pool));
  base = `http://localhost:${server.address().port}`;
});

beforeEach(() => pool.query('TRUNCATE links'));

after(async () => {
  server?.close();
  await pool?.end();
});

const shorten = (body, origin = base) =>
  fetch(`${origin}/shorten`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const visit = (code, method = 'GET') => fetch(`${base}/${code}`, { method, redirect: 'manual' });
const stats = async (code) => (await fetch(`${base}/stats/${code}`)).json();

test('shortens, redirects and counts clicks', async () => {
  const res = await shorten({ url: 'https://google.com' });
  assert.equal(res.status, 201);
  const { code } = await res.json();
  assert.match(code, /^[0-9a-zA-Z]{5}$/);
  assert.equal((await stats(code)).clicks, 0);

  const redirect = await visit(code);
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), 'https://google.com/');
  await visit(code);

  assert.deepEqual(await stats(code), { code, url: 'https://google.com/', clicks: 2 });
});

test('counts every one of many simultaneous clicks', async () => {
  const { code } = await (await shorten({ url: 'https://example.com' })).json();
  await Promise.all(Array.from({ length: 50 }, () => visit(code)));
  assert.equal((await stats(code)).clicks, 50);
});

test('HEAD redirects without counting a click', async () => {
  const { code } = await (await shorten({ url: 'https://example.com' })).json();
  assert.equal((await visit(code, 'HEAD')).status, 302);
  assert.equal((await stats(code)).clicks, 0);
});

test('rejects bad input with 400', async () => {
  const bad = [
    {},
    { url: 5 },
    { url: 'google.com' },
    { url: 'javascript:alert(1)' },
    { url: `https://example.com/${'a'.repeat(3000)}` },
    '{not json',
  ];
  for (const body of bad) {
    assert.equal((await shorten(body)).status, 400, JSON.stringify(body).slice(0, 60));
  }
});

test('reports health', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('returns 404 for unknown codes', async () => {
  assert.equal((await visit('nope1')).status, 404);
  assert.equal((await fetch(`${base}/stats/nope1`)).status, 404);
});

test('retries when a generated code is already taken', async () => {
  const codes = ['aaaaa', 'aaaaa', 'bbbbb'];
  const other = await listen(createApp(pool, { newCode: () => codes.shift() }));
  const origin = `http://localhost:${other.address().port}`;
  try {
    const first = await shorten({ url: 'https://one.example' }, origin);
    const second = await shorten({ url: 'https://two.example' }, origin);
    assert.equal((await first.json()).code, 'aaaaa');
    assert.equal((await second.json()).code, 'bbbbb');
  } finally {
    other.close();
  }
});
