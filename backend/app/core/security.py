import hashlib
import hmac
import secrets
import time

from app.config import get_settings

SESSION_COOKIE_NAME = "yuka_admin_session"
SESSION_TTL_SECONDS = 86400 * 14


def verify_admin_password(password: str) -> bool:
    expected = get_settings().admin_password
    return secrets.compare_digest(password or "", expected)


def create_admin_token() -> str:
    settings = get_settings()
    issued_at = str(int(time.time()))
    nonce = secrets.token_hex(8)
    payload = f"admin:{issued_at}:{nonce}"
    sig = hmac.new(
        settings.secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload}:{sig}"


def verify_admin_token(token: str | None) -> bool:
    if not token:
        return False
    parts = token.split(":")
    if len(parts) != 4 or parts[0] != "admin":
        return False
    _, issued_at_str, nonce, sig = parts
    try:
        issued_at = int(issued_at_str)
    except ValueError:
        return False
    if time.time() - issued_at > SESSION_TTL_SECONDS:
        return False
    payload = f"admin:{issued_at_str}:{nonce}"
    expected_sig = hmac.new(
        get_settings().secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(sig, expected_sig)
