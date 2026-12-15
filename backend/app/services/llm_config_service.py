import logging
import re
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal
from urllib.parse import urlparse

from openai import AsyncOpenAI
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.core.crypto import decrypt_json, encrypt_json
from app.models.setting import SystemSetting
from app.schemas.settings import (
    LlmConfigOut,
    LlmConfigUpdate,
    LlmModelsRequest,
    LlmModelsResult,
    LlmTestRequest,
    LlmTestResult,
    ReasoningEffort,
    ThinkingMode,
    ThinkingProtocol,
)

logger = logging.getLogger("yuka.services.llm_config")

LLM_SETTING_KEY = "llm"

_THINK_TAG_RE = re.compile(r"<think>(.*?)</think>", flags=re.DOTALL | re.IGNORECASE)
_UNCLOSED_THINK_RE = re.compile(r"<think>.*$", flags=re.DOTALL | re.IGNORECASE)
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "host.docker.internal", "ollama"}

VALID_THINKING_MODES: set[str] = {"auto", "enabled", "disabled"}
VALID_THINKING_PROTOCOLS: set[str] = {"auto", "openai_reasoning", "dashscope", "volcengine"}
VALID_REASONING_EFFORTS: set[str] = {"", "minimal", "low", "medium", "high"}


@dataclass
class ResolvedLlmConfig:
    base_url: str
    api_key: str
    model: str
    thinking_mode: ThinkingMode = "auto"
    thinking_protocol: ThinkingProtocol = "auto"
    reasoning_effort: ReasoningEffort = ""
    timeout: int = 60
    temperature: float | None = None
    max_tokens: int = 1200
    map_max_tokens: int = 500
    system_prompt: str = ""
    extra_body: dict[str, Any] = field(default_factory=dict)
    api_key_source: Literal["db", "env", "none"] = "none"
    source: Literal["db", "env"] = "env"
    updated_at: datetime | None = None


def mask_api_key(api_key: str) -> str:
    cleaned = (api_key or "").strip()
    if not cleaned:
        return ""
    if len(cleaned) <= 8:
        return f"••••{cleaned[-2:]}" if len(cleaned) > 2 else "••••"
    return f"{cleaned[:4]}••••{cleaned[-4:]}"


def _is_local_endpoint(base_url: str) -> bool:
    try:
        host = (urlparse(base_url).hostname or "").lower()
        return host in _LOCAL_HOSTS
    except ValueError:
        return False


def detect_thinking_protocol(base_url: str, model: str) -> str:
    url_l = (base_url or "").lower()
    model_l = (model or "").lower()

    if any(k in url_l for k in ("dashscope", "siliconflow", "modelscope")) or model_l.startswith(
        "qwen"
    ):
        return "dashscope"

    if any(k in url_l for k in ("volces", "bigmodel", "zhipu", "deepseek")) or any(
        k in model_l for k in ("doubao", "glm-", "deepseek")
    ):
        return "volcengine"

    if any(
        k in url_l
        for k in ("api.openai.com", "generativelanguage.googleapis.com", "openrouter.ai")
    ) or re.match(r"^(o[134]|gpt-5|gemini-2\.5|gemini-3)", model_l):
        return "openai_reasoning"

    return "dashscope"


def resolve_thinking_protocol(config: ResolvedLlmConfig) -> str:
    if config.thinking_protocol != "auto":
        return config.thinking_protocol
    return detect_thinking_protocol(config.base_url, config.model)


def compute_thinking_extra_body(config: ResolvedLlmConfig) -> dict[str, Any]:
    """Build provider-compatible request body fields for thinking/reasoning control."""
    if config.thinking_mode == "auto":
        return {}

    enabled = config.thinking_mode == "enabled"
    protocol = resolve_thinking_protocol(config)

    if protocol == "dashscope":
        return {"enable_thinking": enabled}
    if protocol == "volcengine":
        return {"thinking": {"type": "enabled" if enabled else "disabled"}}
    if protocol == "openai_reasoning":
        if enabled:
            effort = config.reasoning_effort or "medium"
            return {"reasoning_effort": effort}
        return {"reasoning_effort": "none"}
    return {}


