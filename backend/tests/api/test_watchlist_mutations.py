"""POST /api/watchlist: every outcome answers its PLAN status with a JSON detail and a state proof."""

import time
import uuid

import pytest

from app.db import core
from app.db.core import connect
from app.market.simulator import SimulatorDataSource
from tests.api.test_watchlist import SilentSource, make_app
from tests.client import local_client
from tests.db.test_core import dump, execute

BUSY_DETAIL = "database busy, retry with the same request id"
TRIGGER = (
    "CREATE TRIGGER boom BEFORE INSERT ON operation_requests "
    "BEGIN SELECT RAISE(ABORT, 'injected'); END"
)


class RaisingSource(SilentSource):
    """A source whose subscription work always fails."""

    async def add_ticker(self, ticker):
        raise RuntimeError("provider down")


def new_id():
    return str(uuid.uuid4())


def post(client, ticker="PYPL", request_id=None):
    return client.post(
        "/api/watchlist", json={"request_id": request_id or new_id(), "ticker": ticker}
    )


def state(tmp_path):
    """(watchlist rows, operation rows, state_version) read on a fresh connection."""
    path = tmp_path / "f.db"
    return (
        execute(path, "SELECT COUNT(*) FROM watchlist")[0][0],
        execute(path, "SELECT COUNT(*) FROM operation_requests")[0][0],
        execute(path, "SELECT state_version FROM users_profile")[0][0],
    )


def tickers(client):
    return [i["ticker"] for i in client.get("/api/watchlist").json()["items"]]


def wait_for(predicate, timeout=2.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.02)
    return predicate()


