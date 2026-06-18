# Flowtide OS

A self-hostable, distributed agentic operating system that orchestrates local and cloud LLMs across multiple devices.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│  Your Network                                                   │
│                                                                 │
│  ┌─────────────┐     WebSocket      ┌─────────────────────┐    │
│  │  Laptop     │ ◄────────────────► │  Desktop PC         │    │
│  │  (Client +  │                    │  (Worker Node)       │    │
│  │  Orchestr.) │                    │  RTX 3050 · Ollama  │    │
│  └─────────────┘                    └─────────────────────┘    │
│         │                                                       │
│         │  Cloudflare Tunnel / Tailscale                        │
│         ▼                                                       │
│  ┌─────────────┐                    ┌─────────────────────┐    │
│  │  Mobile     │                    │  Extra Node (opt.)  │    │
│  │  Browser    │                    │  Any device         │    │
│  └─────────────┘                    └─────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
         │
         ▼ (fallback only)
  ┌──────────────┐
  │  OpenRouter  │
  │  Cloud LLMs  │
  └──────────────┘
```

**Four services:**
- **Orchestrator** — Fastify API + WebSocket broker + auth + task routing
- **Agent Engine** — Python FastAPI + LangGraph (runs on same machine as orchestrator)
- **Worker Node** — Node.js process on each compute device (handles LLM inference via Ollama)
- **Client** — Next.js PWA dashboard (accessible from any browser)

---

## Quick Start (Single Machine)

### Prerequisites

- Node.js 20+, pnpm 9+
- Python 3.12+, pip
- [Ollama](https://ollama.com) installed and running (`ollama serve`)
- Docker + Docker Compose (for production deployment)
- At least one Ollama model pulled: `ollama pull llama3.1:8b`

### 1. Clone and install

```bash
git clone <your-repo-url> flowtide-os
cd flowtide-os
pnpm install
```

### 2. Generate JWT keys

```bash
node scripts/gen-keys.js
# Creates keys/private.pem and keys/public.pem
```

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` and set at minimum:
- `WORKER_JOIN_TOKEN` — a random string, min 32 characters
- `AGENT_ENGINE_SECRET` — another random string, min 32 characters

```bash
# Generate strong random tokens (run in any terminal):
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 4. Configure Flowtide

Edit `flowtide.config.yml`:
- Set `agents.developer.allowedPaths` to directories you want the Developer Agent to access
- Enable plugins as needed

### 5. Build packages

```bash
pnpm build
```

### 6. Start in development mode

```bash
# Terminal 1 — Orchestrator
pnpm --filter @flowtide/orchestrator dev

# Terminal 2 — Agent Engine (Python)
cd apps/agent-engine
python -m venv .venv && source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python main.py

# Terminal 3 — Worker Node
pnpm --filter @flowtide/worker dev

# Terminal 4 — Client
pnpm --filter @flowtide/client dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Production Deployment (Docker Compose)

### 1. Complete the Quick Start steps 1–4 above

### 2. Deploy

```bash
docker compose -f infra/docker-compose.yml up -d
```

### 3. First-time setup

Create your admin account:

```bash
curl -X POST http://localhost:3001/api/auth/setup \
  -H "Content-Type: application/json" \
  -d '{"email": "you@example.com", "password": "your-strong-password"}'
```

