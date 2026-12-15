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
    ApiFormat,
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

VALID_API_FORMATS: set[str] = {"auto", "chat_completions", "responses"}
VALID_THINKING_MODES: set[str] = {"auto", "enabled", "disabled"}
VALID_THINKING_PROTOCOLS: set[str] = {"auto", "openai_reasoning", "dashscope", "volcengine"}
VALID_REASONING_EFFORTS: set[str] = {"", "minimal", "low", "medium", "high"}


@dataclass
class ResolvedLlmConfig:
    base_url: str
    api_key: str
    model: str
    api_format: ApiFormat = "auto"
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


@dataclass
class LlmCallResult:
    content: str
    reasoning: str
    model: str
    api_format_used: Literal["chat_completions", "responses"]
    effective_params: dict[str, Any] = field(default_factory=dict)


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


def normalize_llm_endpoint(
    base_url: str, api_format: ApiFormat = "auto"
) -> tuple[str, Literal["chat_completions", "responses"], bool]:
    """Normalize a user-provided base_url and determine primary API format + fallback flag.

    Handles full endpoint URLs such as `.../v1/responses` or `.../v1/chat/completions`
    without double-appending path segments.
    """
    raw = (base_url or "").strip()
    trimmed = raw.rstrip("/")
    lower = trimmed.lower()

    if lower.endswith("/responses"):
        root = trimmed[: -len("/responses")]
        primary: Literal["chat_completions", "responses"] = (
            "responses" if api_format == "auto" else api_format
        )
        return root, primary, False

    if lower.endswith("/chat/completions"):
        root = trimmed[: -len("/chat/completions")]
        primary = "chat_completions" if api_format == "auto" else api_format
        return root, primary, False

    if api_format == "responses":
        return raw, "responses", False
    if api_format == "chat_completions":
        return raw, "chat_completions", False
    return raw, "chat_completions", True


def detect_thinking_protocol(
    base_url: str,
    model: str,
    *,
    api_format: Literal["chat_completions", "responses"] = "chat_completions",
) -> str:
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

    if api_format == "responses":
        return "openai_reasoning"

    return "dashscope"


def resolve_thinking_protocol(
    config: ResolvedLlmConfig,
    *,
    api_format: Literal["chat_completions", "responses"] | None = None,
) -> str:
    if config.thinking_protocol != "auto":
        return config.thinking_protocol
    effective_format = api_format or normalize_llm_endpoint(config.base_url, config.api_format)[1]
    return detect_thinking_protocol(config.base_url, config.model, api_format=effective_format)


def compute_thinking_extra_body(
    config: ResolvedLlmConfig,
    *,
    api_format: Literal["chat_completions", "responses"] | None = None,
) -> dict[str, Any]:
    """Build provider-compatible request body fields for thinking/reasoning control."""
    if config.thinking_mode == "auto":
        return {}

    effective_format = api_format or normalize_llm_endpoint(config.base_url, config.api_format)[1]
    enabled = config.thinking_mode == "enabled"
    protocol = resolve_thinking_protocol(config, api_format=effective_format)

    if protocol == "dashscope":
        return {"enable_thinking": enabled}
    if protocol == "volcengine":
        return {"thinking": {"type": "enabled" if enabled else "disabled"}}
    if protocol == "openai_reasoning":
        effort = (config.reasoning_effort or "medium") if enabled else "none"
        if effective_format == "responses":
            return {"reasoning": {"effort": effort}}
        return {"reasoning_effort": effort}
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
    merged_extra.update(compute_thinking_extra_body(config, api_format="chat_completions"))
    if isinstance(config.extra_body, dict) and config.extra_body:
        merged_extra.update(config.extra_body)
    if merged_extra:
        kwargs["extra_body"] = merged_extra
    return kwargs


