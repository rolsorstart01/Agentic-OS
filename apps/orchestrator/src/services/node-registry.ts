import type { WorkerNode, NodeHardware } from '@flowtide/shared-types';
import { v4 as uuidv4 } from 'uuid';

const HEARTBEAT_TIMEOUT_MS = 30_000;

export class NodeRegistry {
  private nodes = new Map<string, WorkerNode>();
  private cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    this.cleanupInterval = setInterval(() => this.markStaleNodes(), 10_000);
  }

  register(params: {
    hostname: string;
    hardware: NodeHardware;
    capabilities: string[];
    models: string[];
    maxConcurrentTasks: number;
  }): WorkerNode {
    const node: WorkerNode = {
      id: uuidv4(),
      hostname: params.hostname,
      joinedAt: Date.now(),
      lastHeartbeat: Date.now(),
      status: 'idle',
      hardware: params.hardware,
      capabilities: params.capabilities,
      activeTaskCount: 0,
      maxConcurrentTasks: params.maxConcurrentTasks,
      models: params.models,
    };
    this.nodes.set(node.id, node);
    return node;
  }

  heartbeat(
    nodeId: string,
    params: {
      hardware: NodeHardware;
      activeTaskCount: number;
      models: string[];
      status: WorkerNode['status'];
    },
  ): boolean {
    const node = this.nodes.get(nodeId);
    if (!node) return false;

    node.lastHeartbeat = Date.now();
    node.hardware = params.hardware;
    node.activeTaskCount = params.activeTaskCount;
    node.models = params.models;
    node.status = params.status;
    return true;
  }

  deregister(nodeId: string): boolean {
    return this.nodes.delete(nodeId);
  }

  getAll(): WorkerNode[] {
    return Array.from(this.nodes.values());
  }

  getOnline(): WorkerNode[] {
    return this.getAll().filter((n) => n.status !== 'offline');
  }

  get(nodeId: string): WorkerNode | undefined {
    return this.nodes.get(nodeId);
  }

  /**
   * Score and select the best worker for a given task.
   * Higher score = better candidate.
   * Score = (vramFree/vramTotal)*0.6 + (1 - activeTaskCount/maxConcurrentTasks)*0.4
   */
  selectWorker(requiredCapabilities: string[]): WorkerNode | null {
    const eligible = this.getOnline().filter((node) => {
      if (node.activeTaskCount >= node.maxConcurrentTasks) return false;
      return requiredCapabilities.every((cap) => node.capabilities.includes(cap));
    });

    if (eligible.length === 0) return null;

    const scored = eligible.map((node) => {
      const vramRatio =
        node.hardware.vramTotal > 0
          ? node.hardware.vramFree / node.hardware.vramTotal
          : 0.5;
      const loadRatio =
        node.maxConcurrentTasks > 0
          ? 1 - node.activeTaskCount / node.maxConcurrentTasks
          : 0;
      const score = vramRatio * 0.6 + loadRatio * 0.4;
      return { node, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.node ?? null;
  }

  private markStaleNodes(): void {
    const now = Date.now();
    for (const node of this.nodes.values()) {
      if (node.status !== 'offline' && now - node.lastHeartbeat > HEARTBEAT_TIMEOUT_MS) {
        node.status = 'offline';
      }
    }
  }

  destroy(): void {
    clearInterval(this.cleanupInterval);
  }
}
