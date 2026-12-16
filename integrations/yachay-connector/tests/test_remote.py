"""Remote mode: access, isolation between businesses, identity and fail-closed start."""
import contextlib
import hashlib
import importlib
import json
import logging
import sys

import httpx
import pytest

from yachay_connector.connector import ConnectorError

ANA, BETO = "yck_ana_" + "a" * 40, "yck_beto_" + "b" * 40
SECRET = "s" * 48


def system(sid, **extra):
    base = f"https://{sid}.example.com"
    return {"id": sid, "enabled": True, "context_url": f"{base}/api/agent/context",
            "instruction_url": f"{base}/api/agent/instructions", "identification_url": f"{base}/api/agent/identification",
            "verification_origin": base, "service_token_env": f"{sid.upper()}_TOKEN", **extra}


def key(name, value, *systems):
    return {"id": name, "sha256": hashlib.sha256(value.encode()).hexdigest(), "systems": systems}


@pytest.fixture
def load(monkeypatch, tmp_path):
    def _load(systems=None, keys=None, **env):
        path = tmp_path / "systems.json"
        path.write_text(json.dumps({"systems": systems or [system("uno"), system("dos")]}))
        values = {
            "YACHAY_MODE": "remote", "YACHAY_SYSTEMS": str(path), "YACHAY_PUBLIC_URL": "https://mcp.example.com/mcp",
            "YACHAY_SIGNING_KEY": SECRET, "YACHAY_MCP_KEY": "", "UNO_TOKEN": "u" * 48, "DOS_TOKEN": "d" * 48,
            "YACHAY_ACCESS_KEYS": json.dumps(keys if keys is not None else [key("ana", ANA, "uno"), key("beto", BETO, "uno", "dos")]),
            **env,
        }
        for name, value in values.items():
            monkeypatch.setenv(name, value)
        sys.modules.pop("yachay_connector.server", None)
        return importlib.import_module("yachay_connector.server")
    root = logging.getLogger()
    handlers, level = root.handlers[:], root.level
    yield _load
    root.handlers[:] = handlers
    root.setLevel(level)
    sys.modules.pop("yachay_connector.server", None)


def fake_pos(request: httpx.Request):
    if request.url.path.endswith("/identification"):
        body = json.loads(request.content)
        if body["action"] == "start":
            return httpx.Response(200, json={"status": "requires_identification", "identification_id": "ident", "user_code": "K7M-42Q",
                                             "verification_url": f"https://{request.url.host}/vincular", "expires_in": 600})
        return httpx.Response(200, json={"status": "pending"})
    return httpx.Response(404)


@contextlib.asynccontextmanager
async def running(server):
    server.connector.client = httpx.AsyncClient(transport=httpx.MockTransport(fake_pos))
    async with server.app.app.router.lifespan_context(server.app.app):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url="https://mcp.example.com",
                                     headers={"Accept": "application/json, text/event-stream", "X-Forwarded-Proto": "https"}) as client:
            yield client


async def call(client, bearer, tool, **arguments):
    response = await client.post("/mcp", headers={"Authorization": f"Bearer {bearer}", "MCP-Protocol-Version": "2025-11-25"}, json={
        "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": arguments}})
    assert response.status_code == 200, response.text
    return json.loads(response.json()["result"]["content"][0]["text"])


@pytest.mark.asyncio
async def test_only_a_current_key_over_https_gets_in(load):
    async with running(load()) as client:
        for headers in ({}, {"Authorization": "Bearer wrong"}, {"Authorization": ANA}, {"x-yachay-connector-key": ANA}):
            assert (await client.post("/mcp", headers=headers, json={})).status_code == 401
        assert (await client.post("/mcp", headers={"Authorization": f"Bearer {ANA}", "X-Forwarded-Proto": "http"}, json={})).status_code == 403
        assert (await call(client, ANA, "list_systems"))["systems"]
        assert (await client.get("/health")).text == "ok"
    # Revoked: the key is no longer in the list.
    async with running(load(keys=[key("beto", BETO, "uno")])) as client:
        assert (await client.post("/mcp", headers={"Authorization": f"Bearer {ANA}"}, json={})).status_code == 401


