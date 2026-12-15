import base64
import io
import json
import logging
import re
import time

import httpx
import qrcode
from qrcode.image.svg import SvgPathImage
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

from app.providers.base import (
    AccountContext,
    AuthHealth,
    QRPollResult,
    QRSession,
    RefreshResult,
)
from app.providers.bilibili.wbi import DEFAULT_UA

logger = logging.getLogger("yuka.providers.bilibili.auth")

# Bilibili Web Cookie Refresh RSA public key (ported from dianfanbao.cc)
_BILI_PUBLIC_KEY_PEM = """\
-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDLgd2OAkcGVtoE3ThUREbio0Eg
Uc/prcajMKXvkCKFCWhJYJcLkcM2DKKcSeFpD/j6Boy538YXnR6VhcuUJOhH2x71
nzPjfdTcqMz7djHum0qSZA0AyCBDABUqCrfNgCiJ00Ra7GmRj+YCK1NJEuewlb40
JNrRuoEUXpabUzGB8QIDAQAB
-----END PUBLIC KEY-----"""

_BILI_PUBLIC_KEY = serialization.load_pem_public_key(_BILI_PUBLIC_KEY_PEM.encode("utf-8"))
_BILI_COOKIE_DOMAIN = "bilibili.com"


def generate_correspond_path(timestamp_ms: int) -> str:
    message = f"refresh_{timestamp_ms}".encode("utf-8")
    ciphertext = _BILI_PUBLIC_KEY.encrypt(
        message,
        padding.OAEP(
            mgf=padding.MGF1(algorithm=hashes.SHA256()),
            algorithm=hashes.SHA256(),
            label=None,
        ),
    )
    return ciphertext.hex()


