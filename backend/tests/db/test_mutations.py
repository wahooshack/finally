"""Tests for the write-transaction helper: replay, conflict, rollback, lock and races."""

import sqlite3
import threading
import time
import uuid

import pytest

from app.db.core import init_db, read_watchlist
from app.db.mutations import add_to_watchlist, payload_hash, run_mutation
from app.market.clock import iso_from_ms, ms_from_iso
from tests.db.test_core import NOW_MS, dump, execute

ADD = "POST /api/watchlist"
WAIT_S = 5


@pytest.fixture
def db(tmp_path):
    path = tmp_path / "finally.db"
    init_db(path, NOW_MS)
    return path


def new_id():
    return str(uuid.uuid4())


def add(path, request_id, ticker, *, now_ms=NOW_MS + 1000, operation=ADD, calls=None, hold=None):
    """Run the add mutation through run_mutation; `hold` runs inside the transaction."""

    def mutate(con):
        if calls is not None:
            calls.append(ticker)
        if hold is not None:
            hold()
        status, version = add_to_watchlist(con, ticker, now_ms)
        return 200, {"ticker": ticker, "status": status, "state_version": version}

    return run_mutation(
        path,
        request_id=request_id,
        operation=operation,
        fields={"ticker": ticker},
        mutate=mutate,
        now_ms=now_ms,
    )


def counts(path):
    """Row counts that a mutation could change: watchlist, operations and state_version."""
    return (
        execute(path, "SELECT COUNT(*) FROM watchlist")[0][0],
        execute(path, "SELECT COUNT(*) FROM operation_requests")[0][0],
        execute(path, "SELECT state_version FROM users_profile")[0][0],
    )


class TestPayloadHash:
    def test_independent_of_field_order(self):
        assert payload_hash(ADD, {"a": 1, "b": 2}) == payload_hash(ADD, {"b": 2, "a": 1})

    def test_differs_for_another_operation_or_ticker(self):
        base = payload_hash(ADD, {"ticker": "PYPL"})
        assert payload_hash("DELETE /api/watchlist", {"ticker": "PYPL"}) != base
        assert payload_hash(ADD, {"ticker": "ZZZ"}) != base


class TestReplayAndConflict:
    def test_same_id_and_payload_replays_without_running_again(self, db):
        rid, calls = new_id(), []
        first = add(db, rid, "PYPL", calls=calls)
        second = add(db, rid, "PYPL", calls=calls)
        assert first == second
        assert first[1]["status"] == "added"
        assert calls == ["PYPL"]
        assert counts(db) == (11, 1, 1)

    def test_same_id_with_another_ticker_is_409_and_changes_nothing(self, db):
        rid = new_id()
        add(db, rid, "PYPL")
        before = dump(db)
        status, body = add(db, rid, "ZZZ")
        assert status == 409
        assert body == {"detail": "request id reused with a different request"}
        assert dump(db) == before

    def test_same_id_with_another_operation_is_409_and_changes_nothing(self, db):
        rid = new_id()
        add(db, rid, "PYPL")
        before = dump(db)
        status, body = add(db, rid, "PYPL", operation="DELETE /api/watchlist")
        assert status == 409
        assert body == {"detail": "request id reused with a different request"}
        assert dump(db) == before

    def test_stored_rejection_replays_after_the_state_changed(self, db):
        rid = new_id()
        rejected = {"detail": "not on the watchlist"}

        def reject(_con):
            return 404, rejected

        args = {"request_id": rid, "operation": ADD, "fields": {"ticker": "PYPL"}, "now_ms": NOW_MS}
        assert run_mutation(db, mutate=reject, **args) == (404, rejected)
        add(db, new_id(), "PYPL")
        calls = []

        def must_not_run(_con):
            calls.append(1)
            return 200, {}

        assert run_mutation(db, mutate=must_not_run, **args) == (404, rejected)
        assert calls == []


class TestRollback:
    TRIGGER = (
        "CREATE TRIGGER boom BEFORE INSERT ON operation_requests "
        "BEGIN SELECT RAISE(ABORT, 'injected'); END"
    )

    def test_failure_in_the_last_write_rolls_everything_back(self, db):
        rid = new_id()
        execute(db, self.TRIGGER)
        before = dump(db)
        with pytest.raises(sqlite3.DatabaseError):
            add(db, rid, "PYPL")
        assert dump(db) == before
        assert counts(db) == (10, 0, 0)

    def test_same_id_runs_once_after_the_failure_is_gone(self, db):
        rid, calls = new_id(), []
        execute(db, self.TRIGGER)
        with pytest.raises(sqlite3.DatabaseError):
            add(db, rid, "PYPL", calls=calls)
        execute(db, "DROP TRIGGER boom")
        first = add(db, rid, "PYPL", calls=calls)
        second = add(db, rid, "PYPL", calls=calls)
        assert first == second
        assert first[1]["status"] == "added"
        assert calls == ["PYPL", "PYPL"]
        assert counts(db) == (11, 1, 1)


