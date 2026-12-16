import os
import psycopg
from fastapi import FastAPI, Query
from pydantic import BaseModel
from typing import Literal

app = FastAPI(title="HeyBrighty", version="1.0.0")


class Venue(BaseModel):
    slug: str
    name: str
    city: str
    description: str


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/v1/discover")
def discover(lang: Literal["fi", "en"] = "fi", q: str = Query("", max_length=80)) -> list[Venue]:
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3) as db:
        rows = db.execute("""
            SELECT slug, name, city, CASE WHEN %s='fi' THEN fi ELSE en END
            FROM business.directory
            WHERE strpos(lower(name || ' ' || city), lower(%s)) > 0
            ORDER BY name LIMIT 50
        """, (lang, q.strip()))
        return [Venue(slug=s, name=n, city=c, description=d) for s, n, c, d in rows]
