// Accès à la base SQLite (module intégré à Node : node:sqlite, aucun module natif à compiler).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.TRATIM_DATA_DIR ? path.resolve(process.env.TRATIM_DATA_DIR) : path.join(ROOT, 'data');
export const REAL_DB = path.join(DATA_DIR, 'tratim.sqlite');
export const REAL_CAPTURES = path.join(DATA_DIR, 'captures');
export const DEMO_DIR = path.join(DATA_DIR, 'demo');
export const DEMO_DB = path.join(DEMO_DIR, 'tratim-demo.sqlite');
export const DEMO_CAPTURES = path.join(DEMO_DIR, 'captures');
export const BACKUP_DIR = path.join(DATA_DIR, 'sauvegardes');
const STATE_FILE = path.join(DATA_DIR, 'etat.json');

export type Mode = 'reel' | 'demo';

const MIGRATIONS: string[] = [
  `
  CREATE TABLE accounts (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    broker TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL CHECK (type IN ('reel','demo','prop')),
    currency TEXT NOT NULL DEFAULT 'EUR',
    initial_capital_cents INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE days (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    manual_net_cents INTEGER,
    manual_fees_cents INTEGER,
    manual_trade_count INTEGER,
    note TEXT NOT NULL DEFAULT '',
    mood INTEGER CHECK (mood BETWEEN 1 AND 5),
    discipline INTEGER CHECK (discipline BETWEEN 1 AND 5),
    plan_respected INTEGER,
    UNIQUE (account_id, date)
  );
  CREATE TABLE movements (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('depot','retrait')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    comment TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE strategies (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, color TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, color TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE error_types (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, color TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE trades (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    entry_time TEXT,
    exit_time TEXT,
    asset TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('long','short')),
    entry_price REAL, exit_price REAL, size REAL, stop_price REAL, target_price REAL,
    gross_cents INTEGER NOT NULL,
    fees_cents INTEGER NOT NULL DEFAULT 0,
    manual_r REAL,
    strategy_id INTEGER REFERENCES strategies(id) ON DELETE SET NULL,
    comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX trades_account_date ON trades(account_id, date);
  CREATE TABLE trade_tags (trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE, PRIMARY KEY (trade_id, tag_id));
  CREATE TABLE trade_errors (trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE, error_id INTEGER NOT NULL REFERENCES error_types(id) ON DELETE CASCADE, PRIMARY KEY (trade_id, error_id));
  CREATE TABLE attachments (
    id INTEGER PRIMARY KEY,
    trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    original_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE goals (
    account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    monthly_target_cents INTEGER, daily_max_loss_cents INTEGER, total_max_loss_cents INTEGER
  );
  CREATE TABLE reviews (
    id INTEGER PRIMARY KEY,
    scope TEXT NOT NULL,
    period_type TEXT NOT NULL CHECK (period_type IN ('semaine','mois')),
    period_start TEXT NOT NULL,
    worked TEXT NOT NULL DEFAULT '', not_worked TEXT NOT NULL DEFAULT '', next_goal TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (scope, period_type, period_start)
  );
  CREATE TABLE fx_rates (currency TEXT PRIMARY KEY, rate REAL NOT NULL CHECK (rate > 0));
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  INSERT INTO settings (key, value) VALUES ('ref_currency', 'EUR');
  INSERT INTO strategies (name, color) VALUES ('Cassure', '#7c5cff'), ('Retour à la moyenne', '#2dd4bf'), ('Tendance', '#38bdf8');
  INSERT INTO tags (name, color) VALUES ('A+', '#22c55e'), ('News', '#f59e0b');
  INSERT INTO error_types (name, color) VALUES ('Entrée précipitée', '#f97316'), ('Stop déplacé', '#ef4444'), ('Sur-trading', '#e11d48'), ('Hors plan', '#a855f7');
  `,
];

export function openDatabase(file: string): DatabaseSync {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let v = user_version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  return db;
}

export function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// --- état courant (données réelles ou démo) ---------------------------------

let current: { mode: Mode; db: DatabaseSync } | null = null;

function readState(): Mode {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return s.mode === 'demo' && fs.existsSync(DEMO_DB) ? 'demo' : 'reel';
  } catch {
    return 'reel';
  }
}

export function getMode(): Mode {
  if (!current) getDb();
  return current!.mode;
}

export function getDb(): DatabaseSync {
  if (!current) {
    const mode = readState();
    current = { mode, db: openDatabase(mode === 'demo' ? DEMO_DB : REAL_DB) };
  }
  return current.db;
}

export function capturesDir(): string {
  const dir = getMode() === 'demo' ? DEMO_CAPTURES : REAL_CAPTURES;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function switchMode(mode: Mode): void {
  closeDb();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify({ mode }));
  current = { mode, db: openDatabase(mode === 'demo' ? DEMO_DB : REAL_DB) };
}

export function closeDb(): void {
  if (current) {
    try {
      current.db.close();
    } catch {
      /* déjà fermée */
    }
    current = null;
  }
}
