"""Tool registry — maps tool names to async callables for agent use."""
from typing import Any, Callable, Awaitable
import httpx
from config import settings

ToolFn = Callable[..., Awaitable[Any]]
_registry: dict[str, ToolFn] = {}


def register(name: str):
    def decorator(fn: ToolFn) -> ToolFn:
        _registry[name] = fn
        return fn
    return decorator


def get_tool(name: str) -> ToolFn | None:
    return _registry.get(name)


def list_tools() -> list[str]:
    return list(_registry.keys())


# ─── Memory tools (call back to orchestrator REST API) ───────────────────────

@register("query_memory")
async def query_memory(query: str, limit: int = 10) -> list[dict]:
    async with httpx.AsyncClient() as client:
        r = await client.get(
            f"{settings.orchestrator_url}/api/memory/search",
            params={"q": query, "limit": limit},
            headers={"X-Internal-Secret": settings.agent_engine_secret},
            timeout=10,
        )
        r.raise_for_status()
        return r.json().get("data", [])


@register("update_memory")
async def update_memory(
    label: str,
    type: str,
    content: str,
    agent_id: str | None = None,
    session_id: str | None = None,
) -> dict:
    async with httpx.AsyncClient() as client:
        r = await client.post(
            f"{settings.orchestrator_url}/api/memory/nodes",
            json={"label": label, "type": type, "content": content,
                  "agentId": agent_id, "sessionId": session_id},
            headers={"X-Internal-Secret": settings.agent_engine_secret},
            timeout=10,
        )
        r.raise_for_status()
        return r.json().get("data", {})


# ─── Web search ──────────────────────────────────────────────────────────────

@register("search_web")
async def search_web(query: str, num_results: int = 5) -> list[dict]:
    if not settings.serpapi_key:
        return [{"error": "SERPAPI_KEY not configured"}]
    async with httpx.AsyncClient() as client:
        r = await client.get(
            "https://serpapi.com/search",
            params={"q": query, "num": num_results, "api_key": settings.serpapi_key},
            timeout=15,
        )
        r.raise_for_status()
        results = r.json().get("organic_results", [])
        return [{"title": x.get("title"), "url": x.get("link"), "snippet": x.get("snippet")} for x in results]
