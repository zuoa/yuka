import hashlib
import logging
import time
from urllib.parse import urlencode

import httpx

from app.core.redis import cache_delete, cache_get, cache_set

logger = logging.getLogger("yuka.providers.bilibili.wbi")

MIXIN_KEY_ENC_TAB = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
    27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
]

WBI_CACHE_KEY = "yuka:bili:wbi_mixin_key"
WBI_CACHE_TTL_SECONDS = 43200  # 12 hours

DEFAULT_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def derive_mixin_key(img_key: str, sub_key: str) -> str:
    raw = img_key + sub_key
    return "".join(raw[i] for i in MIXIN_KEY_ENC_TAB)[:32]


async def invalidate_wbi_cache() -> None:
    await cache_delete(WBI_CACHE_KEY)


async def fetch_wbi_mixin_key(
    client: httpx.AsyncClient,
    cookies: dict[str, str] | None = None,
    force_refresh: bool = False,
) -> str:
    if not force_refresh:
        cached = await cache_get(WBI_CACHE_KEY)
        if cached:
            return cached

    resp = await client.get(
        "https://api.bilibili.com/x/web-interface/nav",
        headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com"},
        cookies=cookies or {},
        timeout=10.0,
    )
    data = resp.json()
    wbi_img = (data.get("data") or {}).get("wbi_img") or {}
    img_url = wbi_img.get("img_url", "")
    sub_url = wbi_img.get("sub_url", "")
    if not img_url or not sub_url:
        logger.warning("Failed to fetch WBI keys: code=%s", data.get("code"))
        return ""

    img_key = img_url.rsplit("/", 1)[-1].split(".")[0]
    sub_key = sub_url.rsplit("/", 1)[-1].split(".")[0]
    mixin_key = derive_mixin_key(img_key, sub_key)
    await cache_set(WBI_CACHE_KEY, mixin_key, ttl_seconds=WBI_CACHE_TTL_SECONDS)
    return mixin_key


def sign_wbi_params(params: dict, mixin_key: str, wts: int | None = None) -> dict:
    if not mixin_key:
        return dict(params)
    signed = dict(params)
    signed["wts"] = int(wts if wts is not None else time.time())
    signed = dict(sorted(signed.items()))
    # Strip special characters disallowed by Bilibili WBI spec
    cleaned = {
        k: "".join(ch for ch in str(v) if ch not in "!'()*")
        for k, v in signed.items()
    }
    query = urlencode(cleaned, doseq=True)
    cleaned["w_rid"] = hashlib.md5((query + mixin_key).encode("utf-8")).hexdigest()
    return cleaned
