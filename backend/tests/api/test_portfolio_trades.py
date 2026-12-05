"""GET /api/portfolio/trades: the latest 50 trades, newest first, manual and chat."""

import uuid

from tests.api.test_trade import TRADE_KEYS, post
from tests.api.test_watchlist import PublishOnceSource, make_app
from tests.client import local_client
from tests.manual_clock import ManualClock


def test_trades_empty_then_newest_first(tmp_path):
    clock = ManualClock()
    with local_client(make_app(tmp_path, PublishOnceSource, clock)) as client:
        empty = client.get("/api/portfolio/trades").json()
        assert empty == {"state_version": 0, "trades": []}

        post(client, side="buy", quantity=2.0)
        clock.advance(1)
        post(client, side="sell", quantity=0.5)
        body = client.get("/api/portfolio/trades").json()
        assert body["state_version"] == 2
        assert [t["side"] for t in body["trades"]] == ["sell", "buy"]
        for trade in body["trades"]:
            assert set(trade) == TRADE_KEYS
            assert trade["total"] == trade["quantity"] * trade["price"]

        for _ in range(53):
            post(client, side="buy", quantity=1.0)
        assert len(client.get("/api/portfolio/trades").json()["trades"]) == 50


def test_trades_include_chat_trades(tmp_path, monkeypatch):
    monkeypatch.setenv("LLM_MOCK", "true")
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        reply = client.post("/api/chat", json={"request_id": str(uuid.uuid4()), "message": "buy"}).json()
        trades = client.get("/api/portfolio/trades").json()["trades"]
    assert [t["id"] for t in trades] == [reply["actions"][0]["result"]["trade_id"]]
