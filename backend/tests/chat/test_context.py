"""Prompt context: bounded history and the system message built from live state."""

from types import SimpleNamespace

from app.chat.context import HISTORY_LIMIT_CHARS, build_messages, history_messages
from app.db.core import init_db
from app.market.cache import PriceCache
from tests.manual_clock import ManualClock


def row(sequence, role, request_id, content="x", actions=None):
    return {
        "id": f"m{sequence}", "sequence": sequence, "request_id": request_id, "role": role,
        "content": content, "status": None if role == "user" else "completed",
        "actions": actions if role == "assistant" else None, "created_at": "2026-12-04T00:00:00.000Z",
    }


def pairs(count, size=1):
    rows = []
    for i in range(count):
        rows.append(row(2 * i + 1, "user", f"r{i}", "u" * size))
        rows.append(row(2 * i + 2, "assistant", f"r{i}", "a" * size, []))
    return rows


def test_history_keeps_last_20():
    assert len(history_messages(pairs(15))) == 20


def test_history_cap_drops_oldest_pairs():
    out = history_messages(pairs(3, size=7500))
    assert len(out) == 4
    assert out[0]["role"] == "user"
    assert sum(len(m["content"]) for m in out) <= HISTORY_LIMIT_CHARS


def test_history_never_starts_with_a_lone_assistant():
    rows = pairs(11)
    out = history_messages(rows)
    assert out[0]["role"] == "user"


def test_assistant_outcomes_included():
    actions = [{"action_id": "a0", "type": "trade", "ticker": "AAPL", "status": "rejected",
                "result": None, "error": {"code": "insufficient_cash", "detail": "no"}}]
    out = history_messages([row(1, "user", "r"), row(2, "assistant", "r", "Done.", actions)])
    assert out[1] == {"role": "assistant", "content": out[1]["content"]}
    assert "rejected" in out[1]["content"]
    assert "insufficient_cash" in out[1]["content"]


def test_build_messages_shape(tmp_path):
    path = tmp_path / "f.db"
    init_db(path, 1_763_305_200_000)
    cache = PriceCache(ManualClock())
    cache.update("AAPL", 100.0)
    market = SimpleNamespace(snapshot=cache.snapshot)
    messages, held = build_messages(path, market, [], "hi")
    assert messages[0]["role"] == "system"
    assert "FinAlly" in messages[0]["content"]
    assert "AAPL" in messages[0]["content"]
    assert messages[-1] == {"role": "user", "content": "hi"}
    assert held == frozenset()
