"""The real stream route over TestClient: wire format and bound database path."""

import json
import time

from fastapi.testclient import TestClient

from app.db.core import DEFAULT_TICKERS, connect
from app.main import create_app
from app.market.simulator import SimulatorDataSource
from tests.manual_clock import ManualClock

FEED_KEYS = {"feed_status", "market_mode", "session_id", "state_version", "chat_revision"}


def test_stream_starts_with_feed_status_then_the_ten_seeded_quotes(tmp_path):
    path = tmp_path / "s.db"
    app = create_app(db_path=path, clock=ManualClock(), source_factory=SimulatorDataSource)
    with TestClient(app) as client:
        con = connect(path)
        con.execute("UPDATE users_profile SET state_version = 7, chat_revision = 3")
        con.close()
        started = time.monotonic()
        with client.stream("GET", "/api/stream/prices") as response:
            lines = [line for _, line in zip(range(8), response.iter_lines())]
        assert time.monotonic() - started < 10
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert lines[0] == "event: feed_status"
    feed = json.loads(lines[1].removeprefix("data: "))
    assert set(feed) == FEED_KEYS
    assert (feed["state_version"], feed["chat_revision"]) == (7, 3)
    assert lines[2] == "retry: 1000"
    quotes = json.loads(lines[4].removeprefix("data: "))
    assert sorted(quotes) == sorted(DEFAULT_TICKERS)
    assert {len(entry) for entry in quotes.values()} == {13}
