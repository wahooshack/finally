"""POST /api/portfolio/trade: the PLAN 8 route contract, replay, 409, 422, 503 and rollback."""

import re
import time
import uuid

import pytest

from app.db import core
from app.db.core import connect
from tests.api.test_watchlist import PublishOnceSource, SilentSource, make_app
from tests.api.test_watchlist_mutations import BUSY_DETAIL, delete
from tests.client import local_client
from tests.db.test_core import dump, execute
from tests.manual_clock import ManualClock

MS_FORMAT = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
BODY_KEYS = {"request_id", "status", "state_version", "trade", "cash_balance", "position", "watchlist_added"}
TRADE_KEYS = {"id", "ticker", "side", "quantity", "price", "total", "executed_at", "quoted_at", "fetched_at"}
TRIGGER = (
    "CREATE TRIGGER boom BEFORE INSERT ON trades "
    "BEGIN SELECT RAISE(ABORT, 'injected'); END"
)


def new_id():
    return str(uuid.uuid4())


def order(ticker="AAPL", side="buy", quantity=1.0, request_id=None):
    return {"request_id": request_id or new_id(), "ticker": ticker, "side": side, "quantity": quantity}


def post(client, **kwargs):
    return client.post("/api/portfolio/trade", json=order(**kwargs))


def counts(tmp_path):
    """(trades, operation rows) read on a fresh connection."""
    path = tmp_path / "f.db"
    return (
        execute(path, "SELECT COUNT(*) FROM trades")[0][0],
        execute(path, "SELECT COUNT(*) FROM operation_requests")[0][0],
    )


def priced(tmp_path):
    """An app whose started tickers all carry a fresh quote of 100.0."""
    return make_app(tmp_path, PublishOnceSource)


class TestExecuted:
    def test_buy_body_shape_and_values(self, tmp_path):
        rid = new_id()
        with local_client(priced(tmp_path)) as client:
            response = post(client, quantity=2, request_id=rid)
        body = response.json()
        assert response.status_code == 200
        assert set(body) == BODY_KEYS
        assert set(body["trade"]) == TRADE_KEYS
        assert body["request_id"] == rid and body["status"] == "executed"
        assert body["state_version"] == 1 and body["watchlist_added"] is False
        assert body["cash_balance"] == 9800.0
        assert body["position"] == {"ticker": "AAPL", "quantity": 2.0, "avg_cost": 100.0}
        assert body["trade"]["price"] == 100.0 and body["trade"]["total"] == 200.0
        for key in ("executed_at", "quoted_at", "fetched_at"):
            assert MS_FORMAT.match(body["trade"][key])

    def test_full_sell_answers_position_null(self, tmp_path):
        with local_client(priced(tmp_path)) as client:
            post(client, quantity=1.5)
            response = post(client, side="sell", quantity=1.5)
        assert response.status_code == 200
        assert response.json()["position"] is None
        assert response.json()["cash_balance"] == 10000.0

    def test_held_but_unwatched_buy_relists_the_ticker_last(self, tmp_path):
        with local_client(priced(tmp_path)) as client:
            post(client)
            delete(client, "AAPL")
            response = post(client)
            listed = [i["ticker"] for i in client.get("/api/watchlist").json()["items"]]
        assert response.status_code == 200
        assert response.json()["watchlist_added"] is True
        assert listed[-1] == "AAPL"