def build_responses_kwargs(
    config: ResolvedLlmConfig,
    *,
    messages: list[dict[str, str]],
    max_tokens: int | None = None,
) -> dict[str, Any]:
    instructions_parts: list[str] = []
    if config.system_prompt.strip():
        instructions_parts.append(config.system_prompt.strip())

    input_items: list[dict[str, str]] = []
    for msg in messages:
        role = str(msg.get("role") or "user")
        content = str(msg.get("content") or "")
        if role == "system":
            if content.strip():
                instructions_parts.append(content.strip())
        else:
            input_items.append({"role": role, "content": content})

    kwargs: dict[str, Any] = {
        "model": config.model,
        "input": input_items,
        "instructions": "\n\n".join(instructions_parts) if instructions_parts else "You are a helpful assistant.",
        "max_output_tokens": max_tokens if max_tokens is not None else config.max_tokens,
    }
    if config.temperature is not None:
        kwargs["temperature"] = config.temperature

    merged_extra: dict[str, Any] = {}
    merged_extra.update(compute_thinking_extra_body(config, api_format="responses"))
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


def _get_field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def extract_responses_output(resp: Any) -> tuple[str, str]:
    """Extract clean reply text and reasoning summary from an OpenAI Responses API result."""
    text_parts: list[str] = []
    reasoning_parts: list[str] = []

    output_items = _get_field(resp, "output") or []
    if isinstance(output_items, list):
        for item in output_items:
            item_type = str(_get_field(item, "type") or "")
            if item_type == "reasoning":
                for summary_item in _get_field(item, "summary") or []:
                    s_text = _get_field(summary_item, "text")
                    if isinstance(s_text, str) and s_text.strip():
                        reasoning_parts.append(s_text.strip())
                for content_item in _get_field(item, "content") or []:
                    c_text = _get_field(content_item, "text")
                    if isinstance(c_text, str) and c_text.strip() and c_text.strip() not in reasoning_parts:
                        reasoning_parts.append(c_text.strip())
                extra_r = _get_field(item, "reasoning_content")
                if isinstance(extra_r, str) and extra_r.strip() and extra_r.strip() not in reasoning_parts:
                    reasoning_parts.append(extra_r.strip())
            elif item_type == "message":
                for part in _get_field(item, "content") or []:
                    p_type = str(_get_field(part, "type") or "")
                    p_text = _get_field(part, "text")
                    if p_type in ("output_text", "text", "") and isinstance(p_text, str) and p_text:
                        text_parts.append(p_text)

    raw_text = "\n".join(text_parts).strip()
    if not raw_text:
        sdk_output_text = _get_field(resp, "output_text")
        if isinstance(sdk_output_text, str):
            raw_text = sdk_output_text

    for chunk in _THINK_TAG_RE.findall(raw_text):
        cleaned_chunk = chunk.strip()
        if cleaned_chunk and cleaned_chunk not in reasoning_parts:
            reasoning_parts.append(cleaned_chunk)

    return strip_think_tags(raw_text), "\n\n".join(reasoning_parts).strip()


def _should_fallback_to_responses(exc: Exception) -> bool:
    status_code = getattr(exc, "status_code", None)
    if status_code in (404, 405, 501):
        return True
    msg = format_llm_error(exc).lower()
    if any(
        hint in msg
        for hint in (
            "/responses",
            "v1/responses",
            "responses api",
            "use the responses",
            "not a chat model",
            "does not support chat",
            "chat/completions is not supported",
        )
    ):
        return True
    if "chat/completions" in msg and any(
        w in msg for w in ("404", "not found", "unsupported", "not supported", "invalid url")
    ):
        return True
    return False


async def _call_chat_completions(
    client: AsyncOpenAI,
    config: ResolvedLlmConfig,
    *,
    messages: list[dict[str, str]],
    max_tokens: int | None = None,
) -> LlmCallResult:
    kwargs = build_chat_completion_kwargs(config, messages=messages, max_tokens=max_tokens)
    resp = await client.chat.completions.create(**kwargs)
    message = resp.choices[0].message if getattr(resp, "choices", None) else None
    content, reasoning = extract_reasoning_and_content(message) if message else ("", "")
    returned_model = getattr(resp, "model", None) or config.model
    return LlmCallResult(
        content=content,
        reasoning=reasoning,
        model=returned_model,
        api_format_used="chat_completions",
        effective_params=dict(kwargs.get("extra_body") or {}),
    )


