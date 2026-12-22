import os

import psycopg
from fastapi import FastAPI
from psycopg.rows import dict_row

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://localhost:5432/shortly")

app = FastAPI(title="shortly analytics")


def query(sql, params=None):
    with psycopg.connect(DATABASE_URL, row_factory=dict_row, connect_timeout=3) as conn:
        return conn.execute(sql, params).fetchall()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/summary")
def summary():
    """Totals across all links."""
    return query(
        "SELECT count(*) AS links, coalesce(sum(clicks), 0)::bigint AS clicks FROM links"
    )[0]


@app.get("/top")
def top(limit: int = 5):
    """The most clicked links."""
    limit = max(1, min(limit, 100))
    return query(
        "SELECT code, url, clicks FROM links ORDER BY clicks DESC, code LIMIT %s",
        (limit,),
    )
