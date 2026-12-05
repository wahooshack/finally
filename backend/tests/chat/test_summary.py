"""Completion text from recorded outcomes, and the final request status."""

import pytest

from app.chat.summary import action_sentence, completion_text, final_status


def trade(side, status, quantity=1.0, price=190.5, detail=None):
    return {
        "action_id": "a0", "type": "trade", "ticker": "AAPL", "side": side, "quantity": quantity,
        "status": status,
        "result": {"trade_id": "t", "price": price, "state_version": 1} if status == "executed" else None,
        "error": {"code": "insufficient_cash", "detail": detail} if status == "rejected" else None,
    }


def watch(kind, status, result_status=None, detail=None):
    return {
        "action_id": "a1", "type": kind, "ticker": "AMD", "status": status,
        "result": {"status": result_status, "state_version": 2} if status == "executed" else None,
        "error": {"code": "watchlist_not_found", "detail": detail} if status == "rejected" else None,
    }


@pytest.mark.parametrize(
    ("action", "sentence"),
    [
        (trade("buy", "executed"), "Bought 1 AAPL at $190.50."),
        (trade("sell", "executed", quantity=0.12345678, price=1234.5), "Sold 0.12345678 AAPL at $1,234.50."),
        (trade("buy", "rejected", detail="Not enough cash."), "Buy AAPL rejected: Not enough cash."),
        (trade("sell", "skipped"), "Sell AAPL skipped."),
        (watch("watchlist_add", "executed", "added"), "Added AMD to the watchlist."),
        (watch("watchlist_add", "executed", "unchanged"), "AMD was already on the watchlist."),
        (watch("watchlist_remove", "executed", "removed"), "Removed AMD from the watchlist."),
        (watch("watchlist_remove", "rejected", detail="AMD is not on the watchlist."),
         "Remove AMD rejected: AMD is not on the watchlist."),
        (watch("watchlist_add", "skipped"), "Add AMD skipped."),
    ],
)
def test_action_sentence(action, sentence):
    assert action_sentence(action) == sentence


def test_completion_text_uses_model_message_only_without_actions():
    assert completion_text("Looks diversified.", []) == "Looks diversified."
    executed = trade("buy", "executed")
    assert completion_text("I bought it!", [executed, watch("watchlist_add", "skipped")]) == (
        "Bought 1 AAPL at $190.50. Add AMD skipped."
    )


@pytest.mark.parametrize(
    ("statuses", "expected"),
    [
        ([], "completed"),
        (["executed", "executed"], "completed"),
        (["executed", "rejected"], "partial"),
        (["executed", "skipped"], "partial"),
        (["rejected", "skipped"], "failed"),
    ],
)
def test_final_status(statuses, expected):
    assert final_status([{"status": s} for s in statuses]) == expected
