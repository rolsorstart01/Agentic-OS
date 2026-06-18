"""Obsidian vault tools — direct filesystem markdown access."""
import os
from pathlib import Path
import aiofiles
from tools.registry import register
from config import settings


def _vault_path() -> Path:
    vp = getattr(settings, 'obsidian_vault_path', '') or os.environ.get('OBSIDIAN_VAULT_PATH', '')
    if not vp:
        raise ValueError("OBSIDIAN_VAULT_PATH not configured")
    return Path(vp).resolve()


def _safe_note_path(note: str) -> Path:
    vault = _vault_path()
    path = (vault / note).resolve()
    if not str(path).startswith(str(vault)):
        raise PermissionError("Path escapes vault boundary")
    if not path.suffix:
        path = path.with_suffix('.md')
    return path


@register("obsidian_read_note")
async def obsidian_read_note(note: str) -> str:
    path = _safe_note_path(note)
    if not path.exists():
        raise FileNotFoundError(f"Note not found: {note}")
    async with aiofiles.open(path, "r", encoding="utf-8") as f:
        return await f.read()


@register("obsidian_write_note")
async def obsidian_write_note(note: str, content: str) -> dict:
    path = _safe_note_path(note)
    path.parent.mkdir(parents=True, exist_ok=True)
    async with aiofiles.open(path, "w", encoding="utf-8") as f:
        await f.write(content)
    return {"written": str(path), "bytes": len(content.encode())}


@register("obsidian_list_vault")
async def obsidian_list_vault(subfolder: str = "") -> list[dict]:
    vault = _vault_path()
    base = (vault / subfolder).resolve() if subfolder else vault
    entries = []
    for entry in sorted(base.rglob("*.md")):
        rel = entry.relative_to(vault)
        entries.append({"path": str(rel), "name": entry.stem})
    return entries


@register("obsidian_search")
async def obsidian_search(query: str) -> list[dict]:
    vault = _vault_path()
    results = []
    query_lower = query.lower()
    for md_file in vault.rglob("*.md"):
        try:
            content = md_file.read_text(encoding="utf-8", errors="replace")
            if query_lower in content.lower() or query_lower in md_file.stem.lower():
                snippet_start = content.lower().find(query_lower)
                snippet = content[max(0, snippet_start - 50): snippet_start + 200] if snippet_start >= 0 else content[:200]
                results.append({"path": str(md_file.relative_to(vault)), "snippet": snippet.strip()})
        except Exception:
            continue
    return results[:20]
