import { createApp } from './app.js';
import { createPool } from './db.js';

const port = Number(process.env.PORT ?? 3000);
const databaseUrl = process.env.DATABASE_URL ?? 'postgres://localhost:5432/shortly';

const pool = await createPool(databaseUrl);

const server = createApp(pool).listen(port, (err) => {
  if (err) throw err;
  console.log(`shortly listening on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => pool.end());
  });
}
