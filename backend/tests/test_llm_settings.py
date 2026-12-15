from types import SimpleNamespace

import pytest

from app.core.db import get_session_factory
from app.models.video import Video
from app.schemas.settings import LlmConfigUpdate, LlmTestRequest
from app.services.llm_config_service import (
    ResolvedLlmConfig,
    build_chat_completion_kwargs,
    build_responses_kwargs,
    compute_thinking_extra_body,
    create_llm_completion,
    extract_reasoning_and_content,
    extract_responses_output,
    format_llm_error,
    mask_api_key,
    normalize_llm_endpoint,
    test_llm_connection as probe_llm_connection,
    update_llm_config,
)
from app.services.summary_service import summarize_video


class _FakeCompletions:
    def __init__(self, reply_content: str, reasoning_content: str = ""):
        self.reply_content = reply_content
        self.reasoning_content = reasoning_content
        self.calls: list[dict] = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        msg = SimpleNamespace(
            content=self.reply_content,
            reasoning_content=self.reasoning_content,
        )
        return SimpleNamespace(
            model=kwargs.get("model"),
            choices=[SimpleNamespace(message=msg)],
        )


class _FakeResponses:
    def __init__(self, reply_content: str, reasoning_summary: str = ""):
        self.reply_content = reply_content
        self.reasoning_summary = reasoning_summary
        self.calls: list[dict] = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        output = []
        if self.reasoning_summary:
            output.append(
                SimpleNamespace(
                    type="reasoning",
                    summary=[SimpleNamespace(type="summary_text", text=self.reasoning_summary)],
                )
            )
        output.append(
            SimpleNamespace(
                type="message",
                content=[SimpleNamespace(type="output_text", text=self.reply_content)],
            )
        )
        return SimpleNamespace(
            model=kwargs.get("model"),
            output_text=self.reply_content,
            output=output,
        )


class _FakeHttpError(Exception):
    def __init__(self, message: str, status_code: int):
        super().__init__(message)
        self.status_code = status_code


class _FakeLlmClient:
    def __init__(
        self,
        reply_content: str,
        reasoning_content: str = "",
        *,
        chat_error: Exception | None = None,
    ):
        self.completions = _FakeCompletions(reply_content, reasoning_content)
        self.chat_error = chat_error
        if chat_error is not None:
            async def _failing_create(**kwargs):
                self.completions.calls.append(kwargs)
                raise chat_error

            self.completions.create = _failing_create  # type: ignore[method-assign]
        self.chat = SimpleNamespace(completions=self.completions)
        self.responses = _FakeResponses(reply_content, reasoning_content)


def test_mask_api_key():
    assert mask_api_key("") == ""
    assert mask_api_key("short") == "••••rt"
    assert mask_api_key("sk-1234567890abcdef") == "sk-1••••cdef"


def test_thinking_protocol_auto_detection_and_kwargs():
    # DashScope / Qwen -> enable_thinking
    qwen_cfg = ResolvedLlmConfig(
        base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        api_key="sk-test",
        model="qwen3-max",
        thinking_mode="enabled",
        thinking_protocol="auto",
    )
    assert compute_thinking_extra_body(qwen_cfg) == {"enable_thinking": True}

    # DeepSeek / Volcengine / Zhipu -> thinking.type
    ds_cfg = ResolvedLlmConfig(
        base_url="https://api.deepseek.com/v1",
        api_key="sk-test",
        model="deepseek-chat",
        thinking_mode="disabled",
        thinking_protocol="auto",
    )
    assert compute_thinking_extra_body(ds_cfg) == {"thinking": {"type": "disabled"}}

    # OpenAI / Gemini -> reasoning_effort
    oai_cfg = ResolvedLlmConfig(
        base_url="https://api.openai.com/v1",
        api_key="sk-test",
        model="o3-mini",
        thinking_mode="enabled",
        thinking_protocol="auto",
        reasoning_effort="high",
        temperature=0.3,
        system_prompt="你是视频编辑",
        extra_body={"top_p": 0.9},
    )
    kwargs = build_chat_completion_kwargs(
        oai_cfg, messages=[{"role": "user", "content": "hi"}], max_tokens=2048
    )
    assert kwargs["model"] == "o3-mini"
    assert kwargs["temperature"] == 0.3
    assert kwargs["max_tokens"] == 2048
    assert kwargs["messages"][0] == {"role": "system", "content": "你是视频编辑"}
    assert kwargs["extra_body"] == {"reasoning_effort": "high", "top_p": 0.9}


