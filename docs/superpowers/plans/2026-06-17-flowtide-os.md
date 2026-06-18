# Flowtide OS Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement task-by-task.

**Goal:** Build Flowtide OS — a self-hostable distributed agentic OS orchestrating local/cloud LLMs across multiple devices.

**Architecture:** Hub-and-spoke. Fastify orchestrator + Python LangGraph agent-engine sidecar + Node.js worker nodes + Next.js PWA client. See full spec: `docs/superpowers/specs/2026-06-17-flowtide-os-design.md`

**Tech Stack:** Node.js 20, TypeScript, Fastify 4, Python 3.12, FastAPI, LangGraph, Next.js 14, Tailwind, shadcn/ui, SQLite (better-sqlite3), ChromaDB, BullMQ, Redis, Ollama, OpenRouter, Puppeteer, pnpm workspaces, Turborepo

---

## Phase 1: Monorepo Scaffold
- [ ] Init pnpm workspace root + turbo.json
- [ ] Create packages/shared-types (WsEnvelope, WorkerNode, AgentTask, AgentDefinition)
- [ ] Create packages/ws-protocol (message builders + validators)
- [ ] Create packages/config-schema (Zod schema for flowtide.config.yml)
- [ ] Scaffold apps/orchestrator (Fastify, empty)
- [ ] Scaffold apps/agent-engine (FastAPI, empty)
- [ ] Scaffold apps/worker (Node.js, empty)
- [ ] Scaffold apps/client (Next.js 14, empty)
- [ ] Scaffold plugins/github, plugins/obsidian, plugins/trading (empty)

## Phase 2: Orchestrator Core
- [ ] Fastify server factory with env validation (Zod)
- [ ] SQLite schema + migration runner
- [ ] JWT RS256 auth (login, refresh, logout routes)
- [ ] User model + bcrypt password hashing
- [ ] REST routes: /agents, /nodes, /tasks, /models, /memory
- [ ] BullMQ task queue setup (Redis + in-memory fallback)
- [ ] Agent-engine HTTP proxy (agent-proxy.ts)

## Phase 3: WebSocket Broker
- [ ] ws broker (client connections + node connections)
- [ ] Envelope protocol parser/serializer
- [ ] Node registry (in-memory, with scoring algorithm)
- [ ] Task router (VRAM + load scoring)
- [ ] WS handlers: node.handler, agent.handler, client.handler
- [ ] Heartbeat timeout + offline detection (30s no heartbeat → offline)

## Phase 4: Worker Node
- [ ] Worker entry + WS connection with auto-reconnect + exponential backoff
- [ ] NODE_REGISTER handshake (hardware probe via nvidia-smi + os module)
- [ ] Heartbeat loop (10s interval)
- [ ] Ollama streaming client
- [ ] OpenRouter streaming client (openai npm, custom base URL)
- [ ] LLM router (Ollama → OpenRouter fallback logic)
- [ ] Puppeteer scraper (one session per request, 45s timeout, Readability parse)
- [ ] Task executor (receives TASK_DISPATCH, streams TASK_UPDATE, sends TASK_COMPLETE)

## Phase 5: Agent Engine (Python)
- [ ] FastAPI app + internal auth (AGENT_ENGINE_SECRET header)
- [ ] LangGraph state machine base (BaseAgent)
- [ ] Manager Agent (routing, decomposition, model selection)
- [ ] Developer Agent (fs read/write, terminal, code reasoning)
- [ ] Tool registry (maps tool names → callables)
- [ ] SSE streaming endpoint (POST /agent/run → stream chunks)
- [ ] Agent session persistence (serialize to SQLite on idle flush)

## Phase 6: Memory Layer
- [ ] SQLite graph schema (memory_nodes, memory_edges, memory_fts)
- [ ] Graph CRUD service + FTS5 search
- [ ] Memory API routes (/memory/nodes, /memory/edges, /memory/search)
- [ ] ChromaDB collection manager (one collection per agent type)
- [ ] nomic-embed-text embedding via Ollama
- [ ] Context compression (tiktoken token counting, 80% threshold summary)
- [ ] Idle agent state flush (5min → serialize to SQLite)

## Phase 7: Tools
- [ ] Web search tool (SerpAPI wrapper)
- [ ] File system tool (sandboxed, allow-list enforced, symlink blocked)
- [ ] Terminal tool (argv array, 30s timeout, no shell expansion)
- [ ] TOOL_CONFIRM event (30s user confirmation gate for writes/exec)
- [ ] GitHub tool (PyGithub: clone, commit, PR, issues)
- [ ] Obsidian tool (direct filesystem markdown read/write)

## Phase 8: Frontend
- [ ] Next.js 14 App Router setup + Tailwind + shadcn/ui
- [ ] PWA manifest + service worker
- [ ] Root layout (sidebar shell + header)
- [ ] Collapsible sidebar (7 tabs, icon-rail collapse, localStorage persist)
- [ ] WebSocket singleton hook (useOrchestrator)
- [ ] JWT auth flow (httpOnly cookie refresh, server actions)
- [ ] Dashboard page (cluster status, recent tasks)
- [ ] AgentChat page (streaming text, tool call log)
- [ ] Nodes page (live NodeCard with GPU/RAM gauges)
- [ ] Memory page (D3 graph explorer)
- [ ] Models page (pull/assign/delete)
- [ ] Plugins page (enable/configure per plugin)
- [ ] Settings page (API keys, model assignments)
- [ ] Command palette (Cmd+K)

## Phase 9: Plugins
- [ ] Plugin loader (reads manifest.json, registers tools + routes)
- [ ] GitHub plugin (manifest + tools + Fastify route + client page)
- [ ] Obsidian plugin (manifest + tools + Fastify route + client page)
- [ ] Trading sandbox plugin (manifest + tools + BullMQ cron job + client page)

## Phase 10: Infrastructure
- [ ] docker-compose.yml (production)
- [ ] docker-compose.dev.yml (hot reload)
- [ ] Dockerfile for each app
- [ ] flowtide.config.yml + .env.example
- [ ] Key generation script (RS256 keypair)
- [ ] README.md (full deployment guide)
- [ ] Cloudflare Tunnel + Tailscale setup guides
