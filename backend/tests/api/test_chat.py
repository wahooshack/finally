"""POST and GET /api/chat in mock mode, validation, replay and the startup marking of interrupted requests."""

import uuid

import pytest

from app.chat import journal
from app.db.core import init_db
from tests.api.test_watchlist import PublishOnceSource, make_app
from tests.client import local_client
from tests.db.test_core import execute


@pytest.fixture(autouse=True)
def mock_llm(monkeypatch):
    monkeypatch.setenv("LLM_MOCK", "true")


def send(client, message, request_id=None):
    return client.post("/api/chat", json={"request_id": request_id or str(uuid.uuid4()), "message": message})


def test_post_buy_executes(tmp_path):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        response = send(client, "buy")
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"request_id", "status", "message", "actions"}
    assert body["status"] == "completed"
    assert body["actions"][0]["status"] == "executed"
    assert body["actions"][0]["result"]["trade_id"]
    assert body["message"].startswith("Bought 1 AAPL at $")


def test_get_returns_both_messages(tmp_path):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        send(client, "buy")
        body = client.get("/api/chat").json()
    assert body["chat_revision"] == 0
    assert [m["role"] for m in body["messages"]] == ["user", "assistant"]
    assert set(body["messages"][0]) == {"id", "sequence", "request_id", "role", "content", "status", "actions", "created_at"}
    assert isinstance(body["messages"][1]["actions"], list)
    assert body["messages"][0]["actions"] is None


def test_message_is_trimmed(tmp_path):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        send(client, "  hello  ")
        assert client.get("/api/chat").json()["messages"][0]["content"] == "hello"


def test_blank_message_422(tmp_path):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        response = send(client, "   ")
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)


def test_message_limit_counts_code_points(tmp_path):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        assert send(client, "\U0001F600" * 4000).status_code == 200
        assert send(client, "\U0001F600" * 4001).status_code == 422


def test_extra_field_422(tmp_path):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        response = client.post("/api/chat", json={"request_id": str(uuid.uuid4()), "message": "hi", "x": 1})
    assert response.status_code == 422


def test_same_id_replay(tmp_path):
    request_id = str(uuid.uuid4())
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        first = send(client, "buy", request_id).json()
        second = send(client, "buy", request_id).json()
    assert first == second
    assert execute(tmp_path / "f.db", "SELECT COUNT(*) FROM trades")[0][0] == 1


def test_interrupted_marked_at_startup(tmp_path):
    path = tmp_path / "f.db"
    init_db(path, 1_763_305_200_000)
    left = str(uuid.uuid4())
    journal.open_request(path, left, "buy", 1_763_305_200_000)
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        messages = client.get("/api/chat").json()["messages"]
        assert messages[1]["status"] == "failed"
        assert messages[1]["content"] == "Interrupted by a server restart."
        assert send(client, "hello").json()["status"] == "completed"