class TestRejected:
    def test_unavailable_quote_is_400_stored_and_replays_after_a_state_change(self, tmp_path):
        rid = new_id()
        path = tmp_path / "f.db"
        with local_client(make_app(tmp_path, SilentSource)) as client:
            first = post(client, request_id=rid)
            execute(path, "UPDATE users_profile SET cash_balance = 500000")
            again = post(client, request_id=rid)
        text = "No quote for AAPL yet. Wait for a price, then retry."
        assert first.status_code == again.status_code == 400
        assert first.json() == again.json() == {"detail": text}
        assert counts(tmp_path) == (0, 1)
        assert execute(path, "SELECT response_status FROM operation_requests") == [(400,)]

    def test_stale_quote_after_61_seconds(self, tmp_path):
        clock = ManualClock()
        with local_client(make_app(tmp_path, PublishOnceSource, clock)) as client:
            clock.advance(61)
            response = post(client)
        assert response.status_code == 400
        assert response.json() == {"detail": "The AAPL quote is stale. Wait for a fresh price, then retry."}

    def test_untracked_ticker_is_not_tracked(self, tmp_path):
        with local_client(priced(tmp_path)) as client:
            response = post(client, ticker="PYPL")
        assert response.status_code == 400
        assert response.json() == {"detail": "PYPL is not on the watchlist. Add it and wait for a quote."}
        assert counts(tmp_path) == (0, 1)

    def test_precision_rejection_is_stored_400(self, tmp_path):
        with local_client(priced(tmp_path)) as client:
            response = post(client, quantity=1e-320)
        assert response.status_code == 400
        assert response.json() == {"detail": "Quantity too small to change the balance. Increase it."}

    def test_sell_without_a_position(self, tmp_path):
        with local_client(priced(tmp_path)) as client:
            response = post(client, side="sell")
        assert response.status_code == 400
        assert response.json() == {"detail": "You hold no AAPL. Choose a ticker you own."}

    def test_error_body_has_only_detail(self, tmp_path):
        with local_client(priced(tmp_path)) as client:
            response = post(client, quantity=1e12)
        assert response.status_code == 400
        assert list(response.json()) == ["detail"] and isinstance(response.json()["detail"], str)


class TestReplay:
    def test_spellings_of_one_request_replay_with_one_trade(self, tmp_path):
        rid = new_id()
        with local_client(priced(tmp_path)) as client:
            first = post(client, ticker="aapl", quantity=1, request_id=rid)
            second = post(client, ticker="AAPL", quantity=1.0, request_id=rid.upper())
        assert first.status_code == second.status_code == 200
        assert first.json() == second.json()
        assert counts(tmp_path) == (1, 1)

    def test_same_id_with_another_quantity_is_409_and_changes_nothing(self, tmp_path):
        rid = new_id()
        with local_client(priced(tmp_path)) as client:
            post(client, request_id=rid)
            before = dump(tmp_path / "f.db")
            response = post(client, quantity=2, request_id=rid)
            assert dump(tmp_path / "f.db") == before
        assert response.status_code == 409
        assert isinstance(response.json()["detail"], str)

    def test_id_first_used_by_a_watchlist_post_is_409(self, tmp_path):
        rid = new_id()
        with local_client(priced(tmp_path)) as client:
            client.post("/api/watchlist", json={"request_id": rid, "ticker": "PYPL"})
            response = post(client, request_id=rid)
        assert response.status_code == 409
        assert counts(tmp_path) == (0, 1)

    def test_reused_id_is_409_even_when_the_new_payload_would_be_rejected(self, tmp_path):
        rid = new_id()
        with local_client(priced(tmp_path)) as client:
            post(client, request_id=rid)
            response = post(client, ticker="PYPL", request_id=rid)
        assert response.status_code == 409


def bad(**changes):
    body = order()
    body.update(changes)
    return {"json": body}


def without(key):
    body = order()
    del body[key]
    return {"json": body}