def format_llm_error(exc: Exception) -> str:
    """Extract full HTTP status, target URL, and raw response body from OpenAI/HTTP errors."""
    status_code = getattr(exc, "status_code", None)
    resp = getattr(exc, "response", None)
    if status_code is None and resp is not None:
        status_code = getattr(resp, "status_code", None)

    parts: list[str] = []
    if status_code is not None:
        url_part = ""
        req = getattr(resp, "request", None) if resp is not None else None
        if req is not None:
            url_part = f" ({req.method} {req.url})"
        parts.append(f"HTTP {status_code}{url_part}")

    body = getattr(exc, "body", None)
    raw_text = ""
    if resp is not None:
        try:
            raw_text = (resp.text or "").strip()
        except Exception:
            raw_text = ""

    if body:
        parts.append(str(body))
    elif raw_text:
        parts.append(raw_text[:1000])
    else:
        err_str = str(exc).strip()
        if err_str and (not parts or err_str not in parts[0]):
            parts.append(err_str)

    return " - ".join(parts) if parts else repr(exc)


def _to_canonical_responses_input(input_items: Any) -> Any:
    if not isinstance(input_items, list):
        return input_items
    converted: list[dict[str, Any]] = []
    for item in input_items:
        if not isinstance(item, dict):
            converted.append(item)
            continue
        content = item.get("content")
        role = str(item.get("role") or "user")
        if isinstance(content, str):
            converted.append(
                {
                    "type": "message",
                    "role": role,
                    "content": [{"type": "input_text", "text": content}],
                }
            )
        else:
            converted.append(item)
    return converted


async def _call_responses_stream(
    client: AsyncOpenAI,
    kwargs: dict[str, Any],
    default_model: str,
) -> tuple[str, str, str]:
    stream_kwargs = {**kwargs, "stream": True}
    stream = await client.responses.create(**stream_kwargs)
    if not hasattr(stream, "__aiter__"):
        content, reasoning = extract_responses_output(stream)
        return content, reasoning, str(_get_field(stream, "model") or default_model)

    text_deltas: list[str] = []
    reasoning_deltas: list[str] = []
    completed_resp: Any = None
    returned_model = default_model

    async for event in stream:
        ev_type = str(_get_field(event, "type") or "")
        if ev_type == "response.output_text.delta":
            delta = _get_field(event, "delta")
            if isinstance(delta, str):
                text_deltas.append(delta)
        elif ev_type in (
            "response.reasoning_summary_text.delta",
            "response.reasoning_text.delta",
        ):
            delta = _get_field(event, "delta")
            if isinstance(delta, str):
                reasoning_deltas.append(delta)
        elif ev_type in ("response.completed", "response.done"):
            completed_resp = _get_field(event, "response")
            if completed_resp is not None:
                m = _get_field(completed_resp, "model")
                if m:
                    returned_model = str(m)
        elif ev_type in ("response.failed", "error"):
            err_obj = _get_field(event, "error") or _get_field(
                _get_field(event, "response"), "error"
            )
            raise RuntimeError(f"Responses stream failed: {err_obj}")

    if completed_resp is not None:
        c_text, c_reasoning = extract_responses_output(completed_resp)
        if c_text or c_reasoning:
            return (
                c_text or strip_think_tags("".join(text_deltas)),
                c_reasoning or "".join(reasoning_deltas).strip(),
                returned_model,
            )

    raw_text = "".join(text_deltas)
    inline_thinks = [m.strip() for m in _THINK_TAG_RE.findall(raw_text) if m.strip()]
    all_reasoning = ["".join(reasoning_deltas).strip(), *inline_thinks]
    reasoning_str = "\n\n".join(r for r in all_reasoning if r)
    return strip_think_tags(raw_text), reasoning_str, returned_model


