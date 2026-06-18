# Flowtide OS — Full System Design Spec
**Date:** 2026-06-17  
**Status:** Approved for implementation  
**Architecture:** Hub-and-Spoke with Dynamic Worker Pool (Approach C)

---

## 1. Vision & Scope

Flowtide OS is a self-hostable, multi-tenant agentic operating system that orchestrates local and cloud LLMs across a distributed device network. It ships as a monorepo with four deployable services: an Orchestrator server, a Python agent-engine sidecar, a Worker node agent, and a Next.js PWA dashboard.

**V1 ships everything in the original spec** — no features are deferred. The plugin system (GitHub, Obsidian, Trading) ships as first-class modules wired into the agent tool registry from day one.

---

## 2. Monorepo Structure

```
flowtide-os/
├── apps/
│   ├── orchestrator/          # Fastify — API, WebSocket broker, auth, task routing
│   ├── agent-engine/          # Python FastAPI + LangGraph — agent execution sidecar
│   ├── worker/                # Node.js — registers to orchestrator, runs LLM + tools
│   └── client/                # Next.js 14 App Router PWA
├── packages/
│   ├── shared-types/          # TypeScript interfaces shared across all Node apps
│   ├── ws-protocol/           # WebSocket envelope schema + message type definitions
│   └── config-schema/         # Zod schemas for flowtide.config.yml validation
├── plugins/
│   ├── github/                # GitHub repo management plugin
│   ├── obsidian/              # Obsidian markdown sync plugin
│   └── trading/               # Financial market data + strategy sandbox plugin
├── infra/
│   ├── docker-compose.yml     # Production compose
│   ├── docker-compose.dev.yml # Dev compose with hot reload
│   └── nginx/                 # Optional reverse proxy config
├── docs/
│   └── superpowers/specs/
├── flowtide.config.yml        # Master orchestration config
├── .env.example
├── turbo.json
└── package.json               # pnpm workspace root
```

---

## 3. Tech Stack

| Layer | Technology | Rationale |
|---|---|---|
| Monorepo tooling | Turborepo + pnpm workspaces | Incremental builds, shared package caching |
| Orchestrator | Fastify 4 (Node.js 20, TypeScript) | 2–3× faster than Express, schema-first, native async |
| WebSockets | `ws` library + custom envelope protocol | No Socket.io abstraction overhead |
| Agent Engine | Python 3.12 + FastAPI + LangGraph | LangGraph has no production JS equivalent |
| Worker | Node.js 20 + TypeScript | Registers to orchestrator, proxies LLM, runs tools |
| LLM runtime | Ollama (local) → OpenRouter (fallback) | `ollama-js` + `openai` npm with OpenRouter base URL |
| Frontend | Next.js 14 App Router + Tailwind + shadcn/ui | PWA manifest, RSC, app-shell architecture |
| Primary DB | SQLite via `better-sqlite3` | Zero-ops embedded; env-switchable to Postgres |
| Vector memory | ChromaDB (embedded in agent-engine) | Native LangChain/LangGraph integration |
| Graph memory | SQLite adjacency tables in orchestrator | Lightweight semantic graph: entities + weighted edges |
| Auth | JWT RS256 + bcrypt | Stateless, works across distributed nodes |
| Task queue | BullMQ + Redis | Persistent agent job queue; in-memory fallback in dev |
| Web scraping | Puppeteer (on Worker node) | Headless Chrome, one session per task, closes on done |
| Containers | Docker Compose | Single-command deploy |
| Secure tunnel | Cloudflare Tunnel or Tailscale | Remote access without port forwarding |

---

## 4. Service Architecture

### 4.1 Orchestrator (`apps/orchestrator`)

**Single responsibility:** Route messages, manage auth, maintain cluster state, and dispatch tasks.

**Does NOT:**
- Execute agent logic
- Run LLM inference
- Hold long-lived browser sessions

**Core modules:**

