import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import { dirname } from 'path';

export function openDatabase(dbPath: string): Database.Database {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  return db;
}

export function runMigrations(db: Database.Database): void {
  db.exec(`
    -- Users
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      username      TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'user',
      created_at    INTEGER NOT NULL
    );

    -- Agent definitions
    CREATE TABLE IF NOT EXISTS agents (
      id                   TEXT PRIMARY KEY,
      name                 TEXT NOT NULL,
      type                 TEXT NOT NULL,
      model                TEXT NOT NULL,
      fallback_model       TEXT NOT NULL,
      system_prompt        TEXT NOT NULL,
      capabilities         TEXT NOT NULL DEFAULT '[]',
      max_context_tokens   INTEGER NOT NULL DEFAULT 8192,
      require_confirmation INTEGER NOT NULL DEFAULT 1,
      created_at           INTEGER NOT NULL,
      updated_at           INTEGER NOT NULL
    );

    -- Tasks
    CREATE TABLE IF NOT EXISTS tasks (
      id               TEXT PRIMARY KEY,
      agent_id         TEXT NOT NULL REFERENCES agents(id),
      session_id       TEXT NOT NULL,
      user_id          TEXT NOT NULL REFERENCES users(id),
      prompt           TEXT NOT NULL,
      model            TEXT,
      fallback_to_cloud INTEGER NOT NULL DEFAULT 0,
      status           TEXT NOT NULL DEFAULT 'pending',
      created_at       INTEGER NOT NULL,
      completed_at     INTEGER,
      result           TEXT,
      error            TEXT,
      worker_id        TEXT,
      total_tokens     INTEGER,
      duration_ms      INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_agent ON tasks(agent_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_created ON tasks(created_at DESC);

    -- Memory graph nodes
    CREATE TABLE IF NOT EXISTS memory_nodes (
      id         TEXT PRIMARY KEY,
      label      TEXT NOT NULL,
      type       TEXT NOT NULL,
      content    TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      agent_id   TEXT,
      session_id TEXT
    );

    -- Memory graph edges
    CREATE TABLE IF NOT EXISTS memory_edges (
      id         TEXT PRIMARY KEY,
      source_id  TEXT NOT NULL REFERENCES memory_nodes(id) ON DELETE CASCADE,
      target_id  TEXT NOT NULL REFERENCES memory_nodes(id) ON DELETE CASCADE,
      relation   TEXT NOT NULL,
      weight     REAL NOT NULL DEFAULT 1.0,
      created_at INTEGER NOT NULL,
      UNIQUE(source_id, target_id, relation)
    );

    CREATE INDEX IF NOT EXISTS idx_edges_source ON memory_edges(source_id);
    CREATE INDEX IF NOT EXISTS idx_edges_target ON memory_edges(target_id);

    -- Full-text search over memory node content
    CREATE VIRTUAL TABLE IF NOT EXISTS memory_fts USING fts5(
      id UNINDEXED,
      label,
      content,
      content=memory_nodes,
      content_rowid=rowid
    );

    -- FTS triggers
    CREATE TRIGGER IF NOT EXISTS memory_fts_insert AFTER INSERT ON memory_nodes BEGIN
      INSERT INTO memory_fts(rowid, id, label, content)
      VALUES (new.rowid, new.id, new.label, new.content);
    END;

    CREATE TRIGGER IF NOT EXISTS memory_fts_delete AFTER DELETE ON memory_nodes BEGIN
      INSERT INTO memory_fts(memory_fts, rowid, id, label, content)
      VALUES ('delete', old.rowid, old.id, old.label, old.content);
    END;

    CREATE TRIGGER IF NOT EXISTS memory_fts_update AFTER UPDATE ON memory_nodes BEGIN
      INSERT INTO memory_fts(memory_fts, rowid, id, label, content)
      VALUES ('delete', old.rowid, old.id, old.label, old.content);
      INSERT INTO memory_fts(rowid, id, label, content)
      VALUES (new.rowid, new.id, new.label, new.content);
    END;

    -- Refresh tokens
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);
  `);
}
