"""Host and Origin guard: foreign hosts get 400, mutating foreign origins get 403."""

import pytest
from fastapi import FastAPI

import app.main
from app.api.local_only import LocalOnly
from app.main import create_app
from app.market.simulator import SimulatorDataSource
from tests.client import local_client
from tests.manual_clock import ManualClock

INDEX = "<html><body>home page</body></html>"

GOOD_HOSTS = ["localhost", "localhost:8000", "LOCALHOST:8000", "127.0.0.1", "127.0.0.1:8010"]
BAD_HOSTS = [
    "testserver", "localhost.evil.com", "127.0.0.1.evil.com", "localhost.", "[::1]:8000", "",
    "localhost:abc", "localhost:80@evil.com", "localhost:80:80", "localhost:", "localhost:123456",
]
FOREIGN_ORIGINS = ["http://evil.com", "http://localhost:3000", "http://127.0.0.1", "null", "http://["]
MUTATING = ["POST", "PUT", "PATCH", "DELETE"]
HOST_PATHS = ["/api/health", "/api/nope", "/", "/api/stream/prices"]


def make_app(tmp_path):
    return create_app(
        db_path=tmp_path / "l.db", clock=ManualClock(), source_factory=SimulatorDataSource
    )


@pytest.fixture
def static_dir(tmp_path, monkeypatch):
    folder = tmp_path / "static"
    folder.mkdir()
    (folder / "index.html").write_text(INDEX)
    monkeypatch.setattr(app.main, "STATIC_DIR", folder)


@pytest.fixture
def counted():
    """A client over a tiny app with the guard and one route that counts its calls."""
    calls = []
    small = FastAPI()
    small.add_middleware(LocalOnly)

    @small.api_route("/any", methods=["GET", "HEAD", "OPTIONS", *MUTATING])
    def any_route() -> dict:
        calls.append(1)
        return {"ok": True}

    return local_client(small), calls


def assert_rejected(response, status, detail):
    assert response.status_code == status
    assert response.headers["content-type"].startswith("application/json")
    assert response.json() == {"detail": detail}


@pytest.mark.parametrize("host", GOOD_HOSTS)
def test_local_hosts_pass(counted, host):
    client, calls = counted
    assert client.get("/any", headers={"Host": host}).status_code == 200
    assert len(calls) == 1


@pytest.mark.parametrize("host", BAD_HOSTS)
@pytest.mark.parametrize("path", HOST_PATHS)
def test_foreign_host_gets_400_everywhere(tmp_path, static_dir, host, path):
    with local_client(make_app(tmp_path)) as client:
        response = client.get(path, headers={"Host": host})
    assert_rejected(response, 400, "invalid host")


async def test_missing_host_header_gets_400():
    sent = []

    async def inner(scope, receive, send):
        raise AssertionError("the guard must not pass this request on")

    async def receive():
        return {"type": "http.request"}

    async def send(message):
        sent.append(message)

    scope = {"type": "http", "method": "GET", "path": "/", "headers": [], "query_string": b""}
    await LocalOnly(inner)(scope, receive, send)
    assert sent[0]["status"] == 400


@pytest.mark.parametrize("origin", FOREIGN_ORIGINS)
@pytest.mark.parametrize("method", MUTATING)
def test_mutating_foreign_origin_gets_403_and_never_reaches_the_route(counted, method, origin):
    client, calls = counted
    response = client.request(method, "/any", headers={"Origin": origin})
    assert_rejected(response, 403, "foreign origin")
    assert calls == []


@pytest.mark.parametrize("method", MUTATING)
def test_foreign_origin_is_rejected_on_any_path(tmp_path, method):
    with local_client(make_app(tmp_path)) as client:
        response = client.request(method, "/api/nope", headers={"Origin": "http://evil.com"})
    assert_rejected(response, 403, "foreign origin")


@pytest.mark.parametrize("origin", ["http://localhost:8000", "http://LOCALHOST:8000"])
def test_same_origin_post_in_any_letter_case_passes(counted, origin):
    client, calls = counted
    response = client.post("/any", headers={"Host": "localhost:8000", "Origin": origin})
    assert response.status_code == 200
    assert len(calls) == 1


def test_post_without_origin_passes(counted):
    client, calls = counted
    assert client.post("/any").status_code == 200
    assert len(calls) == 1


@pytest.mark.parametrize("method", ["GET", "HEAD"])
def test_safe_methods_with_a_foreign_origin_pass(counted, method):
    client, calls = counted
    assert client.request(method, "/any", headers={"Origin": "http://evil.com"}).status_code == 200
    assert len(calls) == 1


def test_foreign_host_wins_over_foreign_origin(counted):
    client, calls = counted
    response = client.post("/any", headers={"Host": "evil.com", "Origin": "http://evil.com"})
    assert_rejected(response, 400, "invalid host")
    assert calls == []


def test_stream_passes_and_foreign_requests_are_rejected_while_it_is_open(tmp_path):
    with local_client(make_app(tmp_path)) as client:
        with client.stream("GET", "/api/stream/prices") as stream:
            lines = stream.iter_lines()
            assert next(lines) == "event: feed_status"
            for _ in range(3):
                response = client.post("/api/nope", headers={"Origin": "http://evil.com"})
                assert_rejected(response, 403, "foreign origin")
                response = client.get("/api/health", headers={"Host": "evil.com"})
                assert_rejected(response, 400, "invalid host")
            assert next(lines).startswith("data: ")
