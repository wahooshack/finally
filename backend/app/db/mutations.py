"""The one write-transaction helper and the watchlist add mutation. Synchronous, no provider calls."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from collections.abc import Callable
from pathlib import Path

from app.market.clock import iso_from_ms, ms_from_iso

from .core import connect

Response = tuple[int, dict]


def payload_hash(operation: str, fields: dict) -> str:
    """Hash of the operation plus the validated business fields; the request ID is excluded."""
    canonical = json.dumps([operation, fields], sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


def run_mutation(
    path: Path,
    *,
    request_id: str,
    operation: str,
    fields: dict,
    mutate: Callable[[sqlite3.Connection], Response],
    now_ms: int,
) -> Response:
    """One transaction: identity check first, then the mutation, then the stored response."""
    digest = payload_hash(operation, fields)
    con = connect(path)
    try:
        con.execute("BEGIN IMMEDIATE")
        row = con.execute(
            "SELECT payload_hash, response_status, response_body FROM operation_requests "
            "WHERE user_id = 'default' AND request_id = ?",
            (request_id,),
        ).fetchone()
        if row is not None:
            con.execute("ROLLBACK")
            if row[0] != digest:
                return 409, {"detail": "request id reused with a different request"}
            return row[1], json.loads(row[2])
        status, body = mutate(con)
        con.execute(
            "INSERT INTO operation_requests "
            "(user_id, request_id, operation, payload_hash, response_status, response_body, created_at) "
            "VALUES ('default', ?, ?, ?, ?, ?, ?)",
            (request_id, operation, digest, status, json.dumps(body), iso_from_ms(now_ms)),
        )
        con.execute("COMMIT")
        return status, body
    except BaseException:
        if con.in_transaction:
            con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def insert_watch_row(con: sqlite3.Connection, ticker: str, now_ms: int) -> None:
    """Insert a watchlist row without touching state_version; the caller bumps it once.

    The request time is taken before the lock wait, so without a guard an add that waited
    would sort before one that committed first. added_at is therefore never below the latest
    row plus one millisecond, which also covers a clock that steps back.
    """
    (latest,) = con.execute(
        "SELECT MAX(added_at) FROM watchlist WHERE user_id = 'default'"
    ).fetchone()
    added_ms = now_ms if latest is None else max(now_ms, ms_from_iso(latest) + 1)
    con.execute(
        "INSERT INTO watchlist (user_id, ticker, added_at) VALUES ('default', ?, ?)",
        (ticker, iso_from_ms(added_ms)),
    )


def add_to_watchlist(con: sqlite3.Connection, ticker: str, now_ms: int) -> tuple[str, int]:
    """Insert the ticker and bump state_version; an already listed ticker changes nothing."""
    listed = con.execute(
        "SELECT 1 FROM watchlist WHERE user_id = 'default' AND ticker = ?", (ticker,)
    ).fetchone()
    if listed is not None:
        (version,) = con.execute(
            "SELECT state_version FROM users_profile WHERE user_id = 'default'"
        ).fetchone()
        return "unchanged", version
    insert_watch_row(con, ticker, now_ms)
    (version,) = con.execute(
        "UPDATE users_profile SET state_version = state_version + 1 "
        "WHERE user_id = 'default' RETURNING state_version"
    ).fetchone()
    return "added", version


def remove_from_watchlist(con: sqlite3.Connection, ticker: str) -> int | None:
    """Delete the row and bump state_version; return the new version, None when not listed."""
    removed = con.execute(
        "DELETE FROM watchlist WHERE user_id = 'default' AND ticker = ?", (ticker,)
    ).rowcount
    if removed == 0:
        return None
    (version,) = con.execute(
        "UPDATE users_profile SET state_version = state_version + 1 "
        "WHERE user_id = 'default' RETURNING state_version"
    ).fetchone()
    return version