def test_extract_reasoning_and_strip_think_tags():
    msg = SimpleNamespace(
        content="<think>内部思考步骤</think>\n{\"teaser\": \"看点\", \"summary\": \"摘要\"}",
        reasoning_content="额外推理内容",
    )
    content, reasoning = extract_reasoning_and_content(msg)
    assert content.startswith("{")
    assert "<think>" not in content
    assert "额外推理内容" in reasoning
    assert "内部思考步骤" in reasoning


@pytest.mark.asyncio
async def test_llm_settings_api_crud_and_masking(app_client):
    # Unauthenticated access rejected
    unauth = await app_client.get("/api/admin/settings/llm")
    assert unauth.status_code == 401

    login = await app_client.post("/api/admin/login", json={"password": "test-admin-pass"})
    assert login.status_code == 200

    # Initial read falls back to env defaults
    initial = await app_client.get("/api/admin/settings/llm")
    assert initial.status_code == 200
    data = initial.json()
    assert data["source"] == "env"
    assert data["thinking_mode"] == "auto"

    # Save encrypted config in DB
    save = await app_client.put(
        "/api/admin/settings/llm",
        json={
            "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "api_key": "sk-secret-key-987654",
            "model": "qwen3-max",
            "thinking_mode": "enabled",
            "thinking_protocol": "auto",
            "reasoning_effort": "",
            "timeout": 120,
            "temperature": 0.4,
            "max_tokens": 2048,
            "map_max_tokens": 600,
            "system_prompt": "保持客观精炼",
            "extra_body": {"thinking_budget": 4096},
        },
    )
    assert save.status_code == 200
    saved = save.json()
    assert saved["source"] == "db"
    assert saved["has_api_key"] is True
    assert saved["api_key_source"] == "db"
    assert saved["api_key_masked"] == "sk-s••••7654"
    assert "sk-secret-key-987654" not in str(saved)
    assert saved["effective_thinking_params"] == {"enable_thinking": True}

    # Updating other fields with api_key=None keeps saved encrypted key
    save2 = await app_client.put(
        "/api/admin/settings/llm",
        json={
            "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "api_key": None,
            "model": "qwen-plus",
            "thinking_mode": "disabled",
            "thinking_protocol": "auto",
            "reasoning_effort": "",
            "timeout": 90,
            "temperature": None,
            "max_tokens": 1200,
            "map_max_tokens": 500,
            "system_prompt": "",
            "extra_body": {},
        },
    )
    assert save2.status_code == 200
    saved2 = save2.json()
    assert saved2["model"] == "qwen-plus"
    assert saved2["api_key_masked"] == "sk-s••••7654"
    assert saved2["effective_thinking_params"] == {"enable_thinking": False}

    # Clear API key
    save3 = await app_client.put(
        "/api/admin/settings/llm",
        json={
            "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "clear_api_key": True,
            "model": "qwen-plus",
            "thinking_mode": "auto",
            "thinking_protocol": "auto",
            "reasoning_effort": "",
            "timeout": 60,
            "temperature": None,
            "max_tokens": 1200,
            "map_max_tokens": 500,
            "system_prompt": "",
            "extra_body": {},
        },
    )
    assert save3.status_code == 200
    assert save3.json()["api_key_source"] in ("env", "none")

    # Reset back to env defaults
    reset = await app_client.delete("/api/admin/settings/llm")
    assert reset.status_code == 200
    assert reset.json()["source"] == "env"