class TestLock:
    def test_held_lock_gives_busy_and_changes_nothing(self, db, monkeypatch):
        from app.db import core

        holder = core.connect(db)
        holder.execute("BEGIN IMMEDIATE")
        monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)
        before = dump(db)
        started = time.monotonic()
        try:
            with pytest.raises(sqlite3.OperationalError) as caught:
                add(db, new_id(), "PYPL")
        finally:
            holder.execute("ROLLBACK")
            holder.close()
        assert time.monotonic() - started < 2
        assert caught.value.sqlite_errorcode & 0xFF == sqlite3.SQLITE_BUSY
        assert dump(db) == before

    def test_same_id_succeeds_once_after_release(self, db, monkeypatch):
        from app.db import core

        rid, calls = new_id(), []
        holder = core.connect(db)
        holder.execute("BEGIN IMMEDIATE")
        monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)
        try:
            with pytest.raises(sqlite3.OperationalError):
                add(db, rid, "PYPL", calls=calls)
        finally:
            holder.execute("ROLLBACK")
            holder.close()
        status, body = add(db, rid, "PYPL", calls=calls)
        assert (status, body["status"]) == (200, "added")
        assert add(db, rid, "PYPL", calls=calls) == (status, body)
        assert calls == ["PYPL"]


class TestRaces:
    def race(self, db, first_id, second_id):
        """Hold the first request inside its transaction, queue the second behind it."""
        inside, release = threading.Event(), threading.Event()
        results = {}

        def hold():
            inside.set()
            assert release.wait(WAIT_S)

        def run(key, rid, hold_fn=None):
            results[key] = add(db, rid, "PYPL", hold=hold_fn)

        one = threading.Thread(target=run, args=("one", first_id, hold))
        two = threading.Thread(target=run, args=("two", second_id))
        one.start()
        assert inside.wait(WAIT_S)
        two.start()
        time.sleep(0.05)
        release.set()
        one.join(WAIT_S)
        two.join(WAIT_S)
        assert not one.is_alive() and not two.is_alive()
        return results

    def test_same_id_together_executes_once_with_identical_responses(self, db):
        rid = new_id()
        results = self.race(db, rid, rid)
        assert results["one"] == results["two"]
        assert results["one"][1]["status"] == "added"
        assert counts(db) == (11, 1, 1)

    def test_different_ids_same_ticker_give_one_added_and_one_unchanged(self, db):
        results = self.race(db, new_id(), new_id())
        statuses = sorted(r[1]["status"] for r in results.values())
        assert statuses == ["added", "unchanged"]
        assert counts(db) == (11, 2, 1)


class TestAddedAtGuard:
    def add_direct(self, db, now_ms):
        con = sqlite3.connect(db, autocommit=True)
        try:
            con.execute("BEGIN IMMEDIATE")
            add_to_watchlist(con, "PYPL", now_ms)
            con.execute("COMMIT")
        finally:
            con.close()
        return dict(read_watchlist(db)[1])["PYPL"]

    @pytest.mark.parametrize("offset", [9, 0, -5000])
    def test_new_ticker_sorts_after_the_latest_even_with_an_equal_or_lower_clock(self, db, offset):
        """Seed rows are NOW_MS .. NOW_MS + 9; the clock reads NOW_MS + offset."""
        stamp = self.add_direct(db, NOW_MS + offset)
        assert stamp == iso_from_ms(NOW_MS + 10)
        assert read_watchlist(db)[1][-1][0] == "PYPL"

    def test_later_clock_is_used_as_is(self, db):
        assert self.add_direct(db, NOW_MS + 5000) == iso_from_ms(NOW_MS + 5000)

    def test_empty_watchlist_uses_the_request_time(self, db):
        execute(db, "DELETE FROM watchlist")
        assert self.add_direct(db, NOW_MS + 7) == iso_from_ms(NOW_MS + 7)


@pytest.mark.parametrize("ms", [NOW_MS - NOW_MS % 1000, NOW_MS - NOW_MS % 1000 + 1, 1_795_000_000_999])
def test_ms_from_iso_inverts_iso_from_ms(ms):
    assert ms_from_iso(iso_from_ms(ms)) == ms
