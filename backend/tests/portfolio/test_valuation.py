"""value_portfolio against the case table shared with the frontend valuation test."""

import json
from pathlib import Path
from types import MappingProxyType

import pytest

from app.market.cache import CacheSnapshot
from app.market.models import PriceUpdate
from app.market.quotes import quote_fields
from app.portfolio.valuation import value_portfolio

T = 1_800_000_000.0
TOLERANCE = 1e-8  # PLAN 8: absolute test tolerance for USD values
CASES = json.loads((Path(__file__).parent / "valuation_cases.json").read_text(encoding="utf-8"))


def snapshot(quotes: dict) -> CacheSnapshot:
    """A snapshot at T; a stale quote was received 61 s before it."""
    updates = {}
    for ticker, q in quotes.items():
        at = T if q["status"] == "fresh" else T - 61
        updates[ticker] = PriceUpdate(ticker, q["price"], q["price"], at, at)
    baselines = {t: u.price for t, u in updates.items()}
    return CacheSnapshot(T, len(updates), "session", MappingProxyType(updates), MappingProxyType(baselines))


def number_matches(actual, expected) -> bool:
    if expected is None:
        return actual is None
    return actual == pytest.approx(expected, rel=0, abs=TOLERANCE)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_case(case):
    snap = snapshot(case["quotes"])
    rows = [(p["ticker"], p["quantity"], p["avg_cost"]) for p in case["positions"]]
    result = value_portfolio(case["cash"], rows, snap)
    expected = case["expected"]

    assert set(result) == {"cash_balance", "total_value", "profit", "valuation_status", "positions"}
    assert result["cash_balance"] == case["cash"]
    assert result["valuation_status"] == expected["valuation_status"]
    assert number_matches(result["total_value"], expected["total_value"])
    assert number_matches(result["profit"], expected["profit"])
    assert [p["ticker"] for p in result["positions"]] == [p["ticker"] for p in expected["positions"]]
    for got, want in zip(result["positions"], expected["positions"], strict=True):
        for key in ("current_price", "market_value", "unrealized_pnl", "pnl_percent"):
            assert number_matches(got[key], want[key]), (want["ticker"], key)
        assert got["quote"] == quote_fields(snap, want["ticker"])
    json.dumps(result, allow_nan=False)


def test_cash_and_market_values_share_one_stable_sum():
    """PLAN 8 stable summation (audit F-5): cash joins the fsum, so 0.3 + 0.1 + 0.2 is exactly 0.6."""
    snap = snapshot({"AAPL": {"price": 0.1, "status": "fresh"}, "MSFT": {"price": 0.2, "status": "fresh"}})
    result = value_portfolio(0.3, [("AAPL", 1.0, 0.1), ("MSFT", 1.0, 0.2)], snap)
    assert result["total_value"] == 0.6
    assert result["profit"] == 0.6 - 10000.0


def test_position_rows_carry_their_cost_basis():
    snap = snapshot({"AAPL": {"price": 200.0, "status": "fresh"}})
    result = value_portfolio(0.0, [("AAPL", 2.0, 150.0)], snap)
    position = result["positions"][0]
    assert (position["quantity"], position["avg_cost"]) == (2.0, 150.0)