@pytest.mark.asyncio
async def test_summarize_video_and_test_connection_use_db_llm_config(app_client):
    factory = get_session_factory()
    async with factory() as session:
        await update_llm_config(
            session,
            LlmConfigUpdate(
                base_url="https://ark.cn-beijing.volces.com/api/v3",
                api_key="sk-ark-demo-key",
                model="doubao-seed-1-6",
                thinking_mode="enabled",
                thinking_protocol="auto",
                timeout=120,
                max_tokens=2048,
                map_max_tokens=600,
                system_prompt="专业剪辑助手",
            ),
        )

        # Test connectivity helper with fake client
        fake_test_client = _FakeLlmClient(reply_content="OK", reasoning_content="检查指令后回复 OK")
        test_res = await probe_llm_connection(
            session,
            LlmTestRequest(),
            llm_client=fake_test_client,  # type: ignore[arg-type]
        )
        assert test_res.ok is True
        assert test_res.reply_preview == "OK"
        assert "检查指令" in test_res.reasoning_preview
        assert fake_test_client.completions.calls[0]["extra_body"] == {
            "thinking": {"type": "enabled"}
        }

        # Seed video and run summarize_video with fake client
        video = Video(
            platform="bilibili",
            platform_video_id="BV1llmtest01",
            title="思考模式总结测试",
            subtitle_status="fetched",
            subtitle_plain="[00:10] 今天测试后台动态大模型配置与思考模式",
            duration_sec=180,
        )
        session.add(video)
        await session.commit()

        fake_sum_client = _FakeLlmClient(
            reply_content=(
                "<think>先梳理时间线</think>"
                '{"teaser":"动态配置与思考模式实测","summary":"演示了在管理后台配置大模型接口、密钥与思考模式的过程。",'
                '"highlights":[{"time":"00:10","text":"演示动态配置思考模式"}],"tags":["大模型","思考模式"]}'
            ),
            reasoning_content="推理链",
        )
        status = await summarize_video(
            session,
            video.id,
            llm_client=fake_sum_client,  # type: ignore[arg-type]
        )
        assert status == "done"

        await session.refresh(video)
        assert video.summary_status == "done"
        assert video.ai_model == "doubao-seed-1-6"
        assert video.ai_teaser == "动态配置与思考模式实测"
        assert len(video.ai_highlights) == 1
        call = fake_sum_client.completions.calls[0]
        assert call["model"] == "doubao-seed-1-6"
        assert call["max_tokens"] == 2048
        assert call["extra_body"] == {"thinking": {"type": "enabled"}}
        assert call["messages"][0]["role"] == "system"


def test_normalize_endpoint_and_responses_kwargs():
    assert normalize_llm_endpoint("https://proxy.example.com/v1/responses", "auto") == (
        "https://proxy.example.com/v1",
        "responses",
        False,
    )
    assert normalize_llm_endpoint("https://proxy.example.com/v1/chat/completions", "auto") == (
        "https://proxy.example.com/v1",
        "chat_completions",
        False,
    )
    assert normalize_llm_endpoint("https://proxy.example.com/v1", "responses") == (
        "https://proxy.example.com/v1",
        "responses",
        False,
    )
    assert normalize_llm_endpoint("https://proxy.example.com/v1", "auto") == (
        "https://proxy.example.com/v1",
        "chat_completions",
        True,
    )

    cfg = ResolvedLlmConfig(
        base_url="https://api.openai.com/v1",
        api_key="sk-test",
        model="gpt-5-mini",
        api_format="responses",
        thinking_mode="enabled",
        thinking_protocol="auto",
        reasoning_effort="high",
        system_prompt="你是视频编辑",
    )
    kwargs = build_responses_kwargs(
        cfg, messages=[{"role": "user", "content": "总结视频"}], max_tokens=2048
    )
    assert kwargs["model"] == "gpt-5-mini"
    assert kwargs["instructions"] == "你是视频编辑"
    assert kwargs["input"] == [{"role": "user", "content": "总结视频"}]
    assert kwargs["max_output_tokens"] == 2048
    assert kwargs["extra_body"] == {"reasoning": {"effort": "high"}}