Open [http://localhost:3000](http://localhost:3000) and log in.

---

## Connecting Multiple Devices

### Adding a Worker Node on Another Machine

On the **other machine** (e.g., your desktop PC):

```bash
# 1. Install Ollama and pull a model
ollama pull llama3.1:8b

# 2. Install Node.js 20 and pnpm

# 3. Clone the repo and install
git clone <your-repo-url> flowtide-os
cd flowtide-os
pnpm install

# 4. Create a minimal .env for the worker
cat > .env << EOF
ORCHESTRATOR_WS_URL=ws://<orchestrator-ip>:3001/ws/node
WORKER_JOIN_TOKEN=<same token as orchestrator>
OLLAMA_BASE_URL=http://localhost:11434
AGENT_ENGINE_URL=http://<orchestrator-ip>:8001
AGENT_ENGINE_SECRET=<same secret as orchestrator>
EOF

# 5. Start the worker
pnpm --filter @flowtide/worker start
```

The worker automatically registers itself with the orchestrator. You'll see it appear in the Nodes panel within seconds.

### Secure Remote Access

**Option A — Cloudflare Tunnel (recommended, free)**

```bash
# On the orchestrator machine
brew install cloudflare/cloudflare/cloudflared  # macOS
# Or download from https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/

cloudflared tunnel login
cloudflared tunnel create flowtide
cloudflared tunnel route dns flowtide flowtide.yourdomain.com

# Create tunnel config
cat > ~/.cloudflared/config.yml << EOF
tunnel: <tunnel-id>
credentials-file: /root/.cloudflared/<tunnel-id>.json
ingress:
  - hostname: flowtide.yourdomain.com
    service: http://localhost:3000
  - hostname: api.flowtide.yourdomain.com
    service: http://localhost:3001
  - service: http_status:404
EOF

cloudflared tunnel run flowtide
```

Then access your OS from anywhere at `https://flowtide.yourdomain.com`.

**Option B — Tailscale**

```bash
# Install Tailscale on all devices: https://tailscale.com/download
# On orchestrator:
tailscale up

# Note your Tailscale IP (e.g., 100.64.0.1)
# Workers connect via: ORCHESTRATOR_WS_URL=ws://100.64.0.1:3001/ws/node
```

---

## Configuring Local Models vs Cloud

### Local Models (Ollama) — default

```bash
# See available models
ollama list

# Pull models
ollama pull llama3.1:8b        # 8B — good balance of speed and quality
ollama pull qwen2.5-coder:7b   # Best for coding tasks
ollama pull nomic-embed-text   # Required for memory embeddings
```

Edit `flowtide.config.yml` to set which model each agent uses:

```yaml
agents:
  manager:
    model: "llama3.1:8b"         # Used for most tasks
    fallbackModel: "anthropic/claude-sonnet-4-6"  # Used when local is insufficient
  developer:
    model: "qwen2.5-coder:7b"   # Best for code generation
    fallbackModel: "anthropic/claude-sonnet-4-6"
```

### Cloud Fallback (OpenRouter)

Set in `.env`:
```bash
OPENROUTER_API_KEY=sk-or-...
OPENROUTER_DAILY_BUDGET_USD=5.00  # Hard cap on daily spend
```

Cloud is used only when:
1. The agent explicitly triggers fallback (`fallbackToCloud: true`)
2. The requested model isn't available locally
3. The user selects a cloud model in the chat UI

---

## Memory Management

### Graph Memory

Persistent semantic graph stored in SQLite. Agents automatically read and write to it.

View and query via the **Memory** tab in the dashboard.

Manual query via API:
```bash
curl -H "Authorization: Bearer <token>" \
  "http://localhost:3001/api/memory/search?q=react+hooks&limit=10"
```

### Vector Memory

ChromaDB collection per agent type at `./data/chroma/`.

- Embeddings use `nomic-embed-text` (local, no cloud cost)
- Items older than `VECTOR_TTL_DAYS` (default: 90) are pruned on startup

### Context Window Limits

Each agent compresses its context when it reaches 80% of `maxContextTokens`. Older messages are summarized into a single paragraph. Adjust per agent in `flowtide.config.yml`:

```yaml
agents:
  manager:
    maxContextTokens: 8192   # Raise for larger models (e.g., 32768 for llama3.1:70b)
```

### Idle Agent Flush

Agents with no activity for `idleFlushMinutes` (default: 5) serialize their state to SQLite and release RAM. They resume instantly on next message.

---

## Managing the Developer Agent

The Developer Agent has direct filesystem and terminal access. Configure carefully.

### Allowed Paths

```yaml
agents:
  developer:
    allowedPaths:
      - "/home/username/projects"
      - "C:/Users/username/projects"
    requireConfirmationForWrite: true    # Prompts before every file write
    requireConfirmationForTerminal: true # Prompts before every terminal command
```

The agent **cannot** access paths outside this list. Symlinks that resolve outside the list are also blocked.

### Confirmation Flow

When `requireConfirmation` is `true`, the agent will pause and show a confirmation modal before executing any write or terminal command. You have 30 seconds to approve or deny. If no response, the action is automatically denied.

---

## Plugin Configuration

### GitHub

```bash
# .env
GITHUB_TOKEN=ghp_...
```

```yaml
# flowtide.config.yml
plugins:
  github:
    enabled: true
```

Available agent tools: list repos, list issues, create PRs, comment on issues.

### Obsidian

```bash
# .env
OBSIDIAN_VAULT_PATH=/path/to/your/vault
```

```yaml
plugins:
  obsidian:
    enabled: true
    vaultPath: "${OBSIDIAN_VAULT_PATH}"
```

No Obsidian app or plugin required — direct filesystem access to markdown files.

### Trading Sandbox

```bash
# .env
ALPHA_VANTAGE_KEY=...
```

```yaml
plugins:
  trading:
    enabled: true
    provider: "alphaVantage"
    cronSchedule: "0 2 * * *"   # Runs analysis at 2am nightly
```

**No live order execution in v1** — analysis, backtesting, and strategy evaluation only.

---

## Troubleshooting

| Issue | Fix |
|---|---|
| Worker not appearing in Nodes panel | Check `WORKER_JOIN_TOKEN` matches on both sides. Check firewall on port 3001. |
| "Model not available" error | Run `ollama pull <model>` on the worker machine. |
| Agent Engine not starting | Ensure Python 3.12+ and `pip install -r requirements.txt` completed. Check `AGENT_ENGINE_SECRET` is set. |
| JWT errors | Re-run `node scripts/gen-keys.js` and restart orchestrator. |
| Memory growing unbounded | Check `IDLE_FLUSH_MINUTES` and `VECTOR_TTL_DAYS` in `.env`. |
| Puppeteer fails | On Linux: ensure `chromium-browser` is installed. In Docker: handled automatically. |

---

## Environment Variables Reference

| Variable | Required | Default | Description |
|---|---|---|---|
| `WORKER_JOIN_TOKEN` | ✅ | — | Shared secret for worker registration |
| `AGENT_ENGINE_SECRET` | ✅ | — | Internal auth between orchestrator and agent-engine |
| `JWT_PRIVATE_KEY_PATH` | ✅ | — | Path to RS256 private key |
| `JWT_PUBLIC_KEY_PATH` | ✅ | — | Path to RS256 public key |
| `DATABASE_PATH` | | `./data/flowtide.db` | SQLite database path |
| `REDIS_URL` | | in-memory | Redis for persistent task queue |
| `OLLAMA_BASE_URL` | | `http://localhost:11434` | Ollama API endpoint |
| `OPENROUTER_API_KEY` | | — | OpenRouter key for cloud fallback |
| `OPENROUTER_DAILY_BUDGET_USD` | | `5.00` | Daily cloud spending cap |
| `CHROMA_PATH` | | `./data/chroma` | ChromaDB vector store path |
| `SERPAPI_KEY` | | — | SerpAPI key for web search tool |
| `GITHUB_TOKEN` | | — | GitHub PAT for GitHub plugin |

---

## Directory Structure

```
flowtide-os/
├── apps/
│   ├── orchestrator/    # Fastify API + WebSocket broker
│   ├── agent-engine/    # Python FastAPI + LangGraph agents
│   ├── worker/          # Node.js worker node
│   └── client/          # Next.js PWA dashboard
├── packages/
│   ├── shared-types/    # TypeScript types
│   ├── ws-protocol/     # WebSocket message protocol
│   └── config-schema/   # Config validation
├── plugins/
│   ├── github/
│   ├── obsidian/
│   └── trading/
├── scripts/
│   └── gen-keys.js      # JWT keypair generator
├── infra/
│   └── docker-compose.yml
├── flowtide.config.yml
├── .env.example
└── README.md
```
