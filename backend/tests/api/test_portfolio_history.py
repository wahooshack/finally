"""GET /api/portfolio/history: the last 24 hours of snapshots, nulls kept, ordered by (recorded_at, id)."""

from app.market.clock import iso_ms
from tests.api.test_watchlist import SilentSource, make_app
from tests.client import local_client
from tests.db.test_core import execute
from tests.manual_clock import ManualClock

POINT_KEYS = {"id", "recorded_at", "session_id", "market_mode", "state_version", "total_value", "valuation_status"}


def insert(path, point_id: str, at: float, value: float | None, status: str) -> None:
    execute(
        path,
        "INSERT INTO portfolio_snapshots (id, session_id, market_mode, state_version, total_value, "
        "valuation_status, recorded_at) VALUES (?, 's', 'simulator', 0, ?, ?, ?)",
        (point_id, value, status, iso_ms(at)),
    )


def test_history_shape_and_24h_cutoff(tmp_path):
    clock = ManualClock()
    path = tmp_path / "f.db"
    with local_client(make_app(tmp_path, SilentSource, clock)) as client:
        now = clock()
        insert(path, "old", now - 25 * 3600, 9000.0, "fresh")
        insert(path, "hour", now - 3600, 9500.0, "fresh")
        insert(path, "gap", now + 1, None, "unavailable")
        body = client.get("/api/portfolio/history").json()
    assert {k: body[k] for k in ("metric", "currency", "initial_balance")} == {
        "metric": "total_value",
        "currency": "USD",
        "initial_balance": 10000.0,
    }
    ids = [p["id"] for p in body["points"]]
    assert "old" not in ids
    assert ids[0] == "hour" and ids[-1] == "gap"
    assert all(set(p) == POINT_KEYS for p in body["points"])
    gap = body["points"][-1]
    assert gap["total_value"] is None
    assert gap["valuation_status"] == "unavailable"
    assert gap["recorded_at"] == iso_ms(clock() + 1)


def test_history_tie_order_by_id(tmp_path):
    clock = ManualClock()
    path = tmp_path / "f.db"
    with local_client(make_app(tmp_path, SilentSource, clock)) as client:
        at = clock() - 60
        insert(path, "b", at, 1.0, "fresh")
        insert(path, "a", at, 2.0, "fresh")
        points = client.get("/api/portfolio/history").json()["points"]
    assert [p["id"] for p in points[:2]] == ["a", "b"]
