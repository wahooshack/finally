# LLM Provider Spike

**Date:** 2026-12-03
**Outcome:** passed; the Phase 5 design stands, plus an explicit `max_tokens`.

## Setup

- Scratch project outside the repo, `litellm==1.110.2`.
- `acompletion` with `response_format` set to a Pydantic `Plan` model.
- Model `openrouter/openai/gpt-oss-120b`.
- `extra_body` provider routing `{"order": ["cerebras"], "allow_fallbacks": false, "require_parameters": true}`.
- `reasoning_effort="low"`, `timeout=30`, `num_retries=0`, `LITELLM_LOCAL_MODEL_COST_MAP=True`.

## Results

- The strict `json_schema` with an `anyOf` union of three action models (`Literal` type tag, `extra="forbid"`) was accepted, and both replies validated with `Plan.model_validate_json`.
- OpenRouter reported provider Cerebras, with latency 0.89 s and 0.28 s.
- The prompt "Sell 1 AAPL, add NVDA to my watchlist, then buy 2 NVDA, and remove MSFT" returned exactly 4 actions in that order.
- An analysis prompt returned `actions: []` with a message.
- The action reply's message claimed "Executed requested trades and watchlist updates." before anything ran.
- Without `max_tokens`, OpenRouter returned 402 "requested up to 40960 tokens, but can only afford 32111". `max_tokens=4000` worked.

## Consequences for Phase 5

- C5 settled: keep the plain `anyOf` union with `Literal` tags and `extra="forbid"`, with bounds in validators.
- C2 pinned to `litellm==1.110.2`.
- Pass `max_tokens` on every chat call (PLAN 9 step 3).
- The false execution claim confirms PLAN 9's rule to discard the model message when actions were proposed.
- Keep the routing settings above.
