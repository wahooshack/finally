"""Shared test client: requests carry a local Host, as the browser's would."""

from fastapi.testclient import TestClient


def local_client(app, **kwargs) -> TestClient:
    """TestClient whose Host is `localhost`, the only kind the app accepts."""
    return TestClient(app, base_url="http://localhost", **kwargs)
