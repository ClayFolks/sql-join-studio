# Made by Farbod Yekta.
"""SQL Join Studio API on real SQLite. Run from the repo root: uvicorn backend.main:app --reload"""
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .store import QueryError, Store

app = FastAPI(title="SQL Join Studio API", version="1.0.0")
store = Store()


class Query(BaseModel):
    sql: str = Field(min_length=1, max_length=4000, examples=["SELECT * FROM customers LEFT JOIN orders ON orders.customer_id = customers.id"])


def attempt(call, *args):
    try:
        return call(*args)
    except QueryError as err:
        raise HTTPException(status_code=400, detail=str(err)) from err


@app.get("/health")
def health() -> dict:
    return {"ok": True}


@app.get("/datasets")
def datasets() -> list[dict]:
    return store.datasets


@app.get("/join")
def join(dataset: str = "cafe", type: str = "inner") -> dict:
    return attempt(store.join, dataset, type)


@app.post("/query")
def query(body: Query) -> dict:
    return attempt(store.query, body.sql)
