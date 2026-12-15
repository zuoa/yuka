from fastapi import Cookie, HTTPException, Request, status

from app.core.security import SESSION_COOKIE_NAME, verify_admin_token


def is_admin_request(
    request: Request,
    yuka_admin_session: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
) -> bool:
    token = yuka_admin_session
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
    return verify_admin_token(token)


def require_admin(
    request: Request,
    yuka_admin_session: str | None = Cookie(default=None, alias=SESSION_COOKIE_NAME),
) -> None:
    if not is_admin_request(request, yuka_admin_session):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="需要管理员登录",
        )
