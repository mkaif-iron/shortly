# shortly

A small URL shortener API: Node (Express) and PostgreSQL.

## Setup

Needs Node 20+ and a running PostgreSQL.

```bash
npm install
createdb shortly
npm start
```

The table is created on startup if it doesn't exist.

| Variable       | Default                             |
| -------------- | ----------------------------------- |
| `PORT`         | `3000`                              |
| `DATABASE_URL` | `postgres://localhost:5432/shortly` |

## API

```bash
curl -X POST localhost:3000/shorten -H 'content-type: application/json' -d '{"url":"https://google.com"}'
# 201 {"code":"aB3x9"}

curl -i localhost:3000/aB3x9
# 302 Location: https://google.com/

curl localhost:3000/stats/aB3x9
# 200 {"code":"aB3x9","url":"https://google.com/","clicks":1}
```

- Only `http` and `https` URLs up to 2048 characters are accepted (otherwise `400`).
- Unknown codes return `404`.
- `HEAD` requests redirect without counting as a click.
- There is no authentication or rate limiting. Add both before exposing this publicly.

## Tests

The tests **empty the `links` table** of the database they use, so give them their own.

```bash
createdb shortly_test
npm test
```

Set `TEST_DATABASE_URL` to use a different one.
