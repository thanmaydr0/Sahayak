from typing import Annotated, Any
from uuid import UUID

import httpx
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

bearer_scheme = HTTPBearer(auto_error=False, scheme_name="Supabase access token")


class AuthenticatedUser(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID
    email: str | None = None
    user_metadata: dict[str, Any] = Field(default_factory=dict)


async def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> AuthenticatedUser:
    settings = request.app.state.settings
    client: httpx.AsyncClient = request.app.state.http_client

    if credentials is None:
        raise HTTPException(status_code=401, detail="A valid Supabase bearer token is required.", headers={"WWW-Authenticate": "Bearer"})
    if not settings.supabase_url or not settings.supabase_publishable_key:
        raise HTTPException(status_code=503, detail="Supabase authentication is not configured.")

    try:
        response = await client.get(
            f"{settings.supabase_url}/auth/v1/user",
            headers={
                "apikey": settings.supabase_publishable_key,
                "Authorization": f"Bearer {credentials.credentials}",
            },
        )
    except httpx.HTTPError as error:
        raise HTTPException(status_code=503, detail="Supabase authentication could not be reached.") from error

    if response.status_code in (401, 403):
        raise HTTPException(status_code=401, detail="The Supabase session is invalid or expired.", headers={"WWW-Authenticate": "Bearer"})
    if response.is_error:
        raise HTTPException(status_code=503, detail="Supabase authentication could not verify this session.")

    try:
        return AuthenticatedUser.model_validate(response.json())
    except (ValueError, TypeError):
        raise HTTPException(status_code=503, detail="Supabase returned an invalid user response.") from None
