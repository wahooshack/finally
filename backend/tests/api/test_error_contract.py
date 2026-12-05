"""PLAT-04: every error on every route is JSON with exactly one string key, detail."""

import uuid

import pytest

from app.db import core
from app.db.core import connect
from tests.api.test_watchlist import PublishOnceSource, SilentSource, make_app
from tests.client import local_client

JSON = {"content-type": "application/json"}
NOT_FOUND = {"detail": "not found"}


def new_id():
    return str(uuid.uuid4())


def trade_body(**changes):
    return {"request_id": new_id(), "ticker": "AAPL", "side": "buy", "quantity": 1, **changes}


def assert_error(response, status):
    """The status, a JSON content type and a body whose only key is a string detail."""
    assert response.status_code == status
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert list(body) == ["detail"]
    assert isinstance(body["detail"], str)


@pytest.mark.parametrize("method", ["GET", "POST", "DELETE"])
@pytest.mark.parametrize("path", ["/api/nope", "/api/portfolio/nope", "/api/watchlist/AAPL/extra"])
def test_unknown_api_path_is_404(tmp_path, method, path):
    with local_client(make_app(tmp_path, SilentSource)) as client:
        response = client.request(method, path)
    assert_error(response, 404)
    assert response.json() == NOT_FOUND


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/api/portfolio/trade"),
        ("DELETE", "/api/portfolio"),
        ("POST", "/api/health"),
        ("PUT", "/api/watchlist"),
    ],
)
def test_wrong_method_on_a_real_path_is_404_not_405(tmp_path, method, path):
    with local_client(make_app(tmp_path, SilentSource)) as client:
        response = client.request(method, path)
    assert_error(response, 404)
    assert response.json() == NOT_FOUND


@pytest.mark.parametrize(
    ("path", "kwargs"),
    [
        ("/api/watchlist", {"content": b'{"request_id": ', "headers": JSON}),
        ("/api/watchlist", {"json": {"request_id": new_id(), "ticker": 5}}),
        ("/api/portfolio/trade", {"content": b'{"request_id": ', "headers": JSON}),
        (
            "/api/portfolio/trade",
            {
                "content": ('{"request_id": "%s", "ticker": "AAPL", "side": "buy", "quantity": NaN}' % new_id()),
                "headers": JSON,
            },
        ),
        ("/api/portfolio/trade", {"json": trade_body(quantity="1")}),
    ],
    ids=["watchlist-malformed", "watchlist-ticker-type", "trade-malformed", "trade-nan", "trade-string-quantity"],
)
def test_malformed_input_is_422(tmp_path, path, kwargs):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        response = client.post(path, **kwargs)
    assert_error(response, 422)


def test_business_rejection_on_the_trade_route_is_400(tmp_path):
    with local_client(make_app(tmp_path, SilentSource)) as client:
        response = client.post("/api/portfolio/trade", json=trade_body())
    assert_error(response, 400)


def test_absent_watchlist_entry_is_404(tmp_path):
    with local_client(make_app(tmp_path, SilentSource)) as client:
        response = client.delete("/api/watchlist/PYPL", params={"request_id": new_id()})
    assert_error(response, 404)


def send_trade(client, request_id, quantity):
    return client.post("/api/portfolio/trade", json=trade_body(request_id=request_id, quantity=quantity))


def send_add(client, request_id, ticker):
    return client.post("/api/watchlist", json={"request_id": request_id, "ticker": ticker})


def send_remove(client, request_id, ticker):
    return client.delete(f"/api/watchlist/{ticker}", params={"request_id": request_id})


@pytest.mark.parametrize(
    ("send", "first", "second"),
    [(send_trade, 1, 2), (send_add, "PYPL", "ZZZ"), (send_remove, "AAPL", "MSFT")],
    ids=["trade", "watchlist-add", "watchlist-remove"],
)
def test_reused_request_id_with_another_payload_is_409(tmp_path, send, first, second):
    rid = new_id()
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        assert send(client, rid, first).status_code == 200
        response = send(client, rid, second)
    assert_error(response, 409)


@pytest.mark.parametrize(
    "send, value",
    [(send_trade, 1), (send_add, "PYPL"), (send_remove, "AAPL")],
    ids=["trade", "watchlist-add", "watchlist-remove"],
)
def test_locked_database_is_503_on_each_mutating_route(tmp_path, monkeypatch, send, value):
    with local_client(make_app(tmp_path, PublishOnceSource)) as client:
        monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)
        holder = connect(tmp_path / "f.db")
        holder.execute("BEGIN IMMEDIATE")
        try:
            response = send(client, new_id(), value)
        finally:
            holder.execute("ROLLBACK")
            holder.close()
    assert_error(response, 503)
