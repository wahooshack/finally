"""The structured plan: schema shape, normalization and the bounds that reject a whole plan."""

import json

import pytest

from app.chat.plan import InvalidPlanError, Plan, parse_plan

EXAMPLE = {
    "message": "I propose selling AAPL before buying MSFT.",
    "actions": [
        {"type": "trade", "ticker": "AAPL", "side": "sell", "quantity": 1},
        {"type": "watchlist_add", "ticker": "MSFT"},
        {"type": "trade", "ticker": "MSFT", "side": "buy", "quantity": 1},
        {"type": "watchlist_remove", "ticker": "NFLX"},
    ],
}


def plan_with(action):
    return json.dumps({"message": "m", "actions": [action]})


def test_valid_plan_round_trip():
    plan = parse_plan(json.dumps(EXAMPLE))
    assert [a.type for a in plan.actions] == ["trade", "watchlist_add", "trade", "watchlist_remove"]
    assert plan.actions[0].quantity == 1.0


def test_lowercase_ticker_normalized():
    plan = parse_plan(plan_with({"type": "watchlist_add", "ticker": "msft"}))
    assert plan.actions[0].ticker == "MSFT"


def trade(quantity):
    return {"type": "trade", "ticker": "AAPL", "side": "buy", "quantity": quantity}


@pytest.mark.parametrize(
    "raw",
    [
        plan_with(trade("1")),
        plan_with(trade(0)),
        plan_with(trade(-1)),
        plan_with(trade(True)),
        plan_with(trade(1e13)),
        plan_with({"type": "watchlist_add", "ticker": "..."}),
        json.dumps({"message": "m", "actions": [trade(1)] * 11}),
        plan_with({**trade(1), "note": "x"}),
        plan_with({"type": "limit_order", "ticker": "AAPL"}),
        json.dumps({"message": "m"}),
        json.dumps({"message": "x" * 4001, "actions": []}),
        "not json",
    ],
    ids=[
        "string-qty", "zero-qty", "negative-qty", "bool-qty", "huge-qty", "dots-ticker",
        "eleven-actions", "extra-key", "unknown-type", "missing-actions", "long-message", "not-json",
    ],
)
def test_invalid_plans_raise(raw):
    with pytest.raises(InvalidPlanError):
        parse_plan(raw)


def test_schema_is_anyof():
    schema = json.dumps(Plan.model_json_schema())
    assert "oneOf" not in schema
    assert "anyOf" in schema
