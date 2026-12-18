from __future__ import annotations

from app.core.database import get_db
from app.core.security import (
    create_access_token,
    require_authenticated_user,
    verify_password,
)
from app.models.entities import User
from app.schemas.contracts import LoginRequest, TokenResponse, UserOut
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    token = create_access_token(subject=user.id, role=user.role, email=user.email)
    return TokenResponse(access_token=token, role=user.role, email=user.email)


@router.get("/me", response_model=UserOut)
def me(user: dict = Depends(require_authenticated_user)) -> UserOut:
    return UserOut(email=user["email"], role=user["role"])
