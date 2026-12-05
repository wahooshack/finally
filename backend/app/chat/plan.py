"""The structured plan the model returns (PLAN 9), and the bounds applied after parsing.

The schema stays a plain union with Literal tags, so it is emitted as anyOf, which Cerebras strict
mode accepts; length, pattern and range limits live in parse_plan, not in the wire schema.
"""

from __future__ import annotations

import math
from typing import Literal

from pydantic import BaseModel, ConfigDict, ValidationError

from app.api.fields import normalize_ticker

MAX_ACTIONS = 10
MAX_MESSAGE = 4000
MAX_QUANTITY = 1e12


class Trade(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["trade"]
    ticker: str
    side: Literal["buy", "sell"]
    quantity: float


class WatchlistAdd(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["watchlist_add"]
    ticker: str


class WatchlistRemove(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal["watchlist_remove"]
    ticker: str


Action = Trade | WatchlistAdd | WatchlistRemove


class Plan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str
    actions: list[Action]


class InvalidPlanError(Exception):
    """The model's output is not a usable plan; nothing may execute."""


def _bounded(action: Action) -> Action:
    """Return the action with its ticker normalized, or raise when a bound is broken."""
    if isinstance(action, Trade) and not (math.isfinite(action.quantity) and 0 < action.quantity <= MAX_QUANTITY):
        raise InvalidPlanError(f"quantity out of range: {action.quantity}")
    return action.model_copy(update={"ticker": normalize_ticker(action.ticker)})


def parse_plan(raw: str) -> Plan:
    """Parse and bound the model output; any failure raises InvalidPlanError."""
    try:
        plan = Plan.model_validate_json(raw, strict=True)
        if len(plan.actions) > MAX_ACTIONS:
            raise InvalidPlanError(f"{len(plan.actions)} actions")
        if len(plan.message) > MAX_MESSAGE:
            raise InvalidPlanError("message too long")
        return plan.model_copy(update={"actions": [_bounded(a) for a in plan.actions]})
    except (ValidationError, ValueError) as error:
        raise InvalidPlanError(str(error)) from error