def build_chat_completion_kwargs(
    config: ResolvedLlmConfig,
    *,
    messages: list[dict[str, str]],
    max_tokens: int | None = None,
) -> dict[str, Any]:
    final_messages = list(messages)
    if config.system_prompt.strip():
        final_messages = [{"role": "system", "content": config.system_prompt.strip()}, *final_messages]

    kwargs: dict[str, Any] = {
        "model": config.model,
        "messages": final_messages,
        "max_tokens": max_tokens if max_tokens is not None else config.max_tokens,
    }
    if config.temperature is not None:
        kwargs["temperature"] = config.temperature

    merged_extra: dict[str, Any] = {}
    merged_extra.update(compute_thinking_extra_body(config))
    if isinstance(config.extra_body, dict) and config.extra_body:
        merged_extra.update(config.extra_body)
    if merged_extra:
        kwargs["extra_body"] = merged_extra
    return kwargs


def strip_think_tags(text: str) -> str:
    if not text:
        return ""
    cleaned = _THINK_TAG_RE.sub("", text)
    cleaned = _UNCLOSED_THINK_RE.sub("", cleaned)
    return cleaned.strip()


def extract_reasoning_and_content(message: Any) -> tuple[str, str]:
    raw_content = getattr(message, "content", None) or ""
    if not isinstance(raw_content, str):
        raw_content = str(raw_content)

    reasoning_parts: list[str] = []
    for attr in ("reasoning_content", "reasoning"):
        val = getattr(message, attr, None)
        if isinstance(val, str) and val.strip():
            reasoning_parts.append(val.strip())

    model_extra = getattr(message, "model_extra", None)
    if isinstance(model_extra, dict):
        for key in ("reasoning_content", "reasoning"):
            val = model_extra.get(key)
            if isinstance(val, str) and val.strip() and val.strip() not in reasoning_parts:
                reasoning_parts.append(val.strip())

    inline_thinks = [m.strip() for m in _THINK_TAG_RE.findall(raw_content) if m.strip()]
    for chunk in inline_thinks:
        if chunk not in reasoning_parts:
            reasoning_parts.append(chunk)

    clean_content = strip_think_tags(raw_content)
    return clean_content, "\n\n".join(reasoning_parts).strip()


def build_llm_client(config: ResolvedLlmConfig) -> AsyncOpenAI:
    api_key = (config.api_key or "").strip()
    if not api_key:
        if _is_local_endpoint(config.base_url):
            api_key = "local-no-key"
        else:
            raise RuntimeError("未配置大模型 API Key，请先在后台「大模型配置」中填写或设置 YUKA_LLM_API_KEY")
    return AsyncOpenAI(
        api_key=api_key,
        base_url=config.base_url,
        timeout=config.timeout,
    )


def _default_env_config() -> ResolvedLlmConfig:
    settings = get_settings()
    env_key = (settings.llm_api_key or "").strip()
    env_thinking = (settings.llm_thinking_mode or "auto").strip().lower()
    if env_thinking not in VALID_THINKING_MODES:
        env_thinking = "auto"
    return ResolvedLlmConfig(
        base_url=settings.llm_base_url,
        api_key=env_key,
        model=settings.llm_model,
        thinking_mode=env_thinking,  # type: ignore[arg-type]
        thinking_protocol="auto",
        reasoning_effort="",
        timeout=settings.llm_timeout,
        temperature=None,
        max_tokens=1200,
        map_max_tokens=500,
        system_prompt="",
        extra_body={},
        api_key_source="env" if env_key else "none",
        source="env",
        updated_at=None,
    )