def test_extract_responses_output_extracts_text_and_reasoning():
    fake_resp = {
        "output": [
            {
                "type": "reasoning",
                "summary": [{"type": "summary_text", "text": "先分析时间轴"}],
            },
            {
                "type": "message",
                "content": [
                    {
                        "type": "output_text",
                        "text": "<think>内部思路</think>{\"teaser\":\"看点\"}",
                    }
                ],
            },
        ]
    }
    text, reasoning = extract_responses_output(fake_resp)
    assert text == '{"teaser":"看点"}'
    assert "先分析时间轴" in reasoning
    assert "内部思路" in reasoning


@pytest.mark.asyncio
async def test_responses_api_direct_and_auto_fallback(app_client):
    # 1. Auto fallback when /chat/completions returns 404
    cfg_auto = ResolvedLlmConfig(
        base_url="https://responses-only.example.com/v1",
        api_key="sk-test",
        model="gpt-5",
        api_format="auto",
        thinking_mode="enabled",
        reasoning_effort="medium",
    )
    fake_fallback = _FakeLlmClient(
        reply_content="OK",
        reasoning_content="自动回退思考过程",
        chat_error=_FakeHttpError("404 Not Found: use /v1/responses", 404),
    )
    res = await create_llm_completion(
        fake_fallback,  # type: ignore[arg-type]
        cfg_auto,
        messages=[{"role": "user", "content": "ping"}],
        max_tokens=128,
    )
    assert res.api_format_used == "responses"
    assert res.content == "OK"
    assert "自动回退" in res.reasoning
    assert len(fake_fallback.completions.calls) == 1
    assert len(fake_fallback.responses.calls) == 1
    assert fake_fallback.responses.calls[0]["extra_body"] == {"reasoning": {"effort": "medium"}}

    # 2. Auth error (401) should NOT fall back
    fake_auth_err = _FakeLlmClient(
        reply_content="OK",
        chat_error=_FakeHttpError("401 Unauthorized", 401),
    )
    with pytest.raises(_FakeHttpError):
        await create_llm_completion(
            fake_auth_err,  # type: ignore[arg-type]
            cfg_auto,
            messages=[{"role": "user", "content": "ping"}],
        )
    assert len(fake_auth_err.responses.calls) == 0

    # 3. Direct responses mode persisted via DB and tested via probe_llm_connection
    factory = get_session_factory()
    async with factory() as session:
        await update_llm_config(
            session,
            LlmConfigUpdate(
                base_url="https://gateway.example.com/v1/responses",
                api_format="responses",
                api_key="sk-resp-only",
                model="o3-pro",
                thinking_mode="enabled",
                reasoning_effort="low",
                max_tokens=2048,
            ),
        )
        fake_direct = _FakeLlmClient(reply_content="OK", reasoning_content="直接命中 responses")
        test_res = await probe_llm_connection(
            session,
            LlmTestRequest(),
            llm_client=fake_direct,  # type: ignore[arg-type]
        )
        assert test_res.ok is True
        assert test_res.api_format_used == "responses"
        assert len(fake_direct.completions.calls) == 0
        assert len(fake_direct.responses.calls) == 1
        assert fake_direct.responses.calls[0]["max_output_tokens"] == 256
        assert fake_direct.responses.calls[0]["extra_body"] == {"reasoning": {"effort": "low"}}


