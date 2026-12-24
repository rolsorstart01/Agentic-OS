"""Flowtide OS Agent Engine — FastAPI sidecar for LangGraph agent execution."""
from __future__ import annotations
import asyncio
import hmac
from fastapi import FastAPI, HTTPException, Header, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import AsyncIterator
import uvicorn

from config import settings
from agents.manager import ManagerAgent
from agents.developer import DeveloperAgent
from agents.base import BaseAgent
from tools.file_system import configure_allowed_paths
from memory.vector import prune_old_vectors

app = FastAPI(title="Flowtide Agent Engine", version="0.1.0")

# Agent pool — one instance per agent type (stateless, session history passed per request)
_agents: dict[str, BaseAgent] = {
    "manager": ManagerAgent(ollama_base_url=settings.ollama_base_url),
    "developer": DeveloperAgent(ollama_base_url=settings.ollama_base_url),
}

# Configure developer agent allowed paths from env
configure_allowed_paths(settings.developer_allowed_paths if hasattr(settings, 'developer_allowed_paths') else [])


def _verify_internal(x_internal_secret: str = Header(alias="X-Internal-Secret")) -> None:
    # Constant-time comparison so the secret can't be guessed from response timing.
    if not hmac.compare_digest(
        (x_internal_secret or "").encode(), settings.agent_engine_secret.encode()
    ):
        raise HTTPException(status_code=403, detail="Forbidden")


class RunRequest(BaseModel):
    agent_id: str
    agent_type: str
    session_id: str
    user_id: str
    prompt: str
    model: str
    system_prompt: str
    max_context_tokens: int = 8192
    fallback_to_cloud: bool = False
    history: list[dict] = []


@app.post("/agent/run")
async def run_agent(body: RunRequest, request: Request):
    """Stream agent response as Server-Sent Events."""
    _verify_internal(request.headers.get("X-Internal-Secret", ""))

    agent = _agents.get(body.agent_type)
    if not agent:
        # Custom agent — use manager as fallback
        agent = _agents["manager"]

    async def event_stream() -> AsyncIterator[bytes]:
        try:
            async for chunk in agent.run(
                session_id=body.session_id,
                agent_id=body.agent_id,
                model=body.model,
                prompt=body.prompt,
                system_prompt=body.system_prompt,
                max_context_tokens=body.max_context_tokens,
            ):
                # SSE format
                yield f"data: {chunk}\n\n".encode()
            yield b"data: [DONE]\n\n"
        except Exception as e:
            yield f"data: [ERROR] {str(e)}\n\n".encode()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.on_event("startup")
async def startup():
    # Prune old vector entries on startup
    for agent_type in _agents:
        pruned = prune_old_vectors(agent_type, settings.vector_ttl_days)
        if pruned:
            print(f"[startup] Pruned {pruned} stale vector entries for {agent_type}")


if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=settings.agent_engine_port,
        reload=False,
        log_level="info",
    )
