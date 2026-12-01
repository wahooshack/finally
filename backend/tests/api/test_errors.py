"""JSON error shape: unknown API paths, HTTP errors, validation errors and crashes."""

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel, ConfigDict, Field

import app.main
from app.api.errors import install_error_handlers
from app.main import create_app
from app.market.simulator import SimulatorDataSource
from tests.client import local_client
from tests.manual_clock import ManualClock

INDEX = "<html><body>home page</body></html>"
NOT_FOUND_PAGE = "<html><body>static not found page</body></html>"


def make_app(tmp_path):
    return create_app(
        db_path=tmp_path / "e.db", clock=ManualClock(), source_factory=SimulatorDataSource
    )


@pytest.fixture
def static_dir(tmp_path, monkeypatch):
    folder = tmp_path / "static"
    folder.mkdir()
    (folder / "index.html").write_text(INDEX)
    (folder / "404.html").write_text(NOT_FOUND_PAGE)
    monkeypatch.setattr(app.main, "STATIC_DIR", folder)
    return folder


def assert_json_detail(response, status):
    assert response.status_code == status
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert set(body) == {"detail"}
    assert isinstance(body["detail"], str)
    return body["detail"]


class TestUnknownApiPaths:
    @pytest.mark.parametrize(
        ("method", "path"),
        [
            ("GET", "/api/nope"),
            ("GET", "/api/nope/deeper"),
            ("GET", "/api"),
            ("GET", "/api/"),
            ("POST", "/api/nope"),
            ("DELETE", "/api/nope"),
        ],
    )
    def test_answers_json_404(self, tmp_path, static_dir, method, path):
        with local_client(make_app(tmp_path)) as client:
            response = client.request(method, path)
        assert_json_detail(response, 404)

    def test_real_routes_and_static_pages_are_unchanged(self, tmp_path, static_dir):
        with local_client(make_app(tmp_path)) as client:
            home = client.get("/")
            missing_page = client.get("/nope")
            health = client.get("/api/health")
            watchlist = client.get("/api/watchlist")
            with client.stream("GET", "/api/stream/prices") as stream:
                stream_type = stream.headers["content-type"]
        assert home.status_code == 200 and home.text == INDEX
        assert missing_page.status_code == 404
        assert missing_page.headers["content-type"].startswith("text/html")
        assert missing_page.text == NOT_FOUND_PAGE
        assert health.status_code == 200
        assert watchlist.status_code == 200
        assert stream_type.startswith("text/event-stream")

    def test_json_404_without_a_static_folder(self, tmp_path, monkeypatch):
        monkeypatch.setattr(app.main, "STATIC_DIR", tmp_path / "missing")
        with local_client(make_app(tmp_path)) as client:
            response = client.get("/api/nope")
        assert_json_detail(response, 404)


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quantity: float = Field(allow_inf_nan=False)


def small_app():
    """An app with the handlers installed and routes that fail in each way."""
    small = FastAPI()
    install_error_handlers(small)

    @small.post("/body")
    def post_body(body: Body) -> dict:
        return {"quantity": body.quantity}

    @small.get("/conflict")
    def conflict():
        raise HTTPException(409, detail={"code": 1}, headers={"X-Kept": "yes"})

    @small.get("/boom")
    def boom():
        raise RuntimeError("distinctive-secret-message")

    return small


@pytest.fixture
def client():
    return TestClient(small_app(), raise_server_exceptions=False)


class TestHttpErrors:
    def test_non_string_detail_becomes_a_string_and_headers_are_kept(self, client):
        response = client.get("/conflict")
        assert_json_detail(response, 409)
        assert response.headers["X-Kept"] == "yes"

    def test_routing_404_has_a_string_detail(self, client):
        assert_json_detail(client.get("/missing"), 404)


class TestValidationErrors:
    @pytest.mark.parametrize(
        ("content", "field"),
        [
            (b"{", None),
            (b"", None),
            (b"{}", "quantity"),
            (b'{"quantity": "abc"}', "quantity"),
            (b'{"quantity": NaN}', "quantity"),
        ],
    )
    def test_answers_422_with_a_string_detail(self, client, content, field):
        response = client.post("/body", content=content, headers={"Content-Type": "application/json"})
        detail = assert_json_detail(response, 422)
        if field:
            assert field in detail
        assert "abc" not in detail

    def test_unknown_field_is_422_without_the_key_or_its_value(self, client):
        response = client.post(
            "/body",
            json={"quantity": 1, "sneaky_key": "leaked-value"},
        )
        detail = assert_json_detail(response, 422)
        assert "sneaky_key" not in response.text
        assert "leaked-value" not in response.text
        assert "body" in detail


class TestUnexpectedErrors:
    def test_500_is_fixed_and_leaks_nothing(self, client):
        response = client.get("/boom")
        detail = assert_json_detail(response, 500)
        assert detail == "internal server error"
        for text in ("distinctive-secret-message", "RuntimeError", "Traceback"):
            assert text not in response.text