```
apps/orchestrator/src/
├── server.ts                  # Fastify app factory
├── ws/
│   ├── broker.ts              # WebSocket connection manager
│   ├── envelope.ts            # Message framing: { id, type, payload, timestamp, nodeId }
│   └── handlers/
│       ├── node.handler.ts    # Worker node registration, heartbeat
│       ├── agent.handler.ts   # Agent task dispatch and streaming reply
│       └── client.handler.ts  # Browser client connections
├── api/
│   ├── routes/
│   │   ├── auth.ts            # POST /auth/login, /auth/refresh, /auth/logout
│   │   ├── agents.ts          # CRUD for agent definitions + dynamic instantiation
│   │   ├── nodes.ts           # GET /nodes — live cluster state
│   │   ├── tasks.ts           # POST /tasks — submit job; GET /tasks/:id — status
│   │   ├── models.ts          # GET /models — available models across all nodes
│   │   └── memory.ts          # GET/POST /memory — graph + vector store queries
│   └── middleware/
│       ├── auth.middleware.ts  # JWT validation on every route
│       └── ratelimit.ts
├── services/
│   ├── node-registry.ts       # In-memory live worker registry with VRAM/load metadata
│   ├── task-router.ts         # Selects optimal worker for a given task
│   ├── llm-router.ts          # Model selection: local Ollama → OpenRouter fallback
│   ├── agent-proxy.ts         # HTTP proxy to agent-engine sidecar
│   └── memory-service.ts      # Graph memory CRUD over SQLite
├── db/
│   ├── schema.ts              # better-sqlite3 table definitions
│   └── migrations/
├── config/
│   └── env.ts                 # Zod-validated env schema
└── index.ts
```

**WebSocket Envelope Protocol:**

Every message (in both directions) is JSON with this envelope:

```typescript
interface WsEnvelope {
  id: string;           // UUID — correlates request/response pairs
  type: WsMessageType;  // enum — see below
  nodeId: string;       // sender's node ID
  sessionId?: string;   // user session for client messages
  payload: unknown;     // type-specific payload
  timestamp: number;    // Unix ms
}

type WsMessageType =
  | 'NODE_REGISTER'     // Worker → Orchestrator: join cluster
  | 'NODE_HEARTBEAT'    // Worker → Orchestrator: I'm alive + current load
  | 'NODE_DEREGISTER'   // Worker → Orchestrator: graceful leave
  | 'TASK_DISPATCH'     // Orchestrator → Worker: execute this task
  | 'TASK_UPDATE'       // Worker → Orchestrator: streaming chunk or status change
  | 'TASK_COMPLETE'     // Worker → Orchestrator: final result
  | 'TASK_ERROR'        // Worker → Orchestrator: failure with reason
  | 'CLIENT_TASK_SUB'   // Client → Orchestrator: subscribe to task stream
  | 'CLIENT_STREAM'     // Orchestrator → Client: forwarded token stream
  | 'CLUSTER_STATE'     // Orchestrator → Client: current node registry snapshot
  | 'AGENT_SPAWN'       // Client → Orchestrator: instantiate new agent
  | 'AGENT_KILL'        // Client → Orchestrator: terminate agent
  | 'MEMORY_SYNC';      // Orchestrator → Client: memory graph update
```

**Node Registry entry:**

```typescript
interface WorkerNode {
  id: string;
  hostname: string;
  joinedAt: number;
  lastHeartbeat: number;
  status: 'idle' | 'busy' | 'draining' | 'offline';
  hardware: {
    gpuModel: string;
    vramTotal: number;   // MB
    vramFree: number;    // MB
    ramTotal: number;    // MB
    ramFree: number;     // MB
  };
  capabilities: string[];      // ['ollama', 'puppeteer', 'code-exec']
  activeTaskCount: number;
  models: string[];            // loaded Ollama models
}
```

**Task routing logic (`task-router.ts`):**

1. Filter workers by required `capabilities`
2. Among eligible workers, score by: `vramFree / vramTotal * 0.6 + (1 - activeTaskCount/maxConcurrency) * 0.4`
3. Dispatch to highest-scoring worker
4. If no local worker has sufficient VRAM for the requested model, fall through to OpenRouter

---

### 4.2 Agent Engine (`apps/agent-engine`)

Python FastAPI service. Listens on `localhost:8001`. Called by the orchestrator's `agent-proxy.ts` — no other service touches it directly.

**Core responsibilities:**
- Maintain the LangGraph state machine for each active agent session
- Hold ChromaDB vector store for semantic memory
- Execute tool calls (routed back through the orchestrator API as HTTP calls to avoid circular WS dependencies)
- Stream token output back to the orchestrator via server-sent events (SSE)

