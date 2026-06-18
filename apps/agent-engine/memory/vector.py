"""ChromaDB vector store — one collection per agent type."""
import chromadb
from chromadb.config import Settings as ChromaSettings
from langchain_ollama import OllamaEmbeddings
from config import settings
import time

_client: chromadb.ClientAPI | None = None
_embeddings: OllamaEmbeddings | None = None


def get_chroma() -> chromadb.ClientAPI:
    global _client
    if not _client:
        _client = chromadb.PersistentClient(
            path=settings.chroma_path,
            settings=ChromaSettings(anonymized_telemetry=False),
        )
    return _client


def get_embeddings() -> OllamaEmbeddings:
    global _embeddings
    if not _embeddings:
        _embeddings = OllamaEmbeddings(
            model=settings.embedding_model,
            base_url=settings.ollama_base_url,
        )
    return _embeddings


def get_collection(agent_type: str) -> chromadb.Collection:
    return get_chroma().get_or_create_collection(
        name=f"flowtide_{agent_type}",
        metadata={"hnsw:space": "cosine"},
    )


async def add_to_vector_store(
    agent_type: str,
    session_id: str,
    text: str,
    metadata: dict | None = None,
) -> str:
    collection = get_collection(agent_type)
    doc_id = f"{session_id}_{int(time.time() * 1000)}"
    embedding = get_embeddings().embed_query(text)
    collection.add(
        ids=[doc_id],
        embeddings=[embedding],
        documents=[text],
        metadatas=[{**(metadata or {}), "session_id": session_id, "created_at": int(time.time())}],
    )
    return doc_id


async def search_vector_store(
    agent_type: str,
    query: str,
    top_k: int = 10,
) -> list[dict]:
    collection = get_collection(agent_type)
    embedding = get_embeddings().embed_query(query)
    results = collection.query(query_embeddings=[embedding], n_results=top_k)
    if not results["documents"]:
        return []
    return [
        {"text": doc, "metadata": meta, "distance": dist}
        for doc, meta, dist in zip(
            results["documents"][0],
            results["metadatas"][0],  # type: ignore
            results["distances"][0],  # type: ignore
        )
    ]


def prune_old_vectors(agent_type: str, ttl_days: int) -> int:
    collection = get_collection(agent_type)
    cutoff = int(time.time()) - ttl_days * 86400
    results = collection.get(where={"created_at": {"$lt": cutoff}})
    if results["ids"]:
        collection.delete(ids=results["ids"])
    return len(results["ids"])
