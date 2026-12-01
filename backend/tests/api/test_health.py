"""Health route: four fixed fields, memory only."""

import time
import uuid

from app.db.core import connect
from app.main import create_app
from app.market.simulator import SimulatorDataSource
from tests.client import local_client
from tests.manual_clock import ManualClock


def make_app(tmp_path, name="f.db"):
    return create_app(
        db_path=tmp_path / name, clock=ManualClock(), source_factory=SimulatorDataSource
    )


def test_health_has_exactly_four_fields(tmp_path):
    with local_client(make_app(tmp_path)) as client:
        response = client.get("/api/health")
        watchlist = client.get("/api/watchlist").json()
    body = response.json()
    assert response.status_code == 200
    assert set(body) == {"status", "market_mode", "feed_status", "session_id"}
    assert body["status"] == "ok"
    assert body["market_mode"] == "simulator"
    assert body["feed_status"] == "healthy"
    assert str(uuid.UUID(body["session_id"])) == body["session_id"]
    assert {i["session_id"] for i in watchlist["items"]} == {body["session_id"]}


def test_health_answers_while_another_connection_holds_the_write_lock(tmp_path):
    app = make_app(tmp_path)
    with local_client(app) as client:
        writer = connect(tmp_path / "f.db")
        writer.execute("BEGIN IMMEDIATE")
        try:
            started = time.monotonic()
            response = client.get("/api/health")
            elapsed = time.monotonic() - started
        finally:
            writer.execute("ROLLBACK")
            writer.close()
    assert response.status_code == 200
    assert elapsed < 1.0


def test_each_app_has_its_own_session_id(tmp_path):
    ids = []
    for name in ("a.db", "b.db"):
        with local_client(make_app(tmp_path, name)) as client:
            ids.append(client.get("/api/health").json()["session_id"])
    assert ids[0] != ids[1]


def test_docs_endpoints_are_not_served(tmp_path):
    with local_client(make_app(tmp_path)) as client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert client.get(path).status_code == 404
