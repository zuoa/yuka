from app.providers.base import BaseVideoProvider


class PlatformRegistry:
    def __init__(self) -> None:
        self._providers: dict[str, BaseVideoProvider] = {}

    def register(self, provider: BaseVideoProvider) -> None:
        if not provider.platform_id:
            raise ValueError("Provider must define a non-empty platform_id")
        self._providers[provider.platform_id] = provider

    def get(self, platform_id: str) -> BaseVideoProvider | None:
        return self._providers.get(platform_id)

    def require(self, platform_id: str) -> BaseVideoProvider:
        provider = self.get(platform_id)
        if provider is None:
            raise KeyError(f"Unknown video platform: {platform_id}")
        return provider

    def list_providers(self) -> list[BaseVideoProvider]:
        return list(self._providers.values())

    def list_metadata(self) -> list[dict]:
        return [provider.metadata() for provider in self._providers.values()]


registry = PlatformRegistry()


def register_default_providers() -> PlatformRegistry:
    from app.providers.bilibili.provider import BilibiliProvider
    from app.providers.douyu.provider import DouyuProvider

    if not registry.get("bilibili"):
        registry.register(BilibiliProvider())
    if not registry.get("douyu"):
        registry.register(DouyuProvider())
    return registry
