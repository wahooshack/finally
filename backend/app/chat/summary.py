"""Completion text built from what actually happened, never from the model's claims (PLAN 9)."""

from __future__ import annotations

FAILED_TEXT = "I couldn't process that request. No actions were executed."
VERBS = {"watchlist_add": "Add", "watchlist_remove": "Remove"}


def _quantity(value: float) -> str:
    return f"{value:.8f}".rstrip("0").rstrip(".")


def _verb(action: dict) -> str:
    return action["side"].capitalize() if action["type"] == "trade" else VERBS[action["type"]]


def _executed(action: dict) -> str:
    ticker, result = action["ticker"], action["result"]
    if action["type"] == "trade":
        done = "Bought" if action["side"] == "buy" else "Sold"
        return f"{done} {_quantity(action['quantity'])} {ticker} at ${result['price']:,.2f}."
    if action["type"] == "watchlist_remove":
        return f"Removed {ticker} from the watchlist."
    if result["status"] == "unchanged":
        return f"{ticker} was already on the watchlist."
    return f"Added {ticker} to the watchlist."


def action_sentence(action: dict) -> str:
    """One sentence for one recorded action outcome."""
    if action["status"] == "executed":
        return _executed(action)
    if action["status"] == "rejected":
        return f"{_verb(action)} {action['ticker']} rejected: {action['error']['detail']}"
    return f"{_verb(action)} {action['ticker']} {action['status']}."


def completion_text(model_message: str, actions: list[dict]) -> str:
    """The model's message for analysis only; otherwise the outcome sentences."""
    return " ".join(map(action_sentence, actions)) if actions else model_message


def final_status(actions: list[dict]) -> str:
    """completed when every action executed (or none were proposed), failed when none did, else partial."""
    executed = sum(a["status"] == "executed" for a in actions)
    if executed == len(actions):
        return "completed"
    return "failed" if executed == 0 else "partial"