```
apps/agent-engine/
├── main.py                    # FastAPI app
├── agents/
│   ├── base.py                # BaseAgent: LangGraph state + tool registry + memory hooks
│   ├── manager.py             # ManagerAgent: routing, task decomposition, model selection
│   └── developer.py           # DeveloperAgent: fs read/write, terminal, code reasoning
├── memory/
│   ├── vector.py              # ChromaDB collection manager
│   └── graph.py               # HTTP client to orchestrator /memory — reads graph state
├── tools/
│   ├── registry.py            # ToolRegistry: maps tool names to callables
│   ├── web_search.py          # Google Search API / SerpAPI wrapper
│   ├── file_system.py         # Safe sandboxed fs read/write with path allow-list
│   ├── terminal.py            # Subprocess execution with timeout + output capture
│   ├── github_tool.py         # PyGithub wrapper — clone, PR, issues, commits
│   └── obsidian_tool.py       # Markdown vault sync via filesystem
├── prompts/
│   ├── manager_system.txt     # Manager Agent system prompt
│   └── developer_system.txt   # Developer Agent system prompt
├── config.py                  # Pydantic settings from env
└── requirements.txt
```

**Manager Agent system prompt (condensed):**

```
You are the Flowtide OS Manager Agent — the central controller of a distributed agentic system.

Your role:
- Analyze incoming tasks and decompose them into subtasks
- Select the appropriate specialist agent or model for each subtask
- Route complex reasoning to cloud models, simple tasks to local models
- Synthesize results from multiple agents into a coherent response
- Never attempt tasks outside your orchestration role directly

Routing rules:
- Simple factual queries, summaries, rewrites → local model (fast, cheap)
- Multi-step reasoning, code generation, analysis → local model if context fits
- Tasks requiring >32k context, legal/medical reasoning, or user-flagged → OpenRouter fallback
- Always prefer local over cloud; escalate only when quality would suffer

You have access to: spawn_agent, delegate_task, query_memory, update_memory, search_web
```

**Developer Agent system prompt (condensed):**

```
You are the Flowtide OS Developer Agent — a senior software engineer with direct system access.

Capabilities:
- Read and write files within allowed directories (defined in config)
- Execute terminal commands with a 30-second timeout and output capture
- Clone, read, and commit to GitHub repositories
- Reason about codebases, debug errors, write and test code

Safety rules (non-negotiable):
- Never write outside the allowed directory list
- Never execute: rm -rf /, sudo without explicit user confirmation, network calls not via tools
- Always show the user what you are about to write/execute before doing it
- Never store secrets or API keys in files you create

Tools available: read_file, write_file, list_directory, run_terminal, github_clone,
github_commit, github_pr, search_web, query_memory
```

---

### 4.3 Worker Node (`apps/worker`)

Lightweight Node.js process. Can run on any machine. Connects to the Orchestrator via WebSocket on startup.

```
apps/worker/src/
├── index.ts                   # Entry point: connect + register
├── connection.ts              # WebSocket client with auto-reconnect + exponential backoff
├── registration.ts            # NODE_REGISTER handshake: sends hardware profile
├── heartbeat.ts               # 10s interval: sends VRAM/RAM/load + active task count
├── task-executor.ts           # Receives TASK_DISPATCH, streams results back
├── llm/
│   ├── ollama-client.ts       # Ollama inference: streaming chat completions
│   └── openrouter-client.ts   # OpenRouter fallback via openai npm
├── tools/
│   ├── puppeteer-scraper.ts   # One session per invocation, closes on done
│   └── model-manager.ts       # ollama pull, list, delete via Ollama REST API
└── config.ts                  # Env-validated config: orchestrator URL, join token, allowed dirs
```

**Worker startup sequence:**

1. Load config (orchestrator URL, `WORKER_JOIN_TOKEN` from env)
2. Probe local hardware via `nvidia-smi` (VRAM) and `os` module (RAM)
3. Query Ollama for loaded models
4. Open WebSocket to orchestrator; send `NODE_REGISTER` with full hardware profile
5. Orchestrator validates join token; responds with `NODE_ID`
6. Worker begins heartbeat loop (10s)
7. On `TASK_DISPATCH`: spin up task executor, stream `TASK_UPDATE` chunks, send `TASK_COMPLETE`

**LLM routing within the worker:**