async def get_llm_config(session: AsyncSession) -> ResolvedLlmConfig:
    base = _default_env_config()
    row = await session.get(SystemSetting, LLM_SETTING_KEY)
    if row is None:
        return base

    data = dict(row.value_json or {})
    secrets = decrypt_json(row.secret_enc)
    db_api_key = str(secrets.get("api_key") or "").strip()
    if db_api_key:
        api_key = db_api_key
        api_key_source: Literal["db", "env", "none"] = "db"
    elif base.api_key:
        api_key = base.api_key
        api_key_source = "env"
    else:
        api_key = ""
        api_key_source = "none"

    thinking_mode = str(data.get("thinking_mode") or base.thinking_mode)
    if thinking_mode not in VALID_THINKING_MODES:
        thinking_mode = "auto"

    thinking_protocol = str(data.get("thinking_protocol") or "auto")
    if thinking_protocol not in VALID_THINKING_PROTOCOLS:
        thinking_protocol = "auto"

    reasoning_effort = str(data.get("reasoning_effort") or "")
    if reasoning_effort not in VALID_REASONING_EFFORTS:
        reasoning_effort = ""

    raw_temp = data.get("temperature")
    temperature: float | None = None
    if raw_temp is not None and raw_temp != "":
        try:
            temperature = float(raw_temp)
        except (TypeError, ValueError):
            temperature = None

    raw_extra = data.get("extra_body")
    extra_body = dict(raw_extra) if isinstance(raw_extra, dict) else {}

    return ResolvedLlmConfig(
        base_url=str(data.get("base_url") or base.base_url).strip(),
        api_key=api_key,
        model=str(data.get("model") or base.model).strip(),
        thinking_mode=thinking_mode,  # type: ignore[arg-type]
        thinking_protocol=thinking_protocol,  # type: ignore[arg-type]
        reasoning_effort=reasoning_effort,  # type: ignore[arg-type]
        timeout=int(data.get("timeout") or base.timeout),
        temperature=temperature,
        max_tokens=int(data.get("max_tokens") or base.max_tokens),
        map_max_tokens=int(data.get("map_max_tokens") or base.map_max_tokens),
        system_prompt=str(data.get("system_prompt") or ""),
        extra_body=extra_body,
        api_key_source=api_key_source,
        source="db",
        updated_at=row.updated_at,
    )


def llm_config_to_out(config: ResolvedLlmConfig) -> LlmConfigOut:
    return LlmConfigOut(
        base_url=config.base_url,
        model=config.model,
        has_api_key=bool(config.api_key),
        api_key_masked=mask_api_key(config.api_key),
        api_key_source=config.api_key_source,
        source=config.source,
        thinking_mode=config.thinking_mode,
        thinking_protocol=config.thinking_protocol,
        resolved_thinking_protocol=resolve_thinking_protocol(config),
        reasoning_effort=config.reasoning_effort,
        timeout=config.timeout,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        map_max_tokens=config.map_max_tokens,
        system_prompt=config.system_prompt,
        extra_body=config.extra_body,
        effective_thinking_params=compute_thinking_extra_body(config),
        updated_at=config.updated_at,
    )


async def update_llm_config(session: AsyncSession, body: LlmConfigUpdate) -> ResolvedLlmConfig:
    row = await session.get(SystemSetting, LLM_SETTING_KEY)
    existing_secrets = decrypt_json(row.secret_enc) if row else {}

    if body.clear_api_key:
        new_secrets: dict[str, Any] = {}
    elif body.api_key is not None and body.api_key.strip():
        new_secrets = {"api_key": body.api_key.strip()}
    else:
        new_secrets = existing_secrets

    value_json = {
        "base_url": body.base_url.strip(),
        "model": body.model.strip(),
        "thinking_mode": body.thinking_mode,
        "thinking_protocol": body.thinking_protocol,
        "reasoning_effort": body.reasoning_effort,
        "timeout": body.timeout,
        "temperature": body.temperature,
        "max_tokens": body.max_tokens,
        "map_max_tokens": body.map_max_tokens,
        "system_prompt": body.system_prompt,
        "extra_body": body.extra_body,
    }
    secret_enc = encrypt_json(new_secrets) if new_secrets else ""

    if row is None:
        row = SystemSetting(
            key=LLM_SETTING_KEY,
            value_json=value_json,
            secret_enc=secret_enc,
        )
        session.add(row)
    else:
        row.value_json = value_json
        row.secret_enc = secret_enc

    await session.commit()
    await session.refresh(row)
    return await get_llm_config(session)


async def reset_llm_config(session: AsyncSession) -> ResolvedLlmConfig:
    row = await session.get(SystemSetting, LLM_SETTING_KEY)
    if row is not None:
        await session.delete(row)
        await session.commit()
    return await get_llm_config(session)


