from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel

from app.api.deps import is_admin_request
from app.core.security import (
    SESSION_COOKIE_NAME,
    SESSION_TTL_SECONDS,
    create_admin_token,
    verify_admin_password,
)

router = APIRouter(prefix="/api/admin", tags=["auth"])


class LoginRequest(BaseModel):
    password: str


@router.post("/login")
async def admin_login(body: LoginRequest, response: Response) -> dict:
    if not verify_admin_password(body.password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="管理员密码错误")
    token = create_admin_token()
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
    )
    return {"authenticated": True, "token": token}


@router.post("/logout")
async def admin_logout(response: Response) -> dict:
    response.delete_cookie(SESSION_COOKIE_NAME)
    return {"authenticated": False}


@router.get("/me")
async def admin_me(response: Response, is_admin: bool = Depends(is_admin_request)) -> dict:
    response.headers["Cache-Control"] = "private, no-store"
    return {"authenticated": is_admin}