```
Task arrives with { model, fallbackToCloud }
  ↓
Is model available in Ollama? → Yes → stream via Ollama
  ↓ No
Does task have fallbackToCloud=true? → Yes → stream via OpenRouter
  ↓ No
Return TASK_ERROR: model not available, suggest alternatives
```

**Puppeteer scraper contract:**

- Each scrape request spawns a new browser instance (no reuse)
- Navigates to URL, waits for `networkidle2`
- Extracts: title, meta description, main text content (Readability.js parse)
- Takes screenshot if requested
- Kills browser process; returns extracted content
- Hard timeout: 45 seconds; kills browser and returns partial content on timeout

---

### 4.4 Frontend Client (`apps/client`)

Next.js 14 App Router PWA. Communicates with the Orchestrator over a single persistent WebSocket and standard REST for non-realtime operations.

```
apps/client/src/
├── app/
│   ├── layout.tsx             # Root layout: sidebar + header shell
│   ├── page.tsx               # Dashboard home: cluster status, recent tasks
│   ├── agents/
│   │   ├── page.tsx           # Agent registry: list, create, configure agents
│   │   └── [id]/page.tsx      # Individual agent: chat interface + tool log
│   ├── nodes/
│   │   └── page.tsx           # Cluster nodes: live hardware stats
│   ├── memory/
│   │   └── page.tsx           # Memory graph explorer
│   ├── models/
│   │   └── page.tsx           # Available models across nodes, pull new models
│   ├── plugins/
│   │   └── page.tsx           # Plugin manager: GitHub, Obsidian, Trading
│   └── settings/
│       └── page.tsx           # Auth, API keys, model assignments, memory limits
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx        # Collapsible multi-tab left sidebar
│   │   ├── Header.tsx         # Top bar: cluster health, active tasks badge
│   │   └── CommandPalette.tsx # Cmd+K global command palette
│   ├── agents/
│   │   ├── AgentChat.tsx      # Streaming chat with token-by-token rendering
│   │   ├── AgentSpawner.tsx   # Modal: select agent type, model, capabilities
│   │   └── ToolCallLog.tsx    # Collapsible tool call timeline
│   ├── nodes/
│   │   └── NodeCard.tsx       # Live GPU/RAM gauges, status pill, model list
│   ├── memory/
│   │   └── GraphViewer.tsx    # D3-based interactive memory graph
│   └── shared/
│       ├── StreamingText.tsx  # Token stream renderer with cursor
│       └── StatusBadge.tsx    # Reusable status pill component
├── hooks/
│   ├── useOrchestrator.ts     # WebSocket singleton + message dispatch
│   ├── useTask.ts             # Subscribe to a task stream by ID
│   ├── useCluster.ts          # Live node registry from WS
│   └── useAgent.ts            # Agent CRUD + spawn/kill
├── lib/
│   ├── ws-client.ts           # WebSocket client: auto-reconnect, envelope parsing
│   ├── api.ts                 # REST client with JWT refresh interceptor
│   └── auth.ts                # Token storage (httpOnly cookie via server action)
└── public/
    └── manifest.json          # PWA manifest
```

**Sidebar navigation tabs:**
1. Dashboard (cluster overview)
2. Agents (registry + active chat sessions)
3. Nodes (live cluster hardware)
4. Memory (graph + vector explorer)
5. Models (pull, assign, delete)
6. Plugins (GitHub, Obsidian, Trading)
7. Settings

The sidebar is collapsible to an icon rail. State persists in `localStorage`.

---

## 5. Memory Architecture

### 5.1 Graph Memory (SQLite, in Orchestrator)

Stores entities and their relationships across all agent sessions.

**Schema:**

```sql
-- Named entities the system has encountered
CREATE TABLE memory_nodes (
  id          TEXT PRIMARY KEY,   -- UUID
  label       TEXT NOT NULL,      -- e.g. "React", "ProjectAlpha", "UserPreference"
  type        TEXT NOT NULL,      -- 'concept' | 'entity' | 'preference' | 'fact'
  content     TEXT NOT NULL,      -- free-text description
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  agent_id    TEXT,               -- which agent created this
  session_id  TEXT
);

-- Weighted directed relationships between entities
CREATE TABLE memory_edges (
  id          TEXT PRIMARY KEY,
  source_id   TEXT NOT NULL REFERENCES memory_nodes(id),
  target_id   TEXT NOT NULL REFERENCES memory_nodes(id),
  relation    TEXT NOT NULL,      -- e.g. "uses", "depends_on", "prefers", "conflicts_with"
  weight      REAL DEFAULT 1.0,   -- strengthens with repeated reinforcement
  created_at  INTEGER NOT NULL
);

-- Full-text search over node content
CREATE VIRTUAL TABLE memory_fts USING fts5(id, content, label);
```

