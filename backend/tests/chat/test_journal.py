"""The chat journal: identity and active-chat checks, per-action writes, finalize and startup marking."""

import uuid

import pytest

from app.chat import journal
from app.chat.journal import Opened, Replied
from app.db.core import init_db
from tests.db.test_core import execute

NOW = 1_763_305_200_000
PLAN = [
    {"action_id": "a0", "type": "trade", "ticker": "AAPL", "side": "buy", "quantity": 1.0},
    {"action_id": "a1", "type": "watchlist_add", "ticker": "AMD"},
    {"action_id": "a2", "type": "watchlist_remove", "ticker": "NFLX"},
]


@pytest.fixture
def db(tmp_path):
    path = tmp_path / "f.db"
    init_db(path, NOW)
    return path


def rid():
    return str(uuid.uuid4())


def assistant(db, request_id):
    (row,) = [m for m in journal.read_messages(db) if m["request_id"] == request_id and m["role"] == "assistant"]
    return row


def counts(db):
    return (
        execute(db, "SELECT COUNT(*) FROM operation_requests")[0][0],
        execute(db, "SELECT COUNT(*) FROM chat_messages")[0][0],
    )


def opened_with_plan(db):
    request_id = rid()
    assert journal.open_request(db, request_id, "hi", NOW) == Opened(request_id)
    journal.write_plan(db, request_id, PLAN)
    return request_id


def test_open_inserts_three_rows(db):
    request_id = rid()
    assert journal.open_request(db, request_id, "hi", NOW) == Opened(request_id)
    assert execute(db, "SELECT response_status, response_body FROM operation_requests") == [(None, None)]
    rows = execute(db, "SELECT role, sequence, content, status, actions FROM chat_messages ORDER BY sequence")
    assert rows == [("user", 1, "hi", None, None), ("assistant", 2, "", "running", "[]")]


def test_same_id_running_is_409(db):
    request_id = rid()
    journal.open_request(db, request_id, "hi", NOW)
    assert journal.open_request(db, request_id, "hi", NOW) == Replied(409, {"detail": "chat request still running"})


def test_other_request_while_active_is_409_and_inserts_nothing(db):
    journal.open_request(db, rid(), "hi", NOW)
    before = counts(db)
    reply = journal.open_request(db, rid(), "other", NOW)
    assert reply == Replied(409, {"detail": "another chat request is running"})
    assert counts(db) == before


def test_replay_after_finalize_returns_stored_body(db):
    request_id = rid()
    journal.open_request(db, request_id, "hi", NOW)
    body = {"request_id": request_id, "status": "completed", "message": "Mock response.", "actions": []}
    journal.finalize(db, request_id, "Mock response.", "completed", body)
    assert journal.open_request(db, request_id, "hi", NOW) == Replied(200, body)
    assert assistant(db, request_id)["status"] == "completed"
    assert assistant(db, request_id)["content"] == "Mock response."


def test_conflicting_payload_is_409(db):
    request_id = rid()
    journal.open_request(db, request_id, "hi", NOW)
    reply = journal.open_request(db, request_id, "different", NOW)
    assert reply == Replied(409, {"detail": "request id reused with a different request"})


def test_write_plan_marks_every_action_pending(db):
    request_id = opened_with_plan(db)
    actions = assistant(db, request_id)["actions"]
    assert [a["status"] for a in actions] == ["pending"] * 3
    assert actions[0] == {**PLAN[0], "status": "pending", "result": None, "error": None}


def test_run_action_records_outcome(db):
    request_id = opened_with_plan(db)
    update = {"status": "executed", "result": {"status": "added", "state_version": 1}, "error": None}
    entry = journal.run_action(db, request_id, "a1", lambda con: update)
    assert entry == {**PLAN[1], **update}
    assert assistant(db, request_id)["actions"][1] == entry


def test_run_action_rolls_back_on_error(db):
    request_id = opened_with_plan(db)

    def boom(con):
        con.execute("DELETE FROM watchlist")
        raise RuntimeError("injected")

    with pytest.raises(RuntimeError):
        journal.run_action(db, request_id, "a0", boom)
    assert execute(db, "SELECT COUNT(*) FROM watchlist")[0][0] == 10
    assert assistant(db, request_id)["actions"][0]["status"] == "pending"


def test_fail_remaining(db):
    request_id = opened_with_plan(db)
    journal.fail_remaining(db, request_id, "a0")
    a0, a1, a2 = assistant(db, request_id)["actions"]
    assert a0["status"] == "rejected"
    assert a0["error"]["code"] == "internal_error"
    assert (a1["status"], a2["status"]) == ("skipped", "skipped")


def test_mark_interrupted(db):
    request_id = opened_with_plan(db)
    done = {"status": "executed", "result": {"status": "added", "state_version": 1}, "error": None}
    journal.run_action(db, request_id, "a1", lambda con: done)
    assert journal.mark_interrupted(db) == 1
    row = assistant(db, request_id)
    assert row["status"] == "failed"
    assert row["content"] == "Interrupted by a server restart."
    assert [a["status"] for a in row["actions"]] == ["skipped", "executed", "skipped"]
    reply = journal.open_request(db, request_id, "hi", NOW)
    assert reply.status == 200
    assert reply.body["status"] == "failed"
    assert reply.body["actions"] == row["actions"]
    new_id = rid()
    assert journal.open_request(db, new_id, "again", NOW) == Opened(new_id)


def test_read_messages_latest_50_ascending(db):
    for i in range(30):
        request_id = rid()
        journal.open_request(db, request_id, f"m{i}", NOW)
        journal.finalize(db, request_id, "ok", "completed", {})
    messages = journal.read_messages(db)
    assert [m["sequence"] for m in messages] == list(range(11, 61))
    assert messages[0]["actions"] is None
    assert messages[1]["actions"] == []
