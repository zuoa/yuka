from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

ApiFormat = Literal["auto", "chat_completions", "responses"]
ThinkingMode = Literal["auto", "enabled", "disabled"]
ThinkingProtocol = Literal["auto", "openai_reasoning", "dashscope", "volcengine"]
ReasoningEffort = Literal["", "minimal", "low", "medium", "high"]


def _validate_http_url(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("API 地址不能为空")
    if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
        raise ValueError("API 地址必须以 http:// 或 https:// 开头")
    return cleaned


class LlmConfigUpdate(BaseModel):
    base_url: str = Field(..., min_length=1, max_length=500)
    api_format: ApiFormat = "auto"
    api_key: str | None = Field(default=None, max_length=1000)
    clear_api_key: bool = False
    model: str = Field(..., min_length=1, max_length=200)
    thinking_mode: ThinkingMode = "auto"
    thinking_protocol: ThinkingProtocol = "auto"
    reasoning_effort: ReasoningEffort = ""
    timeout: int = Field(default=60, ge=5, le=600)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    max_tokens: int = Field(default=1200, ge=128, le=32768)
    map_max_tokens: int = Field(default=500, ge=128, le=16384)
    system_prompt: str = Field(default="", max_length=4000)
    extra_body: dict[str, Any] = Field(default_factory=dict)

    @field_validator("base_url")
    @classmethod
    def check_base_url(cls, value: str) -> str:
        return _validate_http_url(value)

    @field_validator("model")
    @classmethod
    def check_model(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("模型名称不能为空")
        return cleaned


class LlmConfigOut(BaseModel):
    base_url: str
    api_format: ApiFormat
    resolved_api_format: str
    model: str
    has_api_key: bool
    api_key_masked: str
    api_key_source: Literal["db", "env", "none"]
    source: Literal["db", "env"]
    thinking_mode: ThinkingMode
    thinking_protocol: ThinkingProtocol
    resolved_thinking_protocol: str
    reasoning_effort: ReasoningEffort
    timeout: int
    temperature: float | None = None
    max_tokens: int
    map_max_tokens: int
    system_prompt: str
    extra_body: dict[str, Any] = Field(default_factory=dict)
    effective_thinking_params: dict[str, Any] = Field(default_factory=dict)
    updated_at: datetime | None = None


class LlmTestRequest(BaseModel):
    base_url: str | None = Field(default=None, max_length=500)
    api_format: ApiFormat | None = None
    api_key: str | None = Field(default=None, max_length=1000)
    clear_api_key: bool = False
    model: str | None = Field(default=None, max_length=200)
    thinking_mode: ThinkingMode | None = None
    thinking_protocol: ThinkingProtocol | None = None
    reasoning_effort: ReasoningEffort | None = None
    timeout: int | None = Field(default=None, ge=5, le=600)
    temperature: float | None = Field(default=None, ge=0.0, le=2.0)
    max_tokens: int | None = Field(default=None, ge=128, le=32768)
    system_prompt: str | None = Field(default=None, max_length=4000)
    extra_body: dict[str, Any] | None = None

    @field_validator("base_url")
    @classmethod
    def check_optional_base_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_http_url(value)


class LlmTestResult(BaseModel):
    ok: bool
    latency_ms: int
    model: str
    api_format_used: str = ""
    reply_preview: str = ""
    reasoning_preview: str = ""
    effective_params: dict[str, Any] = Field(default_factory=dict)
    error: str = ""


class LlmModelsRequest(BaseModel):
    base_url: str | None = Field(default=None, max_length=500)
    api_key: str | None = Field(default=None, max_length=1000)
    timeout: int | None = Field(default=None, ge=5, le=120)

    @field_validator("base_url")
    @classmethod
    def check_optional_base_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_http_url(value)


class LlmModelsResult(BaseModel):
    models: list[str] = Field(default_factory=list)
    error: str = ""
