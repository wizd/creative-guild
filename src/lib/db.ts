import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const SCHEMA = `
  CREATE TABLE projects (
    id             TEXT PRIMARY KEY,
    slug           TEXT NOT NULL UNIQUE,
    title_zh       TEXT NOT NULL,
    title_en       TEXT NOT NULL,
    description_zh TEXT NOT NULL,
    description_en TEXT NOT NULL,
    category       TEXT NOT NULL,
    phases         TEXT NOT NULL CHECK (json_valid(phases)),
    bom            TEXT NOT NULL CHECK (json_valid(bom)),
    cost_estimate  REAL NOT NULL,
    difficulty     INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
    github_url     TEXT,
    thumbnail      TEXT,
    created_at     TEXT NOT NULL,
    forked_from    TEXT REFERENCES projects(id) ON DELETE SET NULL,
    forked_phase   TEXT
  );
  CREATE INDEX projects_created ON projects (created_at DESC);
  CREATE INDEX projects_category ON projects (category, created_at DESC);
  CREATE INDEX projects_parent ON projects (forked_from);
`;

/** Each entry upgrades the schema by one user_version. Append; never edit a released entry. */
const MIGRATIONS = [SCHEMA];

export type Db = Database.Database;

export function openDb(file: string): Db {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = ON');
  db.transaction(() => {
    const version = db.pragma('user_version', { simple: true }) as number;
    for (let v = version; v < MIGRATIONS.length; v++) db.exec(MIGRATIONS[v]);
    db.pragma(`user_version = ${MIGRATIONS.length}`);
  }).immediate();
  return db;
}

export const databasePath = () => process.env.DATABASE_PATH || './var/guild.db';

const holder = globalThis as { guildDb?: Db };

/** The app's shared connection, opened on first use so that builds never touch the database. */
export function getDb(): Db {
  return (holder.guildDb ??= openDb(databasePath()));
}
