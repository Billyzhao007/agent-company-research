"""llm_adapter 单元测试：不发起真实网络请求。"""

from __future__ import annotations

import json

import httpx
import pytest
from llm_adapter.client import LLMClient, LLMError, parse_json_content
from llm_adapter.config import LLMConfig, Provider, clear_config_cache


@pytest.fixture(autouse=True)
def _clear_cache():
    clear_config_cache()
    yield
    clear_config_cache()


def test_config_zhipu(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "zhipu")
    monkeypatch.setenv("ZHIPU_API_KEY", "sk-test")
    monkeypatch.setenv("ZHIPU_MODEL", "glm-4-flash")
    cfg = LLMConfig()
    assert cfg.provider == Provider.ZHIPU
    assert cfg.model == "glm-4-flash"
    assert cfg.chat_completions_url().endswith("/chat/completions")
    assert "Bearer" in cfg.auth_headers()["Authorization"]
    # 不把 key 写进 repr 明文路径：SecretStr 应遮蔽
    assert "sk-test" not in repr(cfg.zhipu_api_key)


def test_config_azure(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "azure")
    monkeypatch.setenv("AZURE_OPENAI_API_KEY", "azure-key")
    monkeypatch.setenv("AZURE_OPENAI_ENDPOINT", "https://example.openai.azure.com")
    monkeypatch.setenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o")
    cfg = LLMConfig()
    url = cfg.chat_completions_url()
    assert "/openai/deployments/gpt-4o/chat/completions" in url
    assert "api-version=" in url
    assert cfg.auth_headers()["api-key"] == "azure-key"


def test_config_openai_compat(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "openai_compat")
    monkeypatch.setenv("OPENAI_API_KEY", "oa-key")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://gateway.example/v1/")
    cfg = LLMConfig()
    assert cfg.chat_completions_url() == "https://gateway.example/v1/chat/completions"


def test_config_missing_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "zhipu")
    monkeypatch.delenv("ZHIPU_API_KEY", raising=False)
    with pytest.raises(ValueError, match="ZHIPU_API_KEY"):
        LLMConfig()


def test_parse_json_fence() -> None:
    assert parse_json_content('```json\n{"a": 1}\n```') == {"a": 1}
    assert parse_json_content('{"b": 2}') == {"b": 2}


def test_parse_json_invalid() -> None:
    with pytest.raises(LLMError):
        parse_json_content("not-json")


def test_chat_uses_mock_transport(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "openai_compat")
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    monkeypatch.delenv("OPENAI_MODEL", raising=False)
    monkeypatch.delenv("LLM_MODEL", raising=False)
    cfg = LLMConfig()

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/chat/completions")
        body = json.loads(request.content.decode())
        assert body["temperature"] == 0.2
        assert body["model"] == cfg.model
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": "hello"}}]},
        )

    transport = httpx.MockTransport(handler)
    http = httpx.Client(transport=transport, timeout=5.0)
    with LLMClient(config=cfg, client=http) as client:
        assert client.chat([{"role": "user", "content": "hi"}], temperature=0.2) == "hello"


def test_chat_http_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "openai_compat")
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    cfg = LLMConfig()
    transport = httpx.MockTransport(lambda r: httpx.Response(500, text="boom"))
    http = httpx.Client(transport=transport, timeout=5.0)
    with (
        LLMClient(config=cfg, client=http) as client,
        pytest.raises(LLMError, match="500"),
    ):
        client.chat([{"role": "user", "content": "x"}])


def test_chat_json(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "openai_compat")
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    cfg = LLMConfig()
    transport = httpx.MockTransport(
        lambda r: httpx.Response(
            200,
            json={"choices": [{"message": {"content": '{"ok": true}'}}]},
        )
    )
    http = httpx.Client(transport=transport, timeout=5.0)
    with LLMClient(config=cfg, client=http) as client:
        assert client.chat_json([{"role": "user", "content": "j"}]) == {"ok": True}


def test_llm_model_override(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "zhipu")
    monkeypatch.setenv("ZHIPU_API_KEY", "sk")
    monkeypatch.setenv("LLM_MODEL", "glm-4-plus")
    assert LLMConfig().model == "glm-4-plus"