**Retrieval strategy:**
- Agents query memory by keyword → FTS5 search returns candidate nodes
- Graph traversal expands to 2-hop neighbors for context
- Results ranked by edge weight × recency
- Top-K results injected into agent context as a structured block (not raw documents)

### 5.2 Vector Memory (ChromaDB, in Agent Engine)

- One ChromaDB collection per agent type (`manager`, `developer`, per-user-created agents)
- Embedding model: `nomic-embed-text` via Ollama (stays local, no cloud cost)
- Stores: conversation turns, tool outputs, scraped content summaries
- Similarity search at agent start to prime context with relevant past interactions
- TTL: items older than 90 days are pruned on startup

### 5.3 Context Window Management

- Each agent tracks token count via `tiktoken` (Python, agent-engine)
- When context approaches 80% of model's max, the agent triggers a **compression pass**: summarizes oldest turns into a single paragraph and replaces them
- Idle agents (no messages for 5 minutes) release their in-memory state; conversation is serialized to SQLite and can be resumed

---

## 6. Authentication & Security

### JWT Flow

```
Client POST /auth/login { email, password }
  → Orchestrator bcrypt.compare → issue accessToken (15min) + refreshToken (7d)
  → accessToken stored in memory (JS), refreshToken in httpOnly cookie
  → All API calls: Authorization: Bearer <accessToken>
  → All WS connections: first message must be { type: 'AUTH', token: accessToken }
  → On 401: client silently POSTs /auth/refresh using cookie → gets new accessToken
```

### Worker Node Auth

- Workers authenticate with a `WORKER_JOIN_TOKEN` (shared secret, set in `.env`)
- Orchestrator validates token on `NODE_REGISTER`; issues a node-scoped JWT valid for 24h
- Node JWT is re-issued on each heartbeat if within 1h of expiry
- Invalid/expired node JWT causes orchestrator to drop the connection and mark node offline

### Secure Remote Access

- **Cloudflare Tunnel** (recommended): `cloudflared tunnel run flowtide` — zero port forwarding, free tier sufficient
- **Tailscale** alternative: install on all nodes, access via Tailscale IPs
- Both methods terminate TLS before the orchestrator, which runs plain HTTP internally

### Developer Agent Safety Rails

- Allowed write directories: defined in `flowtide.config.yml` under `developer.allowedPaths`
- Before any write or terminal execution: agent emits `TOOL_CONFIRM` event to client; client must respond within 30s or action is aborted
- Terminal execution: spawned in a child process with `timeout 30s` wrapper; no shell expansion; command is passed as an argv array, never a shell string
- File system access: resolved paths checked against allow-list before every operation; symlink traversal blocked

---

## 7. Plugin System

Each plugin is a self-contained package in `/plugins/`. Plugins export:
- `manifest.json` — name, version, required env vars, capabilities it adds to agent tool registry
- `tools/` — LangChain-compatible tool definitions (Python) called by agent-engine
- `api/` — Optional Fastify route plugin for UI-facing endpoints
- `client/` — Optional Next.js page/component for the Plugins UI tab

### GitHub Plugin

Tools: `github_clone`, `github_list_repos`, `github_create_branch`, `github_commit`, `github_open_pr`, `github_list_issues`, `github_comment`  
Auth: PAT stored in env (`GITHUB_TOKEN`), never passed to LLM in context

### Obsidian Plugin

Tools: `obsidian_read_note`, `obsidian_write_note`, `obsidian_list_vault`, `obsidian_search`  
Mechanism: Direct filesystem access to vault path (configured in `flowtide.config.yml`)  
No Obsidian API required — pure markdown read/write

### Trading Sandbox Plugin

