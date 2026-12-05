"""The chat journal (PLAN 7): every write is its own BEGIN IMMEDIATE transaction on a fresh connection.

open_request -> write_plan -> run_action per action -> finalize. mark_interrupted runs at startup and
fails any request a crash or restart left running.
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from app.db.core import connect
from app.db.mutations import payload_hash
from app.market.clock import iso_from_ms

OPERATION = "POST /api/chat"
INTERRUPTED = "Interrupted by a server restart."
STOPPED = "Stopped by an internal error. Actions shown as executed were committed."
INTERNAL_ERROR = {"code": "internal_error", "detail": "unexpected error; remaining actions skipped"}


@dataclass(frozen=True)
class Opened:
    request_id: str


@dataclass(frozen=True)
class Replied:
    status: int
    body: dict


@contextmanager
def _write(path: Path) -> Iterator[sqlite3.Connection]:
    """One immediate write transaction; any exception rolls it back."""
    con = connect(path)
    try:
        con.execute("BEGIN IMMEDIATE")
        yield con
        con.execute("COMMIT")
    except BaseException:
        if con.in_transaction:
            con.execute("ROLLBACK")
        raise
    finally:
        con.close()


def _actions(con: sqlite3.Connection, request_id: str) -> list[dict]:
    (raw,) = con.execute(
        "SELECT actions FROM chat_messages WHERE user_id = 'default' AND request_id = ? AND role = 'assistant'",
        (request_id,),
    ).fetchone()
    return json.loads(raw)


def _save(con: sqlite3.Connection, request_id: str, actions: list[dict], **columns) -> None:
    sets = ", ".join(["actions = ?", *(f"{name} = ?" for name in columns)])
    con.execute(
        f"UPDATE chat_messages SET {sets} WHERE user_id = 'default' AND request_id = ? AND role = 'assistant'",
        (json.dumps(actions), *columns.values(), request_id),
    )


def _store_response(con: sqlite3.Connection, request_id: str, body: dict) -> None:
    con.execute(
        "UPDATE operation_requests SET response_status = 200, response_body = ? "
        "WHERE user_id = 'default' AND request_id = ?",
        (json.dumps(body), request_id),
    )


def open_request(path: Path, request_id: str, message: str, now_ms: int) -> Opened | Replied:
    """Identity check first, then the active-chat check, then the operation row and both messages."""
    digest = payload_hash(OPERATION, {"message": message})
    with _write(path) as con:
        row = con.execute(
            "SELECT payload_hash, response_status, response_body FROM operation_requests "
            "WHERE user_id = 'default' AND request_id = ?",
            (request_id,),
        ).fetchone()
        if row is not None:
            if row[0] != digest:
                return Replied(409, {"detail": "request id reused with a different request"})
            if row[1] is None:
                return Replied(409, {"detail": "chat request still running"})
            return Replied(row[1], json.loads(row[2]))
        active = con.execute(
            "SELECT 1 FROM operation_requests WHERE user_id = 'default' AND operation = ? "
            "AND response_status IS NULL",
            (OPERATION,),
        ).fetchone()
        if active is not None:
            return Replied(409, {"detail": "another chat request is running"})
        created = iso_from_ms(now_ms)
        con.execute(
            "INSERT INTO operation_requests (user_id, request_id, operation, payload_hash, created_at) "
            "VALUES ('default', ?, ?, ?, ?)",
            (request_id, OPERATION, digest, created),
        )
        (last,) = con.execute(
            "SELECT COALESCE(MAX(sequence), 0) FROM chat_messages WHERE user_id = 'default'"
        ).fetchone()
        con.executemany(
            "INSERT INTO chat_messages (id, user_id, role, sequence, content, request_id, status, actions, created_at) "
            "VALUES (?, 'default', ?, ?, ?, ?, ?, ?, ?)",
            [
                (str(uuid.uuid4()), "user", last + 1, message, request_id, None, None, created),
                (str(uuid.uuid4()), "assistant", last + 2, "", request_id, "running", "[]", created),
            ],
        )
        return Opened(request_id)


def write_plan(path: Path, request_id: str, actions: list[dict]) -> None:
    """Record the validated plan, every action pending."""
    with _write(path) as con:
        _save(con, request_id, [{**a, "status": "pending", "result": None, "error": None} for a in actions])


def run_action(
    path: Path, request_id: str, action_id: str, mutate: Callable[[sqlite3.Connection], dict]
) -> dict:
    """Perform one action and record its outcome in the same transaction; return the recorded entry."""
    with _write(path) as con:
        update = mutate(con)
        actions = _actions(con, request_id)
        entry = next(a for a in actions if a["action_id"] == action_id)
        entry.update(update)
        _save(con, request_id, actions)
        return entry


def fail_remaining(path: Path, request_id: str, action_id: str) -> None:
    """After an unexpected error: that action is an internal error, every later pending one is skipped."""
    with _write(path) as con:
        actions = _actions(con, request_id)
        for a in actions:
            if a["action_id"] == action_id:
                a.update(status="rejected", result=None, error=INTERNAL_ERROR)
            elif a["status"] == "pending":
                a["status"] = "skipped"
        _save(con, request_id, actions)


def finalize(path: Path, request_id: str, content: str, status: str, response: dict) -> None:
    """Set the assistant text and status and store the final response."""
    with _write(path) as con:
        _save(con, request_id, _actions(con, request_id), content=content, status=status)
        _store_response(con, request_id, response)


def _fail(con, request_id: str, content: str) -> dict:
    """Finalize one running request as failed: pending actions skipped, executed ones kept."""
    actions = _actions(con, request_id)
    for a in actions:
        if a["status"] == "pending":
            a["status"] = "skipped"
    _save(con, request_id, actions, content=content, status="failed")
    body = {"request_id": request_id, "status": "failed", "message": content, "actions": actions}
    _store_response(con, request_id, body)
    return body


def mark_interrupted(path: Path) -> int:
    """Fail every request left running by a restart; return the count."""
    with _write(path) as con:
        running = [r for (r,) in con.execute(
            "SELECT request_id FROM chat_messages WHERE user_id = 'default' AND role = 'assistant' "
            "AND status = 'running'"
        ).fetchall()]
        for request_id in running:
            _fail(con, request_id, INTERRUPTED)
        return len(running)


def fail_request(path: Path, request_id: str) -> dict:
    """Fail one request whose own journal write raised, so chat is not blocked until a restart."""
    with _write(path) as con:
        return _fail(con, request_id, STOPPED)


def read_messages(path: Path, limit: int = 50) -> list[dict]:
    """The latest messages by sequence, oldest first, with actions parsed."""
    con = connect(path)
    try:
        rows = con.execute(
            "SELECT id, sequence, request_id, role, content, status, actions, created_at FROM chat_messages "
            "WHERE user_id = 'default' ORDER BY sequence DESC LIMIT ?",
            (limit,),
        ).fetchall()
    finally:
        con.close()
    keys = ("id", "sequence", "request_id", "role", "content", "status", "actions", "created_at")
    messages = [dict(zip(keys, r, strict=True)) for r in reversed(rows)]
    for m in messages:
        m["actions"] = None if m["actions"] is None else json.loads(m["actions"])
    return messages
