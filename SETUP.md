# Flowtide OS — Setup Guide

This guide gets you from fresh clone to running system. Commands are for **Windows** (PowerShell unless noted).

---

## Your Setup

| Machine | Role | GPU |
|---|---|---|
| Laptop | Orchestrator + Agent Engine + Client | RTX 4060 |
| Desktop PC | Worker Node | RTX 3050 |

Both machines must be on the same local network (or connected via Tailscale for remote).

---

## Part 1 — Laptop (Orchestrator)

### 1. Prerequisites

Install these if you don't have them:

- **Node.js 20+** — https://nodejs.org (LTS)
- **pnpm 9+** — after Node is installed: `npm install -g pnpm`
- **Python 3.12+** — https://python.org (tick "Add to PATH" during install)
- **Ollama** — https://ollama.com/download/windows

After installing Ollama, open a new terminal and start it:
```powershell
ollama serve
```

Then pull the models you'll use (in a separate terminal):
```powershell
ollama pull llama3.1:8b         # Manager agent default
ollama pull qwen2.5-coder:7b    # Developer agent default
ollama pull nomic-embed-text    # Required — memory embeddings
```

---

### 2. Install dependencies

```powershell
cd "C:\Users\reyha\OneDrive\Desktop\Agentic OS"
pnpm install
```

If pnpm warns about missing dependencies in individual workspaces, that's fine — it installs everything from the root.

---

### 3. Generate JWT keypair

```powershell
node scripts/gen-keys.js
```

This creates `keys/private.pem` and `keys/public.pem`. Keep `private.pem` on the laptop only — never share it.

---

### 4. Create your `.env` file

```powershell
Copy-Item .env.example .env
```

Open `.env` in any editor. The minimum you **must** set:

```bash
# Generate two strong random tokens — run this twice, use each output once:
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex') + '\n')"
```

Set these in `.env`:
```env
WORKER_JOIN_TOKEN=<first random token>      # Workers use this to register
AGENT_ENGINE_SECRET=<second random token>   # Internal auth to Python sidecar
```

Leave everything else at defaults for local dev. For cloud fallback, also set:
```env
OPENROUTER_API_KEY=sk-or-...
```

---

### 5. Configure allowed paths for Developer Agent

Open `flowtide.config.yml` and set the paths the Developer Agent can read/write:

```yaml
agents:
  developer:
    allowedPaths:
      - "C:/Users/reyha/projects"    # Add your actual project dirs
      - "C:/Users/reyha/Documents"
```

Use forward slashes even on Windows.

---

### 6. Build shared packages

The orchestrator and worker depend on compiled packages in `packages/`. Build them first:

```powershell
pnpm --filter @flowtide/shared-types build
pnpm --filter @flowtide/ws-protocol build
pnpm --filter @flowtide/config-schema build
```

Or build everything at once (takes longer):
```powershell
pnpm build
```

---

### 7. Start the Orchestrator

Open a terminal and run:
```powershell
pnpm --filter @flowtide/orchestrator dev
```

You should see:
```
Server listening at http://0.0.0.0:3001
[seed] Default Manager and Developer agents created
```

If it crashes, check:
- `keys/private.pem` and `keys/public.pem` exist
- `WORKER_JOIN_TOKEN` and `AGENT_ENGINE_SECRET` are set in `.env`

---

### 8. Start the Agent Engine (Python)

Open a **second** terminal:
```powershell
cd "C:\Users\reyha\OneDrive\Desktop\Agentic OS\apps\agent-engine"

# Create virtual environment (first time only)
python -m venv .venv

# Activate it
.venv\Scripts\Activate.ps1

# Install dependencies (first time only)
pip install -r requirements.txt

# Start
python main.py
```

You should see:
```
INFO: Uvicorn running on http://0.0.0.0:8001
```

