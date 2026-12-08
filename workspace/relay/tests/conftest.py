import pytest

from relay import create_app
from relay.config import Settings
from relay.store import MemoryStore


@pytest.fixture
def app():
    return create_app(Settings(app_version="test"), store=MemoryStore())


@pytest.fixture
def client(app):
    return app.test_client()
