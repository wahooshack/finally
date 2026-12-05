"""SQLite connection, idempotent schema and seed, and the Phase 1 reads."""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path

from app.market.clock import iso_from_ms

DEFAULT_TICKERS = ("AAPL", "GOOGL", "MSFT", "AMZN", "TSLA", "NVDA", "META", "JPM", "V", "NFLX")

SCHEMA = (Path(__file__).parent / "schema.sql").read_text(encoding="utf-8")
PROJECT_ROOT = Path(__file__).resolve().parents[3]
BUSY_TIMEOUT_S = 5


def default_db_path() -> Path:
    """Return DB_PATH when set and non-empty, else db/finally.db under the project root."""
    env = os.environ.get("DB_PATH", "").strip()
    return Path(env) if env else PROJECT_ROOT / "db" / "finally.db"


def connect(path: Path) -> sqlite3.Connection:
    """Open a connection with manual transaction control, foreign keys and the busy timeout."""
    con = sqlite3.connect(path, timeout=BUSY_TIMEOUT_S, autocommit=True)
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA synchronous = NORMAL")
    return con


def init_db(path: Path, now_ms: int) -> None:
    """Create the schema and seed the default profile and watchlist if the profile is missing."""
    path.parent.mkdir(parents=True, exist_ok=True)
    con = connect(path)
    try:
        con.execute("PRAGMA journal_mode = WAL")
        con.executescript(SCHEMA)
        con.execute("BEGIN IMMEDIATE")
        if con.execute("SELECT 1 FROM users_profile WHERE user_id = 'default'").fetchone() is None:
            con.execute(
                "INSERT INTO users_profile (user_id, created_at) VALUES ('default', ?)",
                (iso_from_ms(now_ms),),
            )
            con.executemany(
                "INSERT INTO watchlist (user_id, ticker, added_at) VALUES ('default', ?, ?)",
                [(t, iso_from_ms(now_ms + i)) for i, t in enumerate(DEFAULT_TICKERS)],
            )
        con.execute("COMMIT")
    finally:
        con.close()


def read_watchlist(path: Path) -> tuple[int, list[tuple[str, str]]]:
    """Return (state_version, [(ticker, added_at)]) from one snapshot, ordered by added_at."""
    con = connect(path)
    try:
        con.execute("BEGIN")
        version = con.execute(
            "SELECT state_version FROM users_profile WHERE user_id = 'default'"
        ).fetchone()[0]
        rows = con.execute(
            "SELECT ticker, added_at FROM watchlist WHERE user_id = 'default' "
            "ORDER BY added_at, ticker"
        ).fetchall()
        con.execute("COMMIT")
        return version, rows
    finally:
        con.close()


def read_portfolio(path: Path) -> tuple[int, float, list[tuple[str, float, float]]]:
    """Return (state_version, cash_balance, [(ticker, quantity, avg_cost)]) from one snapshot."""
    con = connect(path)
    try:
        con.execute("BEGIN")
        version, cash = con.execute(
            "SELECT state_version, cash_balance FROM users_profile WHERE user_id = 'default'"
        ).fetchone()
        rows = con.execute(
            "SELECT ticker, quantity, avg_cost FROM positions WHERE user_id = 'default' "
            "ORDER BY ticker"
        ).fetchall()
        con.execute("COMMIT")
        return version, cash, rows
    finally:
        con.close()


def read_stream_state(path: Path) -> dict:
    """Return the committed state_version and chat_revision for the feed_status event."""
    con = connect(path)
    try:
        version, revision = con.execute(
            "SELECT state_version, chat_revision FROM users_profile WHERE user_id = 'default'"
        ).fetchone()
        return {"state_version": version, "chat_revision": revision}
    finally:
        con.close()


def read_tracked_tickers(path: Path) -> set[str]:
    """Return the watchlist tickers united with the tickers of held positions."""
    con = connect(path)
    try:
        rows = con.execute(
            "SELECT ticker FROM watchlist WHERE user_id = 'default' "
            "UNION SELECT ticker FROM positions WHERE user_id = 'default'"
        ).fetchall()
        return {ticker for (ticker,) in rows}
    finally:
        con.close()


HISTORY_COLUMNS = ("id", "recorded_at", "session_id", "market_mode", "state_version", "total_value", "valuation_status")
TRADE_COLUMNS = ("id", "ticker", "side", "quantity", "price", "executed_at", "quoted_at", "fetched_at")


def read_history(path: Path, cutoff_iso: str) -> list[dict]:
    """Snapshots recorded at or after the cutoff, ordered by (recorded_at, id)."""
    con = connect(path)
    try:
        rows = con.execute(
            f"SELECT {', '.join(HISTORY_COLUMNS)} FROM portfolio_snapshots "
            "WHERE user_id = 'default' AND recorded_at >= ? ORDER BY recorded_at, id",
            (cutoff_iso,),
        ).fetchall()
        return [dict(zip(HISTORY_COLUMNS, row, strict=True)) for row in rows]
    finally:
        con.close()


def read_trades(path: Path, limit: int = 50) -> tuple[int, list[dict]]:
    """(state_version, the latest trades newest first by (executed_at, id)) from one read snapshot."""
    con = connect(path)
    try:
        con.execute("BEGIN")
        (version,) = con.execute(
            "SELECT state_version FROM users_profile WHERE user_id = 'default'"
        ).fetchone()
        rows = con.execute(
            f"SELECT {', '.join(TRADE_COLUMNS)} FROM trades WHERE user_id = 'default' "
            "ORDER BY executed_at DESC, id DESC LIMIT ?",
            (limit,),
        ).fetchall()
        con.execute("COMMIT")
    finally:
        con.close()
    return version, [dict(zip(TRADE_COLUMNS, row, strict=True)) for row in rows]
