"""The model call: fixed mock rules under LLM_MOCK, otherwise LiteLLM to OpenRouter on Cerebras.

litellm is imported only inside the live call, so mock mode and tests never load it.
"""

from __future__ import annotations

import json
import os

from app.chat.plan import Plan

MODEL = "openrouter/openai/gpt-oss-120b"
EXTRA_BODY = {"provider": {"order": ["cerebras"], "allow_fallbacks": False, "require_parameters": True}}


def _mock(text: str, held: frozenset[str]) -> str:
    """The PLAN 9 mock rules applied to the user message, case-insensitively; buy wins over sell."""
    lowered = text.lower()
    if "buy" in lowered:
        message, actions = "Mock: buying 1 AAPL.", [_aapl("buy")]
    elif "sell" in lowered and "AAPL" in held:
        message, actions = "Mock: selling 1 AAPL.", [_aapl("sell")]
    elif "sell" in lowered:
        message, actions = "Mock: no AAPL position to sell.", []
    else:
        message, actions = "Mock response.", []
    return json.dumps({"message": message, "actions": actions})


def _aapl(side: str) -> dict:
    return {"type": "trade", "ticker": "AAPL", "side": side, "quantity": 1}


async def propose(messages: list[dict], held: frozenset[str]) -> str:
    """Return the model's raw JSON plan for these messages; the last one is the user's."""
    if os.environ.get("LLM_MOCK", "").lower() == "true":
        return _mock(messages[-1]["content"], held)
    os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")
    from litellm import acompletion

    response = await acompletion(
        model=MODEL,
        messages=messages,
        response_format=Plan,
        reasoning_effort="low",
        extra_body=EXTRA_BODY,
        max_tokens=4000,
        timeout=30,
        num_retries=0,
    )
    return response.choices[0].message.content
