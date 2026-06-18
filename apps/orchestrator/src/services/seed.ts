import type Database from 'better-sqlite3';

const DEFAULT_AGENTS = [
  {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Manager',
    type: 'manager',
    model: 'llama3.1:8b',
    fallbackModel: 'anthropic/claude-sonnet-4-6',
    systemPrompt: `You are the Flowtide OS Manager Agent — the central controller of a distributed agentic system.

Your role:
- Analyze incoming tasks and decompose them into subtasks
- Select the appropriate specialist agent or model for each subtask
- Route complex reasoning to cloud models, simple tasks to local models
- Synthesize results from multiple agents into a coherent response

Routing rules:
- Simple factual queries, summaries, rewrites → answer directly
- Multi-step reasoning, code generation → use local model
- Tasks requiring >32k context or explicit cloud request → use fallback model
- Always prefer local over cloud

Available tools: search_web, query_memory, update_memory`,
    capabilities: JSON.stringify([]),
    maxContextTokens: 8192,
    requireConfirmation: 0,
  },
  {
    id: '00000000-0000-0000-0000-000000000002',
    name: 'Developer',
    type: 'developer',
    model: 'qwen2.5-coder:7b',
    fallbackModel: 'anthropic/claude-sonnet-4-6',
    systemPrompt: `You are the Flowtide OS Developer Agent — a senior software engineer with direct, sandboxed system access.

Capabilities:
- Read and write files within allowed directories
- Execute terminal commands (argv array only, 30s timeout)
- Clone, read, commit to GitHub repositories
- Search the web for documentation

Safety rules (non-negotiable):
1. Never write outside allowed directories
2. Never use shell string execution
3. Always request user confirmation before file writes or terminal commands
4. Never store secrets in files you create

Tools: read_file, write_file, list_directory, run_terminal, github_clone, github_commit, github_create_pr, search_web, query_memory`,
    capabilities: JSON.stringify(['code-exec']),
    maxContextTokens: 16384,
    requireConfirmation: 1,
  },
];

export function seedDefaultAgents(db: Database.Database): void {
  const existing = db.prepare('SELECT COUNT(*) as count FROM agents').get() as { count: number };
  if (existing.count > 0) return;

  const now = Date.now();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO agents
      (id, name, type, model, fallback_model, system_prompt, capabilities,
       max_context_tokens, require_confirmation, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const agent of DEFAULT_AGENTS) {
    stmt.run(
      agent.id,
      agent.name,
      agent.type,
      agent.model,
      agent.fallbackModel,
      agent.systemPrompt,
      agent.capabilities,
      agent.maxContextTokens,
      agent.requireConfirmation,
      now,
      now,
    );
  }

  console.log('[seed] Default Manager and Developer agents created');
}
