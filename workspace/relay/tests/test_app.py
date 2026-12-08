import json
import logging

import pytest
from prometheus_client import REGISTRY

from relay import create_app
from relay.config import Settings
from relay.logs import JsonFormatter
from relay.store import MemoryStore


def test_index(client):
    body = client.get("/").get_json()
    assert body["service"] == "relay"
    assert body["version"] == "test"
    assert body["hostname"]
    assert "visits" not in body


def test_index_with_visits():
    class FakeVisits:
        count = 0

        def incr(self):
            self.count += 1
            return self.count

    app = create_app(Settings(), store=MemoryStore(), visits=FakeVisits())
    client = app.test_client()
    client.get("/")
    assert client.get("/").get_json()["visits"] == 2


def test_healthz(client):
    resp = client.get("/healthz")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ok"}


def test_readyz_memory(client):
    resp = client.get("/readyz")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ready", "store": "memory"}


def test_readyz_store_down():
    class BrokenStore(MemoryStore):
        kind = "postgres"

        def ping(self):
            raise ConnectionError("connection refused")

    client = create_app(Settings(), store=BrokenStore()).test_client()
    resp = client.get("/readyz")
    assert resp.status_code == 503
    assert resp.get_json()["status"] == "unavailable"


def test_notes_roundtrip(client):
    assert client.get("/api/notes").get_json() == []
    resp = client.post("/api/notes", json={"text": "  première note  "})
    assert resp.status_code == 201
    note = resp.get_json()
    assert note["id"] == 1
    assert note["text"] == "première note"
    assert client.get("/api/notes").get_json() == [note]


@pytest.mark.parametrize(
    "payload",
    [None, {}, {"text": ""}, {"text": "   "}, {"text": 42}, ["text"], {"text": "x" * 501}],
)
def test_notes_rejects_invalid(client, payload):
    if payload is None:
        resp = client.post("/api/notes", data="pas du json", content_type="text/plain")
    else:
        resp = client.post("/api/notes", json=payload)
    assert resp.status_code == 400
    assert "error" in resp.get_json()


def test_unknown_route_is_json_404(client):
    resp = client.get("/nope")
    assert resp.status_code == 404
    assert resp.get_json() == {"error": "Not Found"}


def test_metrics_count_requests(client):
    labels = {"method": "GET", "endpoint": "/healthz", "status": "200"}
    before = REGISTRY.get_sample_value("relay_http_requests_total", labels) or 0
    client.get("/healthz")
    client.get("/healthz")
    assert REGISTRY.get_sample_value("relay_http_requests_total", labels) == before + 2

    resp = client.get("/metrics")
    assert resp.status_code == 200
    assert resp.content_type.startswith("text/plain")
    text = resp.get_data(as_text=True)
    assert "relay_http_requests_total" in text
    assert "relay_http_request_duration_seconds_bucket" in text


def test_metrics_use_route_not_raw_path(client):
    client.get("/nope/123")
    labels = {"method": "GET", "endpoint": "unmatched", "status": "404"}
    assert REGISTRY.get_sample_value("relay_http_requests_total", labels) >= 1


def test_settings_defaults():
    s = Settings.from_env({})
    assert (s.port, s.app_version, s.database_url, s.log_level) == (8080, "dev", None, "INFO")


@pytest.mark.parametrize("env", [{"PORT": "abc"}, {"PORT": "70000"}, {"LOG_LEVEL": "verbose"}])
def test_settings_invalid(env):
    with pytest.raises(ValueError):
        Settings.from_env(env)


def test_json_formatter_includes_extra_fields():
    record = logging.LogRecord("relay", logging.INFO, __file__, 1, "request", (), None)
    record.status = 200
    line = json.loads(JsonFormatter().format(record))
    assert line["level"] == "info"
    assert line["msg"] == "request"
    assert line["status"] == 200
    assert "ts" in line


def test_schema_initialised_at_startup():
    class SpyStore(MemoryStore):
        initialised = False

        def init_schema(self):
            self.initialised = True

    store = SpyStore()
    create_app(Settings(), store=store)
    assert store.initialised


def test_startup_survives_unreachable_database():
    class DownStore(MemoryStore):
        kind = "postgres"

        def init_schema(self):
            raise ConnectionError("db not ready")

        def ping(self):
            raise ConnectionError("db not ready")

    client = create_app(Settings(), store=DownStore()).test_client()
    assert client.get("/healthz").status_code == 200
    assert client.get("/readyz").status_code == 503
