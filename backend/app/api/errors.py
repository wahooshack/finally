"""JSON error handlers and the JSON 404 for unknown API paths."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]


def error_response(status: int, detail: str, headers: dict | None = None) -> JSONResponse:
    return JSONResponse({"detail": detail}, status_code=status, headers=headers)


def validation_detail(error: dict) -> str:
    """One error as `loc: msg`, never the input, ctx or a client-chosen key."""
    loc = error["loc"][:-1] if error["type"] == "extra_forbidden" else error["loc"]
    return f"{'.'.join(str(part) for part in loc)}: {error['msg']}"


def install_error_handlers(app: FastAPI) -> None:
    """Make every HTTP, validation and unexpected error a JSON object with a string detail."""

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        return error_response(exc.status_code, str(exc.detail), exc.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        return error_response(422, "; ".join(validation_detail(e) for e in exc.errors()))

    @app.exception_handler(sqlite3.OperationalError)
    async def busy_error(_: Request, exc: sqlite3.OperationalError) -> JSONResponse:
        if exc.sqlite_errorcode & 0xFF != sqlite3.SQLITE_BUSY:
            raise exc
        return error_response(503, "database busy, retry with the same request id")

    @app.exception_handler(Exception)
    async def unexpected_error(_: Request, exc: Exception) -> JSONResponse:
        return error_response(500, "internal server error")


def create_not_found_router() -> APIRouter:
    """Answer 404 for any method on /api and below; include it after every real API router."""
    router = APIRouter(include_in_schema=False)

    @router.api_route("/api", methods=METHODS)
    @router.api_route("/api/{path:path}", methods=METHODS)
    async def not_found() -> None:
        raise HTTPException(404, "not found")

    return router