RAW = '{"request_id": "%s", "ticker": "AAPL", "side": "buy", "quantity": %%s}' % new_id()
INVALID = [
    ({"content": b'{"request_id": ', "headers": {"content-type": "application/json"}}, "malformed"),
    ({"json": []}, "list-body"),
    ({"json": {}}, "empty-body"),
    (without("request_id"), "no-request-id"),
    (without("ticker"), "no-ticker"),
    (without("side"), "no-side"),
    (without("quantity"), "no-quantity"),
    (bad(zzmarker=1), "extra-field"),
    (bad(request_id="not-a-uuid"), "bad-uuid"),
    (bad(ticker=""), "empty-ticker"),
    (bad(ticker="1234"), "digits-ticker"),
    (bad(ticker="..."), "dots-ticker"),
    (bad(ticker="ABCDEFGHIJK"), "eleven-letters"),
    (bad(side="hold"), "side-hold"),
    (bad(side="BUY"), "side-upper"),
    (bad(quantity=0), "zero"),
    (bad(quantity=-1), "negative"),
    (bad(quantity=1000000100000), "too-big"),
    (bad(quantity=True), "boolean"),
    (bad(quantity="1"), "numeric-string"),
    (bad(quantity=None), "null"),
    (bad(quantity=[1]), "list"),
    (bad(quantity={"a": 1}), "object"),
    ({"content": RAW % "NaN", "headers": {"content-type": "application/json"}}, "nan"),
    ({"content": RAW % "Infinity", "headers": {"content-type": "application/json"}}, "infinity"),
    ({"content": RAW % "-Infinity", "headers": {"content-type": "application/json"}}, "minus-infinity"),
    ({"content": RAW % "1e999", "headers": {"content-type": "application/json"}}, "overflow"),
]


class TestInvalid:
    @pytest.mark.parametrize("kwargs", [k for k, _ in INVALID], ids=[i for _, i in INVALID])
    def test_422_with_string_detail_no_echo_and_no_operation_row(self, tmp_path, kwargs):
        with local_client(priced(tmp_path)) as client:
            response = client.post("/api/portfolio/trade", **kwargs)
        detail = response.json()["detail"]
        assert response.status_code == 422
        assert list(response.json()) == ["detail"] and isinstance(detail, str)
        for echoed in ("zzmarker", "not-a-uuid", "hold", "BUY"):
            assert echoed not in detail
        assert counts(tmp_path) == (0, 0)


class TestLockedAndBroken:
    def test_locked_database_gives_503_then_the_same_id_fills_once(self, tmp_path, monkeypatch):
        rid = new_id()
        path = tmp_path / "f.db"
        with local_client(priced(tmp_path)) as client:
            monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)
            before = dump(path)
            holder = connect(path)
            holder.execute("BEGIN IMMEDIATE")
            try:
                started = time.monotonic()
                locked = post(client, request_id=rid)
                assert time.monotonic() - started < 2
            finally:
                holder.execute("ROLLBACK")
                holder.close()
            assert dump(path) == before
            retry = post(client, request_id=rid)
            replay = post(client, request_id=rid)
        assert locked.status_code == 503
        assert locked.json() == {"detail": BUSY_DETAIL}
        assert retry.status_code == 200 and replay.json() == retry.json()
        assert counts(tmp_path) == (1, 1)

    def test_failing_trades_insert_rolls_everything_back(self, tmp_path):
        rid = new_id()
        path = tmp_path / "f.db"
        with local_client(priced(tmp_path), raise_server_exceptions=False) as client:
            execute(path, TRIGGER)
            before = dump(path)
            response = post(client, request_id=rid)
            assert dump(path) == before
            execute(path, "DROP TRIGGER boom")
            retry = post(client, request_id=rid)
        assert response.status_code == 500
        assert response.json() == {"detail": "internal server error"}
        assert retry.status_code == 200
        assert counts(tmp_path) == (1, 1)

    def test_failing_insert_after_a_relist_leaves_the_watchlist_unchanged(self, tmp_path):
        path = tmp_path / "f.db"
        with local_client(priced(tmp_path), raise_server_exceptions=False) as client:
            post(client)
            delete(client, "AAPL")
            execute(path, TRIGGER)
            before = dump(path)
            response = post(client)
            assert dump(path) == before
        assert response.status_code == 500


class TestOrigin:
    def test_foreign_origin_is_403_and_changes_nothing(self, tmp_path):
        with local_client(priced(tmp_path)) as client:
            before = dump(tmp_path / "f.db")
            response = client.post(
                "/api/portfolio/trade", json=order(), headers={"Origin": "http://evil.test"}
            )
            assert dump(tmp_path / "f.db") == before
        assert response.status_code == 403
        assert response.json() == {"detail": "foreign origin"}
