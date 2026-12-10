from contextlib import asynccontextmanager
from typing import Annotated, Any

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.assistant import AssistantTurnRequest, AssistantTurnResponse, classify_turn
from app.auth import AuthenticatedUser, get_current_user
from app.settings import Settings


class ProfileResponse(BaseModel):
    user_id: str
    email: str | None
    profile: dict[str, Any] | None


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http_client = httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=5.0))
    yield
    await app.state.http_client.aclose()


settings = Settings.from_environment()
app = FastAPI(title="Sahayak API", version="0.1.0", lifespan=lifespan)
app.state.settings = settings
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_allowed_origins),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "apikey"],
)


@app.get("/health")
async def health(request: Request) -> dict[str, Any]:
    configured: Settings = request.app.state.settings
    return {
        "status": "ok",
        "environment": configured.app_env,
        "supabase_configured": bool(configured.supabase_url and configured.supabase_publishable_key),
        "assistant_configured": bool(configured.groq_api_key and configured.groq_model_id),
    }


@app.get("/v1/profile", response_model=ProfileResponse)
async def get_profile(
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> ProfileResponse:
    configured: Settings = request.app.state.settings
    client: httpx.AsyncClient = request.app.state.http_client
    if not configured.supabase_url or not configured.supabase_publishable_key:
        raise HTTPException(status_code=503, detail="Supabase profile access is not configured.")

    try:
        response = await client.get(
            f"{configured.supabase_url}/rest/v1/user_profiles",
            params={
                "select": "user_id,display_name,preferred_language,state_code,district,created_at,updated_at",
                "user_id": f"eq.{user.id}",
            },
            headers={
                "apikey": configured.supabase_publishable_key,
                "Authorization": f"Bearer {request.headers.get('authorization', '').removeprefix('Bearer ').strip()}",
            },
        )
    except httpx.HTTPError as error:
        raise HTTPException(status_code=503, detail="Supabase profile data could not be reached.") from error

    if response.is_error:
        raise HTTPException(status_code=503, detail="Supabase profile data could not be loaded.")
    try:
        rows = response.json()
    except ValueError:
        raise HTTPException(status_code=503, detail="Supabase returned invalid profile data.") from None

    return ProfileResponse(
        user_id=str(user.id),
        email=user.email,
        profile=rows[0] if rows else None,
    )


@app.post("/v1/assistant/turn", response_model=AssistantTurnResponse)
async def assistant_turn(
    body: AssistantTurnRequest,
    request: Request,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> AssistantTurnResponse:
    return await classify_turn(
        request=body,
        user=user,
        client=request.app.state.http_client,
        settings=request.app.state.settings,
    )
