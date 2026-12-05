"""Snapshot recorder: startup, every 30 s, and the first fully priced valuation."""

import asyncio
import sqlite3

import pytest

from app.db.core import connect, init_db
from app.market import PriceCache
from app.market.service import MarketData
from app.portfolio.snapshots import INTERVAL_S, Snapshots
from tests.api.test_watchlist import SilentSource
from tests.manual_clock import ManualClock


async def _no_tracked() -> set[str]:
    return set()


@pytest.fixture
def setup(tmp_path):
    clock = ManualClock()
    path = tmp_path / "f.db"
    init_db(path, int(clock() * 1000))
    cache = PriceCache(clock)
    market = MarketData(cache, SilentSource(cache), _no_tracked)
    return path, clock, cache, Snapshots(path, market)


def hold(path, ticker: str, quantity: float, avg_cost: float) -> None:
    con = connect(path)
    con.execute(
        "INSERT INTO positions (ticker, quantity, avg_cost, updated_at) VALUES (?, ?, ?, ?)",
        (ticker, quantity, avg_cost, "2026-11-16T15:00:00.000Z"),
    )
    con.close()


def rows(path) -> list[sqlite3.Row]:
    con = connect(path)
    con.row_factory = sqlite3.Row
    try:
        return con.execute("SELECT * FROM portfolio_snapshots ORDER BY recorded_at, id").fetchall()
    finally:
        con.close()


def test_startup_snapshot_null_then_first_priced(setup):
    path, clock, cache, snaps = setup
    hold(path, "AAPL", 1.0, 90.0)
    assert snaps.tick() is True
    first = rows(path)[0]
    assert first["total_value"] is None
    assert first["valuation_status"] == "unavailable"

    clock.advance(1)
    cache.update("AAPL", 100.0)
    assert snaps.tick() is True
    second = rows(path)[1]
    assert second["valuation_status"] == "fresh"
    assert second["total_value"] == 10000.0 + 100.0
    assert snaps.tick() is False
    assert len(rows(path)) == 2


def test_every_30_seconds(setup):
    path, clock, _, snaps = setup
    assert snaps.tick() is True
    clock.advance(INTERVAL_S - 1)
    assert snaps.tick() is False
    clock.advance(1)
    assert snaps.tick() is True
    assert len(rows(path)) == 2


def test_first_priced_once_per_session(setup):
    path, clock, cache, snaps = setup
    hold(path, "AAPL", 1.0, 90.0)
    cache.update("AAPL", 100.0)
    assert snaps.tick() is True
    clock.advance(25)
    assert snaps.tick() is False
    clock.advance(4)
    cache.update("AAPL", 101.0)
    assert snaps.tick() is False
    assert len(rows(path)) == 1


def test_stale_then_fresh_gives_no_extra_record(setup):
    path, clock, cache, snaps = setup
    hold(path, "AAPL", 1.0, 90.0)
    cache.update("AAPL", 100.0)
    assert snaps.tick() is True
    clock.advance(INTERVAL_S)
    assert snaps.tick() is True
    clock.advance(INTERVAL_S + 5)
    assert snaps.tick() is True
    assert rows(path)[-1]["valuation_status"] == "stale"
    cache.update("AAPL", 102.0)
    assert snaps.tick() is False
    assert len(rows(path)) == 3


def test_cash_only_startup_is_fresh(setup):
    path, _, cache, snaps = setup
    record = snaps.record()
    assert record["valuation_status"] == "fresh"
    assert record["total_value"] == 10000.0
    row = rows(path)[0]
    assert row["session_id"] == cache.snapshot().session_id
    assert row["market_mode"] == "simulator"
    assert row["state_version"] == 0
    assert row["recorded_at"] == "2025-11-16T15:00:00.000Z"



async def test_run_survives_a_failing_tick(setup, monkeypatch):
    calls = []

    def tick():
        calls.append(1)
        if len(calls) == 1:
            raise sqlite3.OperationalError("database is locked")
        raise asyncio.CancelledError  # the second tick ends the loop the way a lifespan cancel would

    monkeypatch.setattr(setup[3], "tick", tick)
    with pytest.raises(asyncio.CancelledError):
        await setup[3].run()
    assert len(calls) == 2