def _adapt_responses_kwargs_for_400(
    kwargs: dict[str, Any],
    err_lower: str,
    *,
    use_stream: bool,
    tried_codex_profile: bool,
) -> tuple[bool, bool, bool]:
    """Adjust Responses API kwargs based on a 400 error message.

    Returns `(changed, new_use_stream, new_tried_codex_profile)`.
    """
    changed = False
    new_stream = use_stream

    if not new_stream and "stream" in err_lower and any(
        w in err_lower for w in ("true", "required", "must", "only", "support")
    ):
        new_stream = True
        changed = True

    if "store" in err_lower and "false" in err_lower and kwargs.get("store") is not False:
        kwargs["store"] = False
        changed = True

    if "max_output_tokens" in err_lower and "max_output_tokens" in kwargs:
        kwargs.pop("max_output_tokens", None)
        changed = True

    if "temperature" in err_lower and "temperature" in kwargs:
        kwargs.pop("temperature", None)
        changed = True

    if ("input_text" in err_lower or ("content" in err_lower and "array" in err_lower)) and isinstance(
        kwargs.get("input"), list
    ):
        converted = _to_canonical_responses_input(kwargs["input"])
        if converted != kwargs["input"]:
            kwargs["input"] = converted
            changed = True

    if ("reasoning" in err_lower or "effort" in err_lower) and isinstance(
        kwargs.get("extra_body"), dict
    ):
        extra = dict(kwargs["extra_body"])
        if "reasoning" in extra:
            extra.pop("reasoning", None)
            if extra:
                kwargs["extra_body"] = extra
            else:
                kwargs.pop("extra_body", None)
            changed = True

    if changed:
        return True, new_stream, tried_codex_profile

    # Opaque 400 (e.g., Codex-backed /v1/responses relay returning bare 400):
    # try once with Codex-compatible streaming profile (stream=True, store=False, no max_output_tokens)
    if not tried_codex_profile:
        kwargs["store"] = False
        kwargs.pop("max_output_tokens", None)
        kwargs.pop("temperature", None)
        kwargs["input"] = _to_canonical_responses_input(kwargs.get("input"))
        return True, True, True

    return False, new_stream, tried_codex_profile


async def _call_responses(
    client: AsyncOpenAI,
    config: ResolvedLlmConfig,
    *,
    messages: list[dict[str, str]],
    max_tokens: int | None = None,
) -> LlmCallResult:
    kwargs = build_responses_kwargs(config, messages=messages, max_tokens=max_tokens)
    use_stream = False
    tried_codex_profile = False
    first_exc: Exception | None = None

    for _ in range(5):
        try:
            if use_stream:
                content, reasoning, returned_model = await _call_responses_stream(
                    client, kwargs, config.model
                )
            else:
                resp = await client.responses.create(**kwargs)
                content, reasoning = extract_responses_output(resp)
                returned_model = str(_get_field(resp, "model") or config.model)
            effective_params = dict(kwargs.get("extra_body") or {})
            if use_stream:
                effective_params["stream"] = True
            return LlmCallResult(
                content=content,
                reasoning=reasoning,
                model=returned_model,
                api_format_used="responses",
                effective_params=effective_params,
            )
        except Exception as exc:
            status_code = getattr(exc, "status_code", None)
            if status_code is None and getattr(exc, "response", None) is not None:
                status_code = getattr(exc.response, "status_code", None)
            if status_code != 400:
                raise
            if first_exc is None:
                first_exc = exc
            err_lower = format_llm_error(exc).lower()
            changed, use_stream, tried_codex_profile = _adapt_responses_kwargs_for_400(
                kwargs,
                err_lower,
                use_stream=use_stream,
                tried_codex_profile=tried_codex_profile,
            )
            if not changed:
                raise first_exc from None
            logger.info(
                "Retrying Responses API for %s with adapted kwargs (stream=%s, keys=%s)",
                config.base_url,
                use_stream,
                sorted(kwargs.keys()),
            )

    if first_exc is not None:
        raise first_exc
    raise RuntimeError("Responses API call failed after retries")


async def create_llm_completion(
    client: AsyncOpenAI,
    config: ResolvedLlmConfig,
    *,
    messages: list[dict[str, str]],
    max_tokens: int | None = None,
) -> LlmCallResult:
    """Invoke LLM using either Chat Completions or Responses API, with optional auto fallback."""
    _, primary_format, allow_fallback = normalize_llm_endpoint(config.base_url, config.api_format)

    if primary_format == "responses":
        return await _call_responses(client, config, messages=messages, max_tokens=max_tokens)

    try:
        return await _call_chat_completions(client, config, messages=messages, max_tokens=max_tokens)
    except Exception as exc:
        if allow_fallback and _should_fallback_to_responses(exc) and hasattr(client, "responses"):
            logger.info(
                "Chat Completions unavailable for %s (%s); falling back to Responses API",
                config.base_url,
                exc,
            )
            return await _call_responses(client, config, messages=messages, max_tokens=max_tokens)
        raise


