"""Base agent — LangGraph state machine with memory and tool routing."""
from __future__ import annotations
import asyncio
import time
from typing import AsyncIterator, TypedDict
from langgraph.graph import StateGraph, END
from langchain_ollama import ChatOllama
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage, BaseMessage
import tiktoken
from memory.vector import search_vector_store, add_to_vector_store
from tools.registry import get_tool


class AgentState(TypedDict):
    messages: list[BaseMessage]
    session_id: str
    agent_id: str
    agent_type: str
    model: str
    system_prompt: str
    max_context_tokens: int
    tool_results: list[dict]
    final_response: str


class BaseAgent:
    def __init__(self, agent_type: str, ollama_base_url: str):
        self.agent_type = agent_type
        self.ollama_base_url = ollama_base_url
        self._encoder = tiktoken.get_encoding("cl100k_base")

    def _count_tokens(self, text: str) -> int:
        return len(self._encoder.encode(text))

    def _build_llm(self, model: str) -> ChatOllama:
        return ChatOllama(model=model, base_url=self.ollama_base_url)

    def _compress_messages(
        self, messages: list[BaseMessage], max_tokens: int, llm: ChatOllama
    ) -> list[BaseMessage]:
        """When context hits 80% of max, summarize oldest turns into one message."""
        total = sum(self._count_tokens(str(m.content)) for m in messages)
        threshold = int(max_tokens * 0.8)
        if total <= threshold:
            return messages

        # Keep system message + last 4 turns; summarize the rest
        system_msgs = [m for m in messages if isinstance(m, SystemMessage)]
        other_msgs = [m for m in messages if not isinstance(m, SystemMessage)]

        to_compress = other_msgs[:-4] if len(other_msgs) > 4 else []
        recent = other_msgs[-4:] if len(other_msgs) > 4 else other_msgs

        if not to_compress:
            return messages

        compress_text = "\n".join(f"{m.__class__.__name__}: {m.content}" for m in to_compress)
        summary_response = llm.invoke([
            HumanMessage(content=f"Summarize this conversation history in 2-3 sentences:\n\n{compress_text}")
        ])
        summary = AIMessage(content=f"[Previous conversation summary]: {summary_response.content}")

        return system_msgs + [summary] + recent

    async def run(
        self,
        session_id: str,
        agent_id: str,
        model: str,
        prompt: str,
        system_prompt: str,
        max_context_tokens: int,
        history: list[BaseMessage] | None = None,
    ) -> AsyncIterator[str]:
        llm = self._build_llm(model)

        # Prime with vector memory
        memory_results = await search_vector_store(self.agent_type, prompt, top_k=5)
        memory_context = ""
        if memory_results:
            memory_context = "\n\n[Relevant memory]:\n" + "\n".join(
                f"- {r['text']}" for r in memory_results
            )

        messages: list[BaseMessage] = [
            SystemMessage(content=system_prompt + memory_context),
            *(history or []),
            HumanMessage(content=prompt),
        ]

        messages = self._compress_messages(messages, max_context_tokens, llm)

        full_response = ""
        async for chunk in llm.astream(messages):
            content = str(chunk.content)
            full_response += content
            yield content

        # Store exchange in vector memory
        await add_to_vector_store(
            self.agent_type,
            session_id,
            f"User: {prompt}\nAssistant: {full_response}",
            metadata={"agent_id": agent_id},
        )