def test_format_llm_error_includes_url_and_raw_text():
    import httpx
    import openai

    req = httpx.Request("POST", "https://vip-sg.freemodel.dev/v1/responses")
    resp = httpx.Response(400, request=req, text="Stream must be set to true")
    err = openai.BadRequestError("Error code: 400", response=resp, body=None)
    formatted = format_llm_error(err)
    assert "HTTP 400" in formatted
    assert "https://vip-sg.freemodel.dev/v1/responses" in formatted
    assert "Stream must be set to true" in formatted


class _FakeAsyncEventStream:
    def __init__(self, events: list[dict]):
        self._events = list(events)

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self._events:
            raise StopAsyncIteration
        return self._events.pop(0)


@pytest.mark.asyncio
async def test_responses_api_codex_400_streaming_adaptation():
    calls: list[dict] = []

    class _CodexStrictResponses:
        async def create(self, **kwargs):
            calls.append(dict(kwargs))
            if "max_output_tokens" in kwargs:
                raise _FakeHttpError("Unsupported parameter: max_output_tokens", 400)
            if not kwargs.get("stream"):
                raise _FakeHttpError("Stream must be set to true", 400)
            if kwargs.get("store") is not False:
                raise _FakeHttpError("Store must be set to false", 400)
            return _FakeAsyncEventStream(
                [
                    {"type": "response.reasoning_summary_text.delta", "delta": "推理步骤"},
                    {"type": "response.output_text.delta", "delta": "O"},
                    {"type": "response.output_text.delta", "delta": "K"},
                    {
                        "type": "response.completed",
                        "response": {
                            "model": kwargs["model"],
                            "output": [
                                {
                                    "type": "reasoning",
                                    "summary": [{"type": "summary_text", "text": "推理步骤"}],
                                },
                                {
                                    "type": "message",
                                    "content": [{"type": "output_text", "text": "OK"}],
                                },
                            ],
                        },
                    },
                ]
            )

    fake_client = SimpleNamespace(responses=_CodexStrictResponses())
    cfg = ResolvedLlmConfig(
        base_url="https://vip-sg.freemodel.dev/v1/responses",
        api_key="sk-test",
        model="gpt-5-codex",
        api_format="responses",
    )
    res = await create_llm_completion(
        fake_client,  # type: ignore[arg-type]
        cfg,
        messages=[{"role": "user", "content": "请仅回复 OK"}],
        max_tokens=64,
    )
    assert res.content == "OK"
    assert res.reasoning == "推理步骤"
    assert res.api_format_used == "responses"
    assert res.effective_params.get("stream") is True
    assert len(calls) == 4
    assert calls[-1]["stream"] is True
    assert calls[-1]["store"] is False
    assert "max_output_tokens" not in calls[-1]
    assert calls[-1]["instructions"]


@pytest.mark.asyncio
async def test_responses_api_opaque_400_falls_back_to_codex_profile():
    calls: list[dict] = []

    class _Opaque400Responses:
        async def create(self, **kwargs):
            calls.append(dict(kwargs))
            if not kwargs.get("stream") or kwargs.get("store") is not False:
                raise _FakeHttpError("Error code: 400", 400)
            return _FakeAsyncEventStream(
                [
                    {"type": "response.output_text.delta", "delta": "OK"},
                ]
            )

    fake_client = SimpleNamespace(responses=_Opaque400Responses())
    cfg = ResolvedLlmConfig(
        base_url="https://vip-sg.freemodel.dev/v1/responses",
        api_key="sk-test",
        model="gpt-5-codex",
        api_format="responses",
    )
    res = await create_llm_completion(
        fake_client,  # type: ignore[arg-type]
        cfg,
        messages=[{"role": "user", "content": "ping"}],
        max_tokens=64,
    )
    assert res.content == "OK"
    assert len(calls) == 2
    assert calls[1]["stream"] is True
    assert calls[1]["store"] is False
    assert calls[1]["input"][0]["content"][0]["type"] == "input_text"
