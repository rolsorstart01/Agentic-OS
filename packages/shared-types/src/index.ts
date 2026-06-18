// ─── WebSocket Protocol ───────────────────────────────────────────────────────

export type WsMessageType =
  | 'NODE_REGISTER'
  | 'NODE_HEARTBEAT'
  | 'NODE_DEREGISTER'
  | 'TASK_DISPATCH'
  | 'TASK_UPDATE'
  | 'TASK_COMPLETE'
  | 'TASK_ERROR'
  | 'CLIENT_TASK_SUB'
  | 'CLIENT_STREAM'
  | 'CLUSTER_STATE'
  | 'AGENT_SPAWN'
  | 'AGENT_KILL'
  | 'MEMORY_SYNC'
  | 'AUTH'
  | 'AUTH_OK'
  | 'AUTH_FAIL'
  | 'TOOL_CONFIRM'
  | 'TOOL_CONFIRM_RESPONSE';

export interface WsEnvelope {
  id: string;
  type: WsMessageType;
  nodeId: string;
  sessionId?: string;
  payload: unknown;
  timestamp: number;
}

// ─── Worker Node ─────────────────────────────────────────────────────────────

export interface NodeHardware {
  gpuModel: string;
  vramTotal: number; // MB
  vramFree: number;  // MB
  ramTotal: number;  // MB
  ramFree: number;   // MB
}

export interface WorkerNode {
  id: string;
  hostname: string;
  joinedAt: number;
  lastHeartbeat: number;
  status: 'idle' | 'busy' | 'draining' | 'offline';
  hardware: NodeHardware;
  capabilities: string[];
  activeTaskCount: number;
  maxConcurrentTasks: number;
  models: string[];
  score?: number;
}

// ─── Agent ────────────────────────────────────────────────────────────────────

export type AgentType = 'manager' | 'developer' | 'custom';

export interface AgentDefinition {
  id: string;
  name: string;
  type: AgentType;
  model: string;
  fallbackModel: string;
  systemPrompt: string;
  capabilities: string[];
  maxContextTokens: number;
  requireConfirmation: boolean;
  createdAt: number;
  updatedAt: number;
}

// ─── Task ─────────────────────────────────────────────────────────────────────

export type TaskStatus = 'pending' | 'running' | 'complete' | 'error';

export interface AgentTask {
  id: string;
  agentId: string;
  sessionId: string;
  userId: string;
  prompt: string;
  model?: string;
  fallbackToCloud: boolean;
  status: TaskStatus;
  createdAt: number;
  completedAt?: number;
  result?: string;
  error?: string;
  workerId?: string;
  capabilities?: string[];
  totalTokens?: number;
  durationMs?: number;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export type UserRole = 'admin' | 'user';

export interface User {
  id: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  createdAt: number;
}

export interface AuthTokens {
  accessToken: string;
  expiresIn: number;
}

export interface JwtPayload {
  sub: string;
  username: string;
  role: UserRole;
  iat: number;
  exp: number;
}

// ─── Memory ───────────────────────────────────────────────────────────────────

export type MemoryNodeType = 'concept' | 'entity' | 'preference' | 'fact';

export interface MemoryNode {
  id: string;
  label: string;
  type: MemoryNodeType;
  content: string;
  createdAt: number;
  updatedAt: number;
  agentId?: string;
  sessionId?: string;
}

export interface MemoryEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relation: string;
  weight: number;
  createdAt: number;
}

export interface MemoryGraph {
  nodes: MemoryNode[];
  edges: MemoryEdge[];
}

// ─── WebSocket Payloads ───────────────────────────────────────────────────────

export interface NodeRegisterPayload {
  hostname: string;
  joinToken: string;
  hardware: NodeHardware;
  capabilities: string[];
  models: string[];
  maxConcurrentTasks: number;
}

export interface NodeHeartbeatPayload {
  hardware: NodeHardware;
  activeTaskCount: number;
  models: string[];
  status: WorkerNode['status'];
}

export interface TaskDispatchPayload {
  taskId: string;
  agentId: string;
  sessionId: string;
  userId: string;
  prompt: string;
  model: string;
  fallbackToCloud: boolean;
  capabilities: string[];
  agentDefinition: AgentDefinition;
}

export interface TaskUpdatePayload {
  taskId: string;
  chunk: string;
  tokenCount: number;
}

export interface TaskCompletePayload {
  taskId: string;
  result: string;
  totalTokens: number;
  model: string;
  durationMs: number;
}

export interface TaskErrorPayload {
  taskId: string;
  error: string;
  code: string;
}

export interface ClusterStatePayload {
  nodes: WorkerNode[];
  timestamp: number;
}

export interface ToolConfirmPayload {
  taskId: string;
  tool: string;
  description: string;
  args: Record<string, unknown>;
  timeoutMs: number;
}

export interface ToolConfirmResponsePayload {
  taskId: string;
  confirmed: boolean;
}

// ─── Plugin ───────────────────────────────────────────────────────────────────

export interface PluginManifest {
  name: string;
  version: string;
  description: string;
  requiredEnvVars: string[];
  capabilities: string[];
  hasApiRoutes: boolean;
  hasClientPage: boolean;
}

// ─── API Response shapes ─────────────────────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