def _render_qr_data_uri(url: str) -> str:
    qr = qrcode.QRCode(border=2, box_size=10)
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(image_factory=SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


def _is_bili_domain(domain: str) -> bool:
    clean = (domain or "").lstrip(".").lower()
    return clean == _BILI_COOKIE_DOMAIN or clean.endswith(f".{_BILI_COOKIE_DOMAIN}")


def parse_bili_cookie_input(raw: str) -> dict[str, str]:
    """Parse browser header string, JSON cookie export, or Netscape cookie text."""
    text = (raw or "").strip()
    if not text:
        return {}

    # 1. JSON export (array of cookie objects or dict)
    if text[0] in ("{", "["):
        try:
            parsed = json.loads(text)
            return _extract_json_cookies(parsed)
        except json.JSONDecodeError:
            pass

    # 2. Netscape cookie text (tab-separated 7 columns)
    if "\n" in text and ("\t" in text or text.startswith("#")):
        netscape_cookies: dict[str, str] = {}
        for line in text.splitlines():
            s = line.strip()
            if not s:
                continue
            if s.startswith("#HttpOnly_"):
                s = s[len("#HttpOnly_") :]
            elif s.startswith("#"):
                continue
            parts = s.split("\t", 6)
            if len(parts) != 7:
                parts = s.split(None, 6)
            if len(parts) != 7:
                continue
            domain, _, _, _, _, name, value = parts
            if name and value and _is_bili_domain(domain):
                netscape_cookies[name] = value
        if netscape_cookies:
            return netscape_cookies

    # 3. Standard HTTP Cookie header: k1=v1; k2=v2
    cookies: dict[str, str] = {}
    for item in text.split(";"):
        if "=" not in item:
            continue
        k, v = item.split("=", 1)
        k, v = k.strip(), v.strip()
        if k and v:
            cookies[k] = v
    return cookies


def _extract_json_cookies(parsed: object) -> dict[str, str]:
    if isinstance(parsed, list):
        out: dict[str, str] = {}
        for item in parsed:
            out.update(_extract_json_cookies(item))
        return out
    if not isinstance(parsed, dict):
        return {}
    if "name" in parsed and "value" in parsed:
        domain = str(parsed.get("domain", ""))
        if domain and not _is_bili_domain(domain):
            return {}
        name, value = str(parsed["name"]).strip(), str(parsed["value"]).strip()
        return {name: value} if name and value else {}
    for nested_key in ("cookies", "cookie"):
        if nested_key in parsed:
            res = _extract_json_cookies(parsed[nested_key])
            if res:
                return res
    return {str(k): str(v) for k, v in parsed.items() if isinstance(v, str) and v}


async def create_qr_login(client: httpx.AsyncClient) -> QRSession:
    resp = await client.get(
        "https://passport.bilibili.com/x/passport-login/web/qrcode/generate",
        headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com/"},
        timeout=10.0,
    )
    resp.raise_for_status()
    payload = resp.json()
    if payload.get("code") != 0:
        raise RuntimeError(f"Bilibili QR generate failed: {payload.get('message')}")
    data = payload["data"]
    qr_url = data["url"]
    qrcode_key = data["qrcode_key"]
    return QRSession(
        session_key=qrcode_key,
        qr_url=qr_url,
        qr_image_data_uri=_render_qr_data_uri(qr_url),
    )


async def fetch_bili_profile(client: httpx.AsyncClient, cookies: dict[str, str]) -> dict[str, str]:
    try:
        resp = await client.get(
            "https://api.bilibili.com/x/web-interface/nav",
            headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com/"},
            cookies=cookies,
            timeout=10.0,
        )
        data = resp.json().get("data") or {}
        if data.get("isLogin"):
            return {
                "uid": str(data.get("mid", "")),
                "nickname": str(data.get("uname", "")),
                "avatar_url": str(data.get("face", "")),
            }
    except Exception:
        logger.exception("Failed to fetch Bilibili user profile")
    return {}


async def poll_qr_login(client: httpx.AsyncClient, qrcode_key: str) -> QRPollResult:
    resp = await client.get(
        "https://passport.bilibili.com/x/passport-login/web/qrcode/poll",
        params={"qrcode_key": qrcode_key},
        headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com/"},
        timeout=10.0,
    )
    resp.raise_for_status()
    payload = resp.json()
    if payload.get("code") != 0:
        return QRPollResult(state="error", message=str(payload.get("message") or "请求失败"))

    data = payload.get("data") or {}
    code = data.get("code")
    if code == 86101:
        return QRPollResult(state="waiting", message="请使用 B 站 APP 扫描二维码")
    if code == 86090:
        return QRPollResult(state="scanned", message="已扫码，请在手机端确认登录")
    if code == 86038:
        return QRPollResult(state="expired", message="二维码已过期，请刷新重试")
    if code != 0:
        return QRPollResult(state="error", message=str(data.get("message") or f"未知状态码 {code}"))

    cookies: dict[str, str] = {k: v for k, v in resp.cookies.items() if k and v}
    refresh_token = str(data.get("refresh_token") or "")

    # Also request buvid3 if absent so search/player APIs have complete web cookies
    if "buvid3" not in cookies:
        try:
            spi_resp = await client.get(
                "https://api.bilibili.com/x/frontend/finger/spi",
                headers={"User-Agent": DEFAULT_UA},
                cookies=cookies,
                timeout=8.0,
            )
            spi_data = spi_resp.json().get("data") or {}
            if spi_data.get("b_3"):
                cookies["buvid3"] = spi_data["b_3"]
            if spi_data.get("b_4"):
                cookies["buvid4"] = spi_data["b_4"]
        except Exception:
            logger.debug("Optional buvid3 fetch skipped")

    profile = await fetch_bili_profile(client, cookies)
    return QRPollResult(
        state="success",
        message="登录成功，已自动保存 Cookie 与 Refresh Token",
        cookies=cookies,
        refresh_token=refresh_token,
        platform_uid=profile.get("uid", cookies.get("DedeUserID", "")),
        nickname=profile.get("nickname", ""),
        avatar_url=profile.get("avatar_url", ""),
    )


async def check_cookie_status(client: httpx.AsyncClient, account: AccountContext) -> AuthHealth:
    cookies = account.cookies
    if not cookies or not cookies.get("SESSDATA"):
        return AuthHealth(valid=False, message="未配置 SESSDATA Cookie")

    bili_jct = cookies.get("bili_jct", "")
    try:
        resp = await client.get(
            "https://passport.bilibili.com/x/passport-login/web/cookie/info",
            params={"csrf": bili_jct},
            headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com/"},
            cookies=cookies,
            timeout=10.0,
        )
        data = resp.json()
        if data.get("code") != 0:
            return AuthHealth(
                valid=False,
                message=f"登录态失效 (code={data.get('code')}: {data.get('message', '')})",
            )
        info = data.get("data") or {}
        needs_refresh = bool(info.get("refresh", False))
        ts = info.get("timestamp")
        return AuthHealth(
            valid=True,
            needs_refresh=needs_refresh,
            timestamp_ms=int(ts) if ts else None,
            message="需要刷新 Cookie" if needs_refresh else "登录态有效",
        )
    except Exception as exc:
        logger.exception("Failed to check Bilibili cookie status")
        return AuthHealth(valid=False, message=f"检查失败: {exc}")


async def _fetch_refresh_csrf(
    client: httpx.AsyncClient, cookies: dict[str, str], timestamp_ms: int
) -> str | None:
    correspond_path = generate_correspond_path(timestamp_ms)
    url = f"https://www.bilibili.com/correspond/1/{correspond_path}"
    try:
        resp = await client.get(
            url,
            headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com/"},
            cookies=cookies,
            timeout=15.0,
        )
        resp.raise_for_status()
        match = re.search(r'<div\s+id="1-name">\s*([^<]+?)\s*</div>', resp.text)
        if not match:
            logger.error("Failed to extract refresh_csrf from correspond page")
            return None
        return match.group(1).strip()
    except Exception:
        logger.exception("Failed to fetch refresh_csrf")
        return None


async def refresh_bili_cookie(
    client: httpx.AsyncClient, account: AccountContext, force: bool = False
) -> RefreshResult:
    cookies = dict(account.cookies or {})
    if not cookies or not cookies.get("SESSDATA"):
        return RefreshResult(status="no_cookie", message="未配置 B 站 Cookie")

    refresh_token = account.refresh_token or ""
    if not refresh_token:
        return RefreshResult(
            status="no_refresh_token",
            message="缺少 refresh_token，请通过 Web 扫码登录以启用自动续期",
        )

    health = await check_cookie_status(client, account)
    if not health.valid:
        return RefreshResult(status="failed", message=health.message)

    if not health.needs_refresh and not force:
        return RefreshResult(status="ok", message="Cookie 仍然有效，无需刷新")

    timestamp_ms = health.timestamp_ms or round(time.time() * 1000)
    refresh_csrf = await _fetch_refresh_csrf(client, cookies, timestamp_ms)
    if not refresh_csrf:
        return RefreshResult(status="failed", message="获取 refresh_csrf 失败")

    bili_jct = cookies.get("bili_jct", "")
    try:
        resp = await client.post(
            "https://passport.bilibili.com/x/passport-login/web/cookie/refresh",
            data={
                "csrf": bili_jct,
                "refresh_csrf": refresh_csrf,
                "source": "main_web",
                "refresh_token": refresh_token,
            },
            headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com/"},
            cookies=cookies,
            timeout=15.0,
        )
        body = resp.json()
        if body.get("code") != 0:
            return RefreshResult(
                status="failed",
                message=f"刷新接口返回错误: code={body.get('code')} msg={body.get('message')}",
            )
    except Exception as exc:
        logger.exception("Cookie refresh request failed")
        return RefreshResult(status="failed", message=f"刷新请求异常: {exc}")

    new_refresh_token = str((body.get("data") or {}).get("refresh_token") or "")
    new_cookies = dict(cookies)
    for name, value in resp.cookies.items():
        if name and value:
            new_cookies[name] = value

    # Confirm refresh so the old refresh_token is properly retired
    try:
        confirm_resp = await client.post(
            "https://passport.bilibili.com/x/passport-login/web/confirm/refresh",
            data={
                "csrf": new_cookies.get("bili_jct", ""),
                "refresh_token": refresh_token,
            },
            headers={"User-Agent": DEFAULT_UA, "Referer": "https://www.bilibili.com/"},
            cookies=new_cookies,
            timeout=10.0,
        )
        confirm_body = confirm_resp.json()
        if confirm_body.get("code") != 0:
            logger.warning(
                "Confirm refresh warning: code=%s msg=%s",
                confirm_body.get("code"),
                confirm_body.get("message"),
            )
    except Exception:
        logger.exception("Confirm refresh request failed (new cookies already issued)")

    return RefreshResult(
        status="refreshed",
        message="B 站登录态已自动刷新",
        cookies=new_cookies,
        refresh_token=new_refresh_token or refresh_token,
    )