def _merge_test_overrides(base: ResolvedLlmConfig, req: LlmTestRequest) -> ResolvedLlmConfig:
    fields_set = req.model_fields_set
    api_key = base.api_key
    api_key_source = base.api_key_source
    if req.clear_api_key:
        env_key = (get_settings().llm_api_key or "").strip()
        api_key = env_key
        api_key_source = "env" if env_key else "none"
    elif req.api_key is not None and req.api_key.strip():
        api_key = req.api_key.strip()
        api_key_source = "db"

    return ResolvedLlmConfig(
        base_url=(req.base_url or base.base_url).strip(),
        api_key=api_key,
        model=(req.model or base.model).strip(),
        thinking_mode=req.thinking_mode if req.thinking_mode is not None else base.thinking_mode,
        thinking_protocol=(
            req.thinking_protocol if req.thinking_protocol is not None else base.thinking_protocol
        ),
        reasoning_effort=(
            req.reasoning_effort if req.reasoning_effort is not None else base.reasoning_effort
        ),
        timeout=req.timeout if req.timeout is not None else base.timeout,
        temperature=(req.temperature if "temperature" in fields_set else base.temperature),
        max_tokens=req.max_tokens if req.max_tokens is not None else base.max_tokens,
        map_max_tokens=base.map_max_tokens,
        system_prompt=req.system_prompt if req.system_prompt is not None else base.system_prompt,
        extra_body=req.extra_body if req.extra_body is not None else base.extra_body,
        api_key_source=api_key_source,
        source=base.source,
        updated_at=base.updated_at,
    )


async def test_llm_connection(
    session: AsyncSession,
    req: LlmTestRequest,
    *,
    llm_client: AsyncOpenAI | None = None,
) -> LlmTestResult:
    base = await get_llm_config(session)
    config = _merge_test_overrides(base, req)
    effective_params = dict(compute_thinking_extra_body(config))
    if config.extra_body:
        effective_params.update(config.extra_body)

    started = time.perf_counter()
    try:
        client = llm_client or build_llm_client(config)
        test_max_tokens = 256 if config.thinking_mode == "enabled" else 64
        kwargs = build_chat_completion_kwargs(
            config,
            messages=[{"role": "user", "content": "请仅回复 OK"}],
            max_tokens=min(config.max_tokens, test_max_tokens),
        )
        resp = await client.chat.completions.create(**kwargs)
        latency_ms = int((time.perf_counter() - started) * 1000)
        message = resp.choices[0].message if resp.choices else None
        content, reasoning = extract_reasoning_and_content(message) if message else ("", "")
        returned_model = getattr(resp, "model", None) or config.model
        return LlmTestResult(
            ok=True,
            latency_ms=latency_ms,
            model=returned_model,
            reply_preview=content[:240],
            reasoning_preview=reasoning[:500],
            effective_params=effective_params,
            error="",
        )
    except Exception as exc:
        latency_ms = int((time.perf_counter() - started) * 1000)
        logger.warning("LLM connectivity test failed: %s", exc)
        return LlmTestResult(
            ok=False,
            latency_ms=latency_ms,
            model=config.model,
            effective_params=effective_params,
            error=str(exc),
        )


async def fetch_llm_models(
    session: AsyncSession,
    req: LlmModelsRequest,
    *,
    llm_client: AsyncOpenAI | None = None,
) -> LlmModelsResult:
    base = await get_llm_config(session)
    config = ResolvedLlmConfig(
        base_url=(req.base_url or base.base_url).strip(),
        api_key=(req.api_key.strip() if req.api_key and req.api_key.strip() else base.api_key),
        model=base.model,
        timeout=req.timeout or min(base.timeout, 30),
    )
    try:
        client = llm_client or build_llm_client(config)
        resp = await client.models.list()
        model_ids = sorted({m.id for m in getattr(resp, "data", []) if getattr(m, "id", None)})
        return LlmModelsResult(models=model_ids)
    except Exception as exc:
        logger.warning("Failed to fetch model list from %s: %s", config.base_url, exc)
        return LlmModelsResult(models=[], error=str(exc))