def build_llm_client(config: ResolvedLlmConfig) -> AsyncOpenAI:
    normalized_url, _, _ = normalize_llm_endpoint(config.base_url, config.api_format)
    api_key = (config.api_key or "").strip()
    if not api_key:
        if _is_local_endpoint(normalized_url):
            api_key = "local-no-key"
        else:
            raise RuntimeError("未配置大模型 API Key，请先在后台「大模型配置」中填写或设置 YUKA_LLM_API_KEY")
    return AsyncOpenAI(
        api_key=api_key,
        base_url=normalized_url,
        timeout=config.timeout,
    )


def _default_env_config() -> ResolvedLlmConfig:
    settings = get_settings()
    env_key = (settings.llm_api_key or "").strip()
    env_api_format = (settings.llm_api_format or "auto").strip().lower()
    if env_api_format not in VALID_API_FORMATS:
        env_api_format = "auto"
    env_thinking = (settings.llm_thinking_mode or "auto").strip().lower()
    if env_thinking not in VALID_THINKING_MODES:
        env_thinking = "auto"
    return ResolvedLlmConfig(
        base_url=settings.llm_base_url,
        api_key=env_key,
        model=settings.llm_model,
        api_format=env_api_format,  # type: ignore[arg-type]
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

    api_format = str(data.get("api_format") or base.api_format)
    if api_format not in VALID_API_FORMATS:
        api_format = "auto"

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
        api_format=api_format,  # type: ignore[arg-type]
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
    _, resolved_api_format, _ = normalize_llm_endpoint(config.base_url, config.api_format)
    return LlmConfigOut(
        base_url=config.base_url,
        api_format=config.api_format,
        resolved_api_format=resolved_api_format,
        model=config.model,
        has_api_key=bool(config.api_key),
        api_key_masked=mask_api_key(config.api_key),
        api_key_source=config.api_key_source,
        source=config.source,
        thinking_mode=config.thinking_mode,
        thinking_protocol=config.thinking_protocol,
        resolved_thinking_protocol=resolve_thinking_protocol(config, api_format=resolved_api_format),
        reasoning_effort=config.reasoning_effort,
        timeout=config.timeout,
        temperature=config.temperature,
        max_tokens=config.max_tokens,
        map_max_tokens=config.map_max_tokens,
        system_prompt=config.system_prompt,
        extra_body=config.extra_body,
        effective_thinking_params=compute_thinking_extra_body(config, api_format=resolved_api_format),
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
        "api_format": body.api_format,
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
        api_format=req.api_format if req.api_format is not None else base.api_format,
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
    _, primary_format, _ = normalize_llm_endpoint(config.base_url, config.api_format)
    fallback_params = dict(compute_thinking_extra_body(config, api_format=primary_format))
    if config.extra_body:
        fallback_params.update(config.extra_body)

    started = time.perf_counter()
    try:
        client = llm_client or build_llm_client(config)
        test_max_tokens = 256 if config.thinking_mode == "enabled" else 64
        result = await create_llm_completion(
            client,
            config,
            messages=[{"role": "user", "content": "请仅回复 OK"}],
            max_tokens=min(config.max_tokens, test_max_tokens),
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
        return LlmTestResult(
            ok=True,
            latency_ms=latency_ms,
            model=result.model,
            api_format_used=result.api_format_used,
            reply_preview=result.content[:240],
            reasoning_preview=result.reasoning[:500],
            effective_params=result.effective_params,
            error="",
        )
    except Exception as exc:
        latency_ms = int((time.perf_counter() - started) * 1000)
        detail = format_llm_error(exc)
        logger.warning("LLM connectivity test failed: %s", detail)
        return LlmTestResult(
            ok=False,
            latency_ms=latency_ms,
            model=config.model,
            api_format_used=primary_format,
            effective_params=fallback_params,
            error=detail,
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
        api_format=base.api_format,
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
        detail = format_llm_error(exc)
        logger.warning("Failed to fetch model list from %s: %s", config.base_url, detail)
        return LlmModelsResult(models=[], error=detail)