Tools: `market_get_quote`, `market_get_ohlcv`, `market_run_strategy`, `market_backtest`  
Data sources: Alpha Vantage / Polygon.io (configurable via env)  
Strategy execution: Python sandbox using `pandas` + `numpy` — no live order execution in v1; analysis and backtesting only  
Background mode: A dedicated BullMQ job can run strategy analysis on a cron schedule overnight on the Worker node

---

## 8. Infrastructure & Configuration

### `flowtide.config.yml` schema

```yaml
flowtide:
  version: "1.0"
  name: "My Flowtide OS"

orchestrator:
  port: 3001
  host: "0.0.0.0"
  jwtSecret: "${JWT_SECRET}"       # RS256 — private key path
  workerJoinToken: "${WORKER_JOIN_TOKEN}"
  database:
    path: "./data/flowtide.db"
  redis:
    url: "${REDIS_URL}"            # Optional; falls back to in-memory queue

worker:
  orchestratorUrl: "${ORCHESTRATOR_WS_URL}"
  joinToken: "${WORKER_JOIN_TOKEN}"
  ollama:
    baseUrl: "http://localhost:11434"
    defaultModel: "llama3.1:8b"
  maxConcurrentTasks: 2
  puppeteer:
    timeout: 45000
    headless: true

agents:
  manager:
    model: "llama3.1:8b"
    fallbackModel: "anthropic/claude-sonnet-4-6"  # via OpenRouter
    maxContextTokens: 8192
    memoryTopK: 10
  developer:
    model: "qwen2.5-coder:7b"
    fallbackModel: "anthropic/claude-sonnet-4-6"
    allowedPaths:
      - "/home/user/projects"
      - "C:/Users/reyha/projects"
    requireConfirmationForWrite: true
    requireConfirmationForTerminal: true

memory:
  graphPath: "./data/memory.db"
  vectorPath: "./data/chroma"
  embeddingModel: "nomic-embed-text"
  idleFlushMinutes: 5
  vectorTtlDays: 90

plugins:
  github:
    enabled: true
    token: "${GITHUB_TOKEN}"
  obsidian:
    enabled: false
    vaultPath: ""
  trading:
    enabled: false
    provider: "alphaVantage"
    apiKey: "${ALPHA_VANTAGE_KEY}"
    cronSchedule: "0 2 * * *"     # 2am nightly

cloud:
  openrouter:
    apiKey: "${OPENROUTER_API_KEY}"
    defaultModel: "anthropic/claude-sonnet-4-6"
    budgetLimitUsdPerDay: 5.00
```

### `.env.example`

```bash
# Orchestrator
JWT_PRIVATE_KEY_PATH=./keys/private.pem
JWT_PUBLIC_KEY_PATH=./keys/public.pem
WORKER_JOIN_TOKEN=change-this-to-a-long-random-secret
REDIS_URL=redis://localhost:6379

# Worker
ORCHESTRATOR_WS_URL=ws://localhost:3001/ws/node

# Cloud LLMs
OPENROUTER_API_KEY=
OPENROUTER_DAILY_BUDGET_USD=5.00

# Plugins
GITHUB_TOKEN=
ALPHA_VANTAGE_KEY=
POLYGON_API_KEY=

# Search
SERPAPI_KEY=

# Agent Engine (Python sidecar)
AGENT_ENGINE_PORT=8001
AGENT_ENGINE_SECRET=change-this-internal-secret

# Database
DATABASE_PATH=./data/flowtide.db
CHROMA_PATH=./data/chroma
```

### `docker-compose.yml`

```yaml
version: "3.9"

services:
  redis:
    image: redis:7-alpine
    volumes:
      - redis-data:/data
    restart: unless-stopped

  orchestrator:
    build: ./apps/orchestrator
    ports:
      - "3001:3001"
    env_file: .env
    volumes:
      - ./data:/app/data
      - ./keys:/app/keys:ro
      - ./flowtide.config.yml:/app/flowtide.config.yml:ro
    depends_on: [redis]
    restart: unless-stopped

  agent-engine:
    build: ./apps/agent-engine
    expose:
      - "8001"
    env_file: .env
    volumes:
      - ./data:/app/data
    depends_on: [orchestrator]
    restart: unless-stopped

  worker:
    build: ./apps/worker
    env_file: .env
    volumes:
      - ./flowtide.config.yml:/app/flowtide.config.yml:ro
    depends_on: [orchestrator]
    restart: unless-stopped
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: all
              capabilities: [gpu]

  client:
    build: ./apps/client
    ports:
      - "3000:3000"
    env_file: .env
    depends_on: [orchestrator]
    restart: unless-stopped

volumes:
  redis-data:
```

