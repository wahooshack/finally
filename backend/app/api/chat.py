"""Chat routes: send one message (PLAN 9) and read the recent conversation."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import AfterValidator, BaseModel, ConfigDict

from app.chat.journal import read_messages
from app.chat.plan import MAX_MESSAGE
from app.chat.service import run_chat
from app.db.core import read_stream_state
from app.market.service import MarketData

_running: set[asyncio.Task] = set()


def trimmed_message(value: str) -> str:
    """Trim; require 1 to 4,000 characters (code points)."""
    text = value.strip()
    if not 1 <= len(text) <= MAX_MESSAGE:
        raise ValueError(f"must be 1 to {MAX_MESSAGE} characters after trimming")
    return text


class ChatRequest(BaseModel):
    """POST /api/chat body."""

    model_config = ConfigDict(extra="forbid")

    request_id: UUID
    message: Annotated[str, AfterValidator(trimmed_message)]


def create_chat_router(market: MarketData, db_path: Path) -> APIRouter:
    """Create the chat router bound to the market and database path."""
    router = APIRouter(prefix="/api", tags=["chat"])

    @router.post("/chat")
    async def post_chat(body: ChatRequest) -> JSONResponse:
        """Run the request in its own task, so a client disconnect never cancels it."""
        task = asyncio.create_task(run_chat(db_path, market, str(body.request_id), body.message))
        _running.add(task)
        task.add_done_callback(_running.discard)
        status, response = await asyncio.shield(task)
        return JSONResponse(response, status_code=status)

    @router.get("/chat")
    def get_chat() -> dict:
        """The latest 50 messages, oldest first."""
        return {"chat_revision": read_stream_state(db_path)["chat_revision"], "messages": read_messages(db_path)}

    return router
