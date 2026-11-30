"""Tests for database init, seed and reads."""

import re
import sqlite3
import time

import pytest

from app.db.core import (
    DEFAULT_TICKERS,
    PROJECT_ROOT,
    connect,
    default_db_path,
    init_db,
    read_stream_state,
    read_tracked_tickers,
    read_watchlist,
)

TABLES = {
    "users_profile",
    "watchlist",
    "positions",
    "trades",
    "portfolio_snapshots",
    "chat_messages",
    "operation_requests",
}
MS_FORMAT = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")
NOW_MS = 1_795_000_000_000


@pytest.fixture
def db(tmp_path):
    """Path of a database file inside a folder that does not exist yet."""
    return tmp_path / "nested" / "finally.db"


def dump(path):
    """Full SQL dump of the database, for before and after comparison."""
    con = connect(path)
    try:
        return list(con.iterdump())
    finally:
        con.close()


def execute(path, sql, params=()):
    """Run one statement on a fresh connection."""
    con = connect(path)
    try:
        return con.execute(sql, params).fetchall()
    finally:
        con.close()


class TestInitDb:
    """init_db on an empty path and on repeat starts."""

    def test_creates_folder_tables_and_wal(self, db):
        """An empty path gets its folder, the seven PLAN 7 tables and WAL mode."""
        init_db(db, NOW_MS)
        names = execute(db, "SELECT name FROM sqlite_master WHERE type = 'table'")
        assert {n for (n,) in names} == TABLES
        assert execute(db, "PRAGMA journal_mode") == [("wal",)]

    def test_seeds_profile_and_watchlist(self, db):
        """One default profile with 10000 cash and versions at 0, and ten watchlist rows."""
        init_db(db, NOW_MS)
        profile = execute(
            db, "SELECT user_id, cash_balance, state_version, chat_revision FROM users_profile"
        )
        assert profile == [("default", 10000.0, 0, 0)]
        assert len(execute(db, "SELECT 1 FROM watchlist")) == 10

    @pytest.mark.parametrize("now_ms", [NOW_MS, NOW_MS + 999, NOW_MS + 1_000_995, 999])
    def test_watchlist_order_and_timestamps(self, db, now_ms):
        """Tickers come back in PLAN order with strictly increasing millisecond timestamps."""
        init_db(db, now_ms)
        _, rows = read_watchlist(db)
        assert [t for t, _ in rows] == list(DEFAULT_TICKERS)
        stamps = [a for _, a in rows]
        assert all(MS_FORMAT.match(s) for s in stamps)
        assert stamps == sorted(set(stamps))

    def test_second_init_changes_nothing(self, db):
        """A repeat start with a later clock leaves every row unchanged."""
        init_db(db, NOW_MS)
        before = dump(db)
        init_db(db, NOW_MS + 60_000)
        assert dump(db) == before

    def test_emptied_watchlist_is_not_reseeded(self, db):
        """Seeding depends only on the missing profile row."""
        init_db(db, NOW_MS)
        execute(db, "DELETE FROM watchlist")
        init_db(db, NOW_MS + 60_000)
        assert execute(db, "SELECT 1 FROM watchlist") == []


class TestReads:
    """read_watchlist and read_tracked_tickers."""

    def test_tracked_is_union_without_duplicates(self, db):
        """A watched and held ticker appears once; a held-only ticker appears."""
        init_db(db, NOW_MS)
        for ticker in ("AAPL", "ZZZ"):
            execute(
                db,
                "INSERT INTO positions (ticker, quantity, avg_cost, updated_at) "
                "VALUES (?, 1, 1, 'x')",
                (ticker,),
            )
        tracked = read_tracked_tickers(db)
        assert tracked == set(DEFAULT_TICKERS) | {"ZZZ"}

    def test_read_is_not_blocked_by_an_open_writer(self, db):
        """A reader sees committed values at once while another connection holds the write lock."""
        init_db(db, NOW_MS)
        writer = connect(db)
        try:
            writer.execute("BEGIN IMMEDIATE")
            writer.execute("UPDATE users_profile SET state_version = 5")
            started = time.monotonic()
            version, rows = read_watchlist(db)
            assert time.monotonic() - started < 1.0
            assert version == 0
            assert len(rows) == 10
        finally:
            writer.execute("ROLLBACK")
            writer.close()


class TestReadStreamState:
    """read_stream_state returns both counters for the feed_status event."""

    def test_returns_both_counters(self, db):
        init_db(db, NOW_MS)
        assert read_stream_state(db) == {"state_version": 0, "chat_revision": 0}
        execute(db, "UPDATE users_profile SET state_version = 7, chat_revision = 3")
        assert read_stream_state(db) == {"state_version": 7, "chat_revision": 3}

    def test_answers_while_another_connection_holds_the_write_lock(self, db):
        init_db(db, NOW_MS)
        writer = connect(db)
        try:
            writer.execute("BEGIN IMMEDIATE")
            writer.execute("UPDATE users_profile SET state_version = 5")
            started = time.monotonic()
            state = read_stream_state(db)
            assert time.monotonic() - started < 1.0
            assert state == {"state_version": 0, "chat_revision": 0}
        finally:
            writer.execute("ROLLBACK")
            writer.close()


class TestConstraints:
    """Constraints chosen in plan 01-02 task 1 (plan-plus-constraints)."""

    def test_negative_cash_rejected(self, db):
        init_db(db, NOW_MS)
        with pytest.raises(sqlite3.IntegrityError):
            execute(db, "UPDATE users_profile SET cash_balance = -0.01")

    def test_zero_quantity_rejected(self, db):
        init_db(db, NOW_MS)
        with pytest.raises(sqlite3.IntegrityError):
            execute(
                db,
                "INSERT INTO positions (ticker, quantity, avg_cost, updated_at) "
                "VALUES ('AAPL', 0, 1, 'x')",
            )

    def test_unknown_side_rejected(self, db):
        init_db(db, NOW_MS)
        with pytest.raises(sqlite3.IntegrityError):
            execute(
                db,
                "INSERT INTO trades (id, ticker, side, quantity, price, quoted_at, fetched_at, "
                "request_id, action_id, executed_at) VALUES ('t', 'AAPL', 'hold', 1, 1, 'x', 'x', "
                "'r', 'a', 'x')",
            )

    def test_child_row_for_missing_user_rejected(self, db):
        init_db(db, NOW_MS)
        with pytest.raises(sqlite3.IntegrityError):
            execute(
                db,
                "INSERT INTO watchlist (user_id, ticker, added_at) VALUES ('ghost', 'AAPL', 'x')",
            )


class TestDefaultDbPath:
    """default_db_path honours DB_PATH."""

    def test_env_path_wins(self, monkeypatch, tmp_path):
        monkeypatch.setenv("DB_PATH", str(tmp_path / "x.db"))
        assert default_db_path() == tmp_path / "x.db"

    @pytest.mark.parametrize("value", [None, ""])
    def test_default_under_project_root(self, monkeypatch, value):
        if value is None:
            monkeypatch.delenv("DB_PATH", raising=False)
        else:
            monkeypatch.setenv("DB_PATH", value)
        assert default_db_path() == PROJECT_ROOT / "db" / "finally.db"
