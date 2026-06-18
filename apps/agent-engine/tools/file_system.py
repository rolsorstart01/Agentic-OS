"""Sandboxed filesystem tools for the Developer Agent."""
import os
import aiofiles
from pathlib import Path
from tools.registry import register

# Allowed roots loaded from env at startup; set via configure_allowed_paths()
_allowed_roots: list[Path] = []


def configure_allowed_paths(paths: list[str]) -> None:
    global _allowed_roots
    _allowed_roots = [Path(p).resolve() for p in paths]


def _assert_allowed(path: str) -> Path:
    resolved = Path(path).resolve()
    for root in _allowed_roots:
        try:
            resolved.relative_to(root)
            return resolved
        except ValueError:
            continue
    raise PermissionError(
        f"Path '{path}' is outside allowed directories: {[str(r) for r in _allowed_roots]}"
    )


@register("read_file")
async def read_file(path: str) -> str:
    safe = _assert_allowed(path)
    if not safe.exists():
        raise FileNotFoundError(f"File not found: {path}")
    async with aiofiles.open(safe, "r", encoding="utf-8", errors="replace") as f:
        return await f.read()


@register("write_file")
async def write_file(path: str, content: str) -> dict:
    safe = _assert_allowed(path)
    safe.parent.mkdir(parents=True, exist_ok=True)
    async with aiofiles.open(safe, "w", encoding="utf-8") as f:
        await f.write(content)
    return {"written": str(safe), "bytes": len(content.encode())}


@register("list_directory")
async def list_directory(path: str) -> list[dict]:
    safe = _assert_allowed(path)
    if not safe.is_dir():
        raise NotADirectoryError(f"Not a directory: {path}")
    entries = []
    for entry in sorted(safe.iterdir()):
        entries.append({
            "name": entry.name,
            "type": "dir" if entry.is_dir() else "file",
            "size": entry.stat().st_size if entry.is_file() else None,
        })
    return entries