class TestOutcomes:
    def test_added_body_and_position(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = post(client, "PYPL", rid)
            body = client.get("/api/watchlist").json()
        assert response.status_code == 200
        assert response.json() == {
            "request_id": rid, "ticker": "PYPL", "status": "added", "state_version": 1,
        }
        last = body["items"][-1]
        assert last["ticker"] == "PYPL"
        assert last["status"] == "unavailable"
        assert last["price"] is None and last["quoted_at"] is None
        assert body["state_version"] == 1

    def test_unchanged_keeps_added_at_and_version(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            post(client, "PYPL")
            before = client.get("/api/watchlist").json()
            response = post(client, "PYPL")
            after = client.get("/api/watchlist").json()
        assert response.status_code == 200
        assert response.json()["status"] == "unchanged"
        assert response.json()["state_version"] == 1
        assert after == before

    def test_clock_standing_still_still_sorts_the_add_last(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            post(client, "PYPL")
            post(client, "ZZZ")
            assert tickers(client)[-2:] == ["PYPL", "ZZZ"]

    def test_spellings_of_one_request_replay(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            first = post(client, "pypl", rid.upper())
            second = post(client, "PYPL", rid)
        assert first.status_code == second.status_code == 200
        assert first.json() == second.json()
        assert first.json()["request_id"] == rid
        assert state(tmp_path) == (11, 1, 1)

    def test_same_id_with_another_ticker_is_409(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            post(client, "PYPL", rid)
            before = dump(tmp_path / "f.db")
            response = post(client, "ZZZ", rid)
            assert dump(tmp_path / "f.db") == before
        assert response.status_code == 409
        assert isinstance(response.json()["detail"], str)


class TestLockedAndBroken:
    def test_locked_database_gives_503_then_the_same_id_succeeds_once(self, tmp_path, monkeypatch):
        rid = new_id()
        path = tmp_path / "f.db"
        with local_client(make_app(tmp_path, SilentSource)) as client:
            monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)
            holder = connect(path)
            holder.execute("BEGIN IMMEDIATE")
            try:
                started = time.monotonic()
                locked = post(client, "PYPL", rid)
                assert time.monotonic() - started < 2
                assert client.get("/api/watchlist").status_code == 200
                assert client.get("/api/health").status_code == 200
            finally:
                holder.execute("ROLLBACK")
                holder.close()
            assert state(tmp_path) == (10, 0, 0)
            retry = post(client, "PYPL", rid)
            replay = post(client, "PYPL", rid)
        assert locked.status_code == 503
        assert locked.json() == {"detail": BUSY_DETAIL}
        assert retry.status_code == 200 and retry.json()["status"] == "added"
        assert replay.json() == retry.json()
        assert state(tmp_path) == (11, 1, 1)

    def test_injected_write_failure_answers_500_and_changes_nothing(self, tmp_path):
        path = tmp_path / "f.db"
        with local_client(make_app(tmp_path, SilentSource), raise_server_exceptions=False) as client:
            execute(path, TRIGGER)
            before = dump(path)
            response = post(client)
            assert dump(path) == before
            execute(path, "DROP TRIGGER boom")
            assert post(client).status_code == 200
        assert response.status_code == 500
        assert response.json() == {"detail": "internal server error"}

    def test_other_operational_error_answers_500_without_internals(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource), raise_server_exceptions=False) as client:
            execute(tmp_path / "f.db", "DROP TABLE watchlist")
            response = post(client)
        assert response.status_code == 500
        assert response.json() == {"detail": "internal server error"}
        assert "watchlist" not in response.text and "f.db" not in response.text

    def test_busy_body_has_no_sql_or_path(self, tmp_path, monkeypatch):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)
            holder = connect(tmp_path / "f.db")
            holder.execute("BEGIN IMMEDIATE")
            try:
                response = post(client)
            finally:
                holder.execute("ROLLBACK")
                holder.close()
        for text in ("watchlist", "operation_requests", "f.db", "SELECT", "INSERT"):
            assert text not in response.text


class TestInvalid:
    MARK = "zzmarker"

    @pytest.mark.parametrize(
        "kwargs",
        [
            {"content": b'{"request_id": '},
            {"json": {"ticker": "PYPL"}},
            {"json": {"request_id": new_id()}},
            {"json": {"request_id": new_id(), "ticker": "PYPL", "zzmarker": 1}},
            {"json": {"request_id": "zzmarker", "ticker": "PYPL"}},
            {"json": {"request_id": new_id(), "ticker": "PY9"}},
            {"json": {"request_id": new_id(), "ticker": "ABCDEFGHIJK"}},
            {"json": {"request_id": new_id(), "ticker": ""}},
            {"json": {"request_id": new_id(), "ticker": "PYPL\n"}},
            {"json": {"request_id": new_id(), "ticker": 5}},
            {"json": {"request_id": new_id(), "ticker": "."}},
            {"json": {"request_id": new_id(), "ticker": ".."}},
            {"json": {"request_id": new_id(), "ticker": "...."}},
            {
                "content": '{"request_id": "%s", "ticker": "PYPL"}' % new_id(),
                "headers": {"content-type": "text/plain"},
            },
        ],
        ids=[
            "malformed", "no-request-id", "no-ticker", "extra-field", "bad-uuid", "digits",
            "eleven-letters", "empty", "trailing-newline", "number", "dot", "two-dots", "four-dots",
            "text-plain",
        ],
    )
    def test_422_with_string_detail_and_no_operation_row(self, tmp_path, kwargs):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = client.post("/api/watchlist", **kwargs)
        assert response.status_code == 422
        assert isinstance(response.json()["detail"], str)
        assert self.MARK not in response.json()["detail"]
        assert state(tmp_path) == (10, 0, 0)

    def test_foreign_origin_is_403_and_changes_nothing(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = client.post(
                "/api/watchlist",
                json={"request_id": new_id(), "ticker": "PYPL"},
                headers={"Origin": "http://evil.example"},
            )
        assert response.status_code == 403
        assert state(tmp_path) == (10, 0, 0)


class TestSubscription:
    def test_add_asks_the_source_to_track_the_ticker(self, tmp_path):
        kept = []

        def factory(cache):
            kept.append(SilentSource(cache))
            return kept[0]

        with local_client(make_app(tmp_path, factory)) as client:
            post(client, "PYPL")
            assert wait_for(lambda: "PYPL" in kept[0].get_tickers())

    def test_failing_subscription_does_not_undo_the_committed_row(self, tmp_path):
        with local_client(make_app(tmp_path, RaisingSource)) as client:
            response = post(client, "PYPL")
            time.sleep(0.05)
            assert response.status_code == 200
            assert tickers(client)[-1] == "PYPL"
        assert state(tmp_path) == (11, 1, 1)


def delete(client, ticker="AAPL", request_id=None, **kwargs):
    return client.delete(
        f"/api/watchlist/{ticker}", params={"request_id": request_id or new_id()}, **kwargs
    )


class TestRemove:
    def test_removed_body_version_and_row(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = delete(client, "AAPL", rid)
            listed = tickers(client)
        assert response.status_code == 200
        assert response.json() == {
            "request_id": rid, "ticker": "AAPL", "status": "removed", "state_version": 1,
        }
        assert "AAPL" not in listed and len(listed) == 9
        assert state(tmp_path) == (9, 1, 1)

    def test_unknown_query_key_is_422_and_changes_nothing(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = client.delete(
                "/api/watchlist/AAPL", params={"request_id": new_id(), "zzmarker": 1}
            )
        assert response.status_code == 422
        assert isinstance(response.json()["detail"], str)
        assert "zzmarker" not in response.json()["detail"]
        assert state(tmp_path) == (10, 0, 0)

    def test_lower_case_path_ticker_works(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = delete(client, "msft")
        assert response.status_code == 200
        assert response.json()["ticker"] == "MSFT"

    def test_absent_ticker_is_404_and_stored(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = delete(client, "PYPL")
        assert response.status_code == 404
        assert response.json() == {"detail": "PYPL is not on the watchlist"}
        assert state(tmp_path) == (10, 1, 0)

    def test_stored_404_replays_after_the_ticker_was_added_again(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            first = delete(client, "PYPL", rid)
            post(client, "PYPL")
            again = delete(client, "PYPL", rid)
            listed = tickers(client)
        assert first.status_code == again.status_code == 404
        assert again.json() == first.json()
        assert listed[-1] == "PYPL"

    def test_stored_200_replays_after_the_ticker_was_re_added(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            first = delete(client, "AAPL", rid)
            post(client, "AAPL")
            again = delete(client, "AAPL", rid)
            listed = tickers(client)
        assert first.status_code == again.status_code == 200
        assert again.json() == first.json()
        assert listed[-1] == "AAPL"
        assert state(tmp_path) == (10, 2, 2)

    def test_same_id_for_another_ticker_is_409_and_changes_nothing(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            delete(client, "AAPL", rid)
            before = dump(tmp_path / "f.db")
            response = delete(client, "MSFT", rid)
            assert dump(tmp_path / "f.db") == before
        assert response.status_code == 409
        assert isinstance(response.json()["detail"], str)

    def test_id_used_by_a_post_is_409_and_the_ticker_stays(self, tmp_path):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            post(client, "PYPL", rid)
            response = delete(client, "PYPL", rid)
            assert tickers(client)[-1] == "PYPL"
        assert response.status_code == 409

    @pytest.mark.parametrize(
        "path, params",
        [
            ("/api/watchlist/AAPL", {}),
            ("/api/watchlist/AAPL", {"request_id": "zzmarker"}),
            ("/api/watchlist/PY9", {"request_id": "fresh"}),
            ("/api/watchlist/ABCDEFGHIJK", {"request_id": "fresh"}),
        ],
        ids=["no-request-id", "bad-uuid", "digits", "eleven-letters"],
    )
    def test_422_with_string_detail_and_no_operation_row(self, tmp_path, path, params):
        if params.get("request_id") == "fresh":
            params = {"request_id": new_id()}
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = client.delete(path, params=params)
        assert response.status_code == 422
        assert isinstance(response.json()["detail"], str)
        assert "zzmarker" not in response.json()["detail"]
        assert state(tmp_path) == (10, 0, 0)

    def test_locked_database_gives_503_and_changes_nothing(self, tmp_path, monkeypatch):
        rid = new_id()
        with local_client(make_app(tmp_path, SilentSource)) as client:
            monkeypatch.setattr(core, "BUSY_TIMEOUT_S", 0.05)
            holder = connect(tmp_path / "f.db")
            holder.execute("BEGIN IMMEDIATE")
            try:
                locked = delete(client, "AAPL", rid)
            finally:
                holder.execute("ROLLBACK")
                holder.close()
            assert state(tmp_path) == (10, 0, 0)
            retry = delete(client, "AAPL", rid)
        assert locked.status_code == 503
        assert locked.json() == {"detail": BUSY_DETAIL}
        assert retry.status_code == 200

    def test_foreign_origin_is_403_and_changes_nothing(self, tmp_path):
        with local_client(make_app(tmp_path, SilentSource)) as client:
            response = delete(client, "AAPL", headers={"Origin": "http://evil.example"})
        assert response.status_code == 403
        assert state(tmp_path) == (10, 0, 0)


class TestRemoveSubscription:
    @staticmethod
    def app_with_source(tmp_path):
        kept = []

        def factory(cache):
            kept.append(SilentSource(cache))
            return kept[0]

        return make_app(tmp_path, factory), kept

    def test_unheld_ticker_is_no_longer_tracked_within_two_seconds(self, tmp_path):
        app, kept = self.app_with_source(tmp_path)
        with local_client(app) as client:
            assert "AAPL" in kept[0].get_tickers()
            delete(client, "AAPL")
            assert wait_for(lambda: "AAPL" not in kept[0].get_tickers())
            assert "MSFT" in kept[0].get_tickers()

    def test_held_ticker_keeps_its_subscription(self, tmp_path):
        app, kept = self.app_with_source(tmp_path)
        with local_client(app) as client:
            execute(
                tmp_path / "f.db",
                "INSERT INTO positions (user_id, ticker, quantity, avg_cost, updated_at) "
                "VALUES ('default', 'AAPL', 1, 100, '2026-01-01T00:00:00.000Z')",
            )
            delete(client, "MSFT")
            delete(client, "AAPL")
            assert wait_for(lambda: "MSFT" not in kept[0].get_tickers())
            time.sleep(0.1)
            assert "AAPL" in kept[0].get_tickers()
            assert "AAPL" not in tickers(client)


def test_remove_and_re_add_keep_the_session_baseline(tmp_path):
    app = make_app(tmp_path, lambda cache: SimulatorDataSource(cache, update_interval=0.05))
    with local_client(app) as client:
        before = {i["ticker"]: i for i in client.get("/api/watchlist").json()["items"]}["AAPL"]
        delete(client, "AAPL")
        assert wait_for(lambda: "AAPL" not in tickers(client))
        post(client, "AAPL")

        def requoted():
            items = {i["ticker"]: i for i in client.get("/api/watchlist").json()["items"]}
            return items["AAPL"]["status"] == "fresh"

        assert wait_for(requoted)
        items = client.get("/api/watchlist").json()["items"]
    after = items[-1]
    assert after["ticker"] == "AAPL"
    assert after["added_at"] > max(i["added_at"] for i in items[:-1])
    assert after["session_baseline"] == before["session_baseline"]
    expected = (after["price"] / after["session_baseline"] - 1) * 100
    assert after["session_change_percent"] == pytest.approx(expected)