---

## 9. Data Flow: End-to-End Task Lifecycle

```
User types prompt in AgentChat (client)
  ↓
useOrchestrator.sendTask({ agentId, prompt, model? })
  ↓ WebSocket envelope: AGENT_SPAWN or reuse existing session
Orchestrator receives → validates JWT → looks up agent definition
  ↓
task-router.ts selects optimal Worker node (by VRAM + load score)
  ↓ WS: TASK_DISPATCH → Worker
Worker receives task → checks model availability in Ollama
  ↓ available: Ollama streaming chat  |  not available + fallback=true: OpenRouter
Worker HTTP POSTs to agent-engine: POST /agent/run { agentId, sessionId, prompt, model }
  ↓
agent-engine: load LangGraph session state (resume from SQLite if idle-flushed)
  ↓
Manager or Developer Agent enters LangGraph execution loop:
  - Query vector memory (ChromaDB) for relevant past context
  - Query graph memory (GET /memory from orchestrator) for entity relationships
  - Execute tool calls as needed (web search, file ops, GitHub, etc.)
  - Each tool result injected into next graph node
  ↓
agent-engine streams SSE chunks back to Worker
  ↓ WS: TASK_UPDATE (streaming chunk) → Orchestrator → Client
Client renders token-by-token in StreamingText component
  ↓
agent-engine emits final result → Worker sends TASK_COMPLETE
  ↓
Orchestrator:
  - Marks task complete in SQLite
  - Calls memory-service to extract and upsert entities from response
  - Broadcasts MEMORY_SYNC to subscribed clients
  ↓
Client: task stream closes; tool call log becomes expandable history entry
```

---

## 10. Key Design Decisions & Rationale

| Decision | Rationale |
|---|---|
| Python sidecar for agents | LangGraph, ChromaDB, tiktoken have no production JS equivalents. Isolated behind HTTP — swappable later. |
| SQLite default, not Postgres | Zero ops for self-hosted. Single file, instant restore. Upgrade path is one env var change. |
| RS256 JWT not HS256 | Distributed nodes can verify tokens using only the public key — no need to share the secret with workers. |
| BullMQ + optional Redis | Tasks must survive orchestrator restarts. In-memory fallback makes dev setup require only Docker. |
| Puppeteer session-per-request | Prevents memory leaks from long-lived browser instances; clean isolation between scrape jobs. |
| `nomic-embed-text` for embeddings | Runs locally on Ollama, zero cloud cost, 768-dimensional — competitive with OpenAI ada-002. |
| TOOL_CONFIRM before writes | Developer agent has real system access. Human-in-the-loop for destructive operations is non-negotiable in v1. |
| Turborepo for monorepo | Shared type packages need incremental build caching. `pnpm` workspace protocol for internal deps. |

---

## 11. Out of Scope for V1

- Live order execution in trading plugin (analysis + backtesting only)
- Multi-user/multi-tenant (single owner, multiple devices — full multi-tenancy in v2)
- Mobile native app (PWA covers mobile browser; native app is post-v1)
- Kubernetes deployment (Docker Compose is the v1 target)
- Plugin marketplace / third-party plugin submission

---

## 12. Implementation Order

1. **Monorepo scaffold** — Turborepo + pnpm workspaces + shared-types + ws-protocol packages
2. **Orchestrator core** — Fastify server, JWT auth, SQLite schema, basic REST routes
3. **WebSocket broker** — envelope protocol, node registry, client connection management
4. **Worker node** — registration, heartbeat, Ollama client, OpenRouter fallback
5. **Agent engine** — FastAPI sidecar, LangGraph setup, Manager Agent + Developer Agent
6. **Memory layer** — ChromaDB embedding, SQLite graph schema + CRUD, context compression
7. **Tools** — web scraper (Puppeteer), file system, web search, terminal execution
8. **Frontend** — Next.js app shell, sidebar, dashboard, AgentChat, NodeCard
9. **Plugins** — GitHub, Obsidian, Trading sandbox
10. **Infrastructure** — Docker Compose, Cloudflare Tunnel guide, `.env.example`, `README.md`