@pytest.mark.asyncio
async def test_a_key_cannot_reach_another_business_nor_reuse_another_keys_token(load):
    async with running(load()) as client:
        assert [s["id"] for s in (await call(client, ANA, "list_systems"))["systems"]] == ["uno"]
        assert "no disponible" in (await call(client, ANA, "select_system", system_id="dos"))["message"]

        token = (await call(client, BETO, "select_system", system_id="uno"))["selection_token"]
        assert (await call(client, BETO, "check_identification", selection_token=token))["status"] == "pending_identification"
        assert "Selección inválida" in (await call(client, ANA, "check_identification", selection_token=token))["message"]


@pytest.mark.asyncio
async def test_remote_connector_refuses_calls_that_skipped_the_gate(load):
    connector = load().connector
    token, _ = connector.signer.issue("uno", "active", "session")
    with pytest.raises(ConnectorError, match="no autorizado"):
        connector.list_systems()
    with pytest.raises(ConnectorError, match="no autorizado"):
        await connector.get_system_context(token)


@pytest.mark.asyncio
async def test_only_the_declared_origin_is_accepted_for_the_link(load):
    # fake_pos answers with a link on the identification_url origin, which is not the declared one.
    async with running(load(systems=[system("uno", verification_origin="https://tienda.example.com"), system("dos")])) as client:
        assert "identificación inválida" in (await call(client, ANA, "select_system", system_id="uno"))["message"]


@pytest.mark.asyncio
async def test_oversized_body_is_rejected_with_and_without_content_length(load):
    async def chunks():
        for _ in range(100):
            yield b"a" * 1024

    async with running(load()) as client:
        headers = {"Authorization": f"Bearer {ANA}", "Content-Type": "application/json"}
        sized = await client.post("/mcp", headers=headers, content=b"a" * 100 * 1024)
        chunked = await client.post("/mcp", headers=headers, content=chunks())
    assert "content-length" not in chunked.request.headers
    assert (sized.status_code, chunked.status_code) == (413, 413)


@pytest.mark.asyncio
async def test_rate_limit_is_per_key(load, monkeypatch):
    monkeypatch.setattr("yachay_connector.access.CALLS_PER_MINUTE", 2)
    async with running(load()) as client:
        await call(client, ANA, "list_systems")
        await call(client, ANA, "list_systems")
        assert (await client.post("/mcp", headers={"Authorization": f"Bearer {ANA}"}, json={})).status_code == 429
        await call(client, BETO, "list_systems")


@pytest.mark.asyncio
async def test_logs_have_no_secrets_nor_dictated_text(capsys, load):
    async with running(load()) as client:
        token = (await call(client, ANA, "select_system", system_id="uno"))["selection_token"]
        await call(client, ANA, "send_instruction", selection_token=token, instruction="vende un lápiz", request_id="vende un lápiz")
    try:
        raise ValueError("input_value='vende un lápiz'")
    except ValueError:
        logging.getLogger("mcp.server").exception("handler raised")
    logs = capsys.readouterr().err
    assert "key=ana tool=send_instruction" in logs and "ValueError" in logs
    for private in (ANA, token, "K7M-42Q", "lápiz"):
        assert private not in logs


@pytest.mark.parametrize("override", [
    {"YACHAY_PUBLIC_URL": ""}, {"YACHAY_PUBLIC_URL": "http://mcp.example.com/mcp"},
    {"YACHAY_ACCESS_KEYS": ""}, {"keys": []}, {"keys": [key("ana", ANA, "otro")]}, {"keys": [{"id": "ana", "sha256": ANA, "systems": ["uno"]}]},
    {"YACHAY_MCP_KEY": "m" * 48}, {"UNO_TOKEN": ""}, {"YACHAY_SIGNING_KEY": "replace-with-" + "x" * 40},
    {"systems": [system("uno", context_url="http://127.0.0.1:3000/api/agent/context")]},
    {"systems": [system("uno", context_url="https://127.0.0.1/api/agent/context")]},
    {"systems": [system("uno", verification_origin=None)]},
])
def test_incomplete_remote_configuration_does_not_start(load, override):
    if "systems" in override:
        override = {"keys": [key("ana", ANA, "uno")], **override}
    with pytest.raises(RuntimeError):
        load(**override)