If PowerShell blocks the activation script, run first:
```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

---

### 9. Start the Worker on Laptop

Open a **third** terminal. The laptop also runs a worker so it can use its own RTX 4060:
```powershell
pnpm --filter @flowtide/worker dev
```

You should see:
```
Connected to orchestrator at ws://localhost:3001/ws/node
Registered with orchestrator as node <id>
```

---

### 10. Start the Client (dashboard)

Open a **fourth** terminal:
```powershell
pnpm --filter @flowtide/client dev
```

Open http://localhost:3000 in your browser.

---

### 11. Create your account

On first load you'll see a setup screen. Enter a username and password (min 8 characters). This creates your admin account.

You won't need to do this again — credentials are stored in SQLite at `./data/flowtide.db`.

---

## Part 2 — Desktop PC (Worker Node)

This adds your RTX 3050 to the cluster. Do this after the laptop orchestrator is running.

### 1. Prerequisites on Desktop

- **Node.js 20+** and **pnpm**
- **Ollama** — install and run `ollama serve`
- Pull models: `ollama pull llama3.1:8b` (and others you want available)

### 2. Clone the repo

```powershell
git clone <your-repo-url> flowtide-os
cd flowtide-os
pnpm install
```

Or if you're on the same LAN and the repo is on a shared drive, you can point directly there — but a fresh clone is cleaner.

### 3. Create a minimal `.env` for the worker

Create a `.env` file in the repo root on the desktop:

```env
ORCHESTRATOR_WS_URL=ws://192.168.1.XXX:3001/ws/node
WORKER_JOIN_TOKEN=<same token you set on the laptop>
OLLAMA_BASE_URL=http://localhost:11434
AGENT_ENGINE_URL=http://192.168.1.XXX:8001
AGENT_ENGINE_SECRET=<same secret as laptop>
```

Replace `192.168.1.XXX` with your **laptop's local IP address**. Find it on the laptop:
```powershell
ipconfig | findstr "IPv4"
```

### 4. Build packages (same as laptop step 6)

```powershell
pnpm --filter @flowtide/shared-types build
pnpm --filter @flowtide/ws-protocol build
pnpm --filter @flowtide/config-schema build
```

### 5. Start the worker

```powershell
pnpm --filter @flowtide/worker dev
```

Within seconds, your desktop should appear in the **Nodes** panel at http://localhost:3000/nodes (view from laptop). You'll see its VRAM, RAM, and status.

---

## Part 3 — Using Flowtide OS

### Dashboard overview

| Tab | What it does |
|---|---|
| **Agents** (home) | Chat with Manager or Developer agent |
| **Nodes** | See all worker nodes, VRAM, load |
| **Memory** | Browse/search the semantic memory graph |
| **Models** | See available models, pull new ones |
| **Plugins** | GitHub / Obsidian / Trading status |
| **Settings** | Connection info, security details |

### Command palette

Press **Ctrl+K** (or **Cmd+K** on Mac) from anywhere to jump to any page or sign out.

### Chatting with agents

1. Open the **Agents** tab
2. Select **Manager** (general tasks) or **Developer** (code + file access)
3. Type your message and press Enter

The task is dispatched to the best available worker node based on available VRAM. Streaming output appears token-by-token.

If the Developer Agent needs to write a file or run a terminal command, a confirmation dialog appears. You have 30 seconds to **Approve** or **Deny**.

### Pulling a model to all workers

Go to **Models**, type a model name (e.g., `llama3.1:70b`) and click **Pull**. The request is broadcast to all online worker nodes simultaneously.

### Checking cluster health

The **Nodes** tab shows live VRAM and RAM usage for each node. The header bar shows how many nodes are online and whether any are currently processing a task.

---

## Troubleshooting

### "No available worker nodes"

The orchestrator can't find a worker. Check:
1. Is `ollama serve` running on the worker machine?
2. Is the worker process running (`pnpm --filter @flowtide/worker dev`)?
3. Does `WORKER_JOIN_TOKEN` match exactly on both sides?
4. Is port `3001` open in Windows Firewall? Run on the laptop:
   ```powershell
   New-NetFirewallRule -DisplayName "Flowtide Orchestrator" -Direction Inbound -Protocol TCP -LocalPort 3001 -Action Allow
   ```

### Worker connects but shows no models

Run on the worker machine:
```powershell
ollama list
```

If it's empty, pull a model: `ollama pull llama3.1:8b`

### Agent Engine won't start

- Make sure you activated the venv: `.venv\Scripts\Activate.ps1`
- Check `AGENT_ENGINE_SECRET` matches in `.env`
- If ChromaDB errors: `pip install --upgrade chromadb`

### Login page loops or token errors

Clear localStorage in your browser DevTools:
```javascript
localStorage.clear()
```

Then reload and log in again.

### TypeScript errors on build

If `pnpm build` fails with type errors, make sure the shared packages are built first (Step 6 above). The order matters — orchestrator imports from `@flowtide/shared-types`.

### Puppeteer / web search fails

On Windows, Puppeteer downloads its own Chromium. If it errors:
```powershell
cd apps/worker
npx puppeteer browsers install chrome
```

---

## Remote Access (optional)

To access your dashboard from outside your home network:

### Tailscale (easiest)

1. Install Tailscale on both machines: https://tailscale.com/download
2. Sign in with the same account on both
3. Find your laptop's Tailscale IP: `tailscale ip -4`
4. Access the dashboard from anywhere at `http://<tailscale-ip>:3000`

On the desktop worker, set:
```env
ORCHESTRATOR_WS_URL=ws://<tailscale-ip>:3001/ws/node
```

### Cloudflare Tunnel (public URL)

See README.md for full Cloudflare Tunnel setup if you want a public `https://` URL.

---

## Stopping everything

Press **Ctrl+C** in each terminal. Services shut down gracefully and serialize state to disk. The database at `./data/flowtide.db` persists between restarts — your agents, memory, and task history are preserved.

---

## Common commands

```powershell
# Start all services at once (dev mode, shows all logs interleaved)
pnpm dev

# Build for production
pnpm build

# Type-check everything
pnpm typecheck

# Check if orchestrator is healthy
curl http://localhost:3001/health

# View SQLite DB directly
# Install: winget install SQLiteExplorer   (or use DB Browser for SQLite)
```
