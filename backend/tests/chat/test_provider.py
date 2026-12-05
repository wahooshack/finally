"""The provider: mock rules (PLAN 9) and the exact live call, with litellm patched out."""

import json
import subprocess
import sys
from types import SimpleNamespace

import pytest

from app.chat import provider
from app.chat.plan import Plan, parse_plan

BUY = {"type": "trade", "ticker": "AAPL", "side": "buy", "quantity": 1}
SELL = {"type": "trade", "ticker": "AAPL", "side": "sell", "quantity": 1}


def ask(text):
    return [{"role": "system", "content": "s"}, {"role": "user", "content": text}]


@pytest.mark.parametrize(
    ("text", "held", "message", "actions"),
    [
        ("Please BUY something", frozenset(), "Mock: buying 1 AAPL.", [BUY]),
        ("buy and sell", frozenset({"AAPL"}), "Mock: buying 1 AAPL.", [BUY]),
        ("sell", frozenset({"AAPL"}), "Mock: selling 1 AAPL.", [SELL]),
        ("sell", frozenset(), "Mock: no AAPL position to sell.", []),
        ("hello", frozenset(), "Mock response.", []),
    ],
)
async def test_mock_rules(monkeypatch, text, held, message, actions):
    monkeypatch.setenv("LLM_MOCK", "true")
    raw = await provider.propose(ask(text), held)
    assert json.loads(raw) == {"message": message, "actions": actions}
    parse_plan(raw)


def fake_litellm(monkeypatch, result):
    """Install a fake litellm module whose acompletion records kwargs and returns or raises result."""
    calls = []

    async def acompletion(**kwargs):
        calls.append(kwargs)
        if isinstance(result, BaseException):
            raise result
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=result))])

    monkeypatch.setitem(sys.modules, "litellm", SimpleNamespace(acompletion=acompletion))
    monkeypatch.setenv("LLM_MOCK", "false")
    return calls


async def test_live_call_arguments(monkeypatch):
    calls = fake_litellm(monkeypatch, '{"message":"x","actions":[]}')
    messages = ask("hi")
    assert await provider.propose(messages, frozenset()) == '{"message":"x","actions":[]}'
    (kwargs,) = calls
    assert kwargs["model"] == "openrouter/openai/gpt-oss-120b"
    assert kwargs["messages"] == messages
    assert kwargs["max_tokens"] == 4000
    assert kwargs["timeout"] == 30
    assert kwargs["num_retries"] == 0
    assert kwargs["reasoning_effort"] == "low"
    assert kwargs["extra_body"]["provider"] == {
        "order": ["cerebras"], "allow_fallbacks": False, "require_parameters": True,
    }
    assert kwargs["response_format"] is Plan


async def test_live_call_error_propagates(monkeypatch):
    fake_litellm(monkeypatch, TimeoutError("deadline"))
    with pytest.raises(TimeoutError):
        await provider.propose(ask("hi"), frozenset())


def test_import_is_lazy():
    code = "import sys, app.chat.provider; print('litellm' in sys.modules)"
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=True)
    assert out.stdout.strip() == "False"
