import Database from 'better-sqlite3';
import { databasePath, ensureDataDirs } from './storage.ts';

export { databasePath };

const SCHEMA_V1 = `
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

const SCHEMA_V2 = `
  CREATE TABLE credentials (
    id           TEXT PRIMARY KEY,
    label        TEXT NOT NULL,
    author_name  TEXT NOT NULL,
    author_url   TEXT,
    role         TEXT NOT NULL CHECK (role IN ('admin', 'publisher')),
    token_prefix TEXT NOT NULL,
    token_hash   TEXT NOT NULL UNIQUE,
    created_at   TEXT NOT NULL,
    last_used_at TEXT,
    revoked_at   TEXT
  );
  CREATE INDEX credentials_prefix ON credentials (token_prefix);
  CREATE INDEX credentials_role ON credentials (role);

  ALTER TABLE projects ADD COLUMN author_name TEXT;
  ALTER TABLE projects ADD COLUMN credential_id TEXT REFERENCES credentials(id) ON DELETE SET NULL;
  ALTER TABLE projects ADD COLUMN license TEXT NOT NULL DEFAULT 'MIT';
  ALTER TABLE projects ADD COLUMN updated_at TEXT;
  CREATE INDEX projects_credential ON projects (credential_id);
`;

const SCHEMA_V3 = `
  ALTER TABLE projects ADD COLUMN engineering_spec TEXT CHECK (engineering_spec IS NULL OR json_valid(engineering_spec));
`;

const SCHEMA_V4 = `
  DELETE FROM projects
  WHERE category = 'papercraft'
     OR slug IN (
       'rocket-launchpad-papercraft',
       'chinese-dragon-boat-papercraft',
       'steampunk-airship-papercraft',
       'mini-garden-cottage-papercraft',
       'alchemist-library-paper-booknook',
       'origami-solar-space-telescope',
       'kyoto-lantern-tea-house-papercraft',
       'mechanical-owl-automaton-papercraft',
       'acoustic-passive-phone-amplifier-boombox-papercraft',
       'geometric-origami-smart-bulb-desk-lamp-shade'
     );

  CREATE TRIGGER IF NOT EXISTS projects_category_insert_check
  BEFORE INSERT ON projects
  FOR EACH ROW
  WHEN NEW.category NOT IN ('3d-print', 'plush', 'electronics', 'mechanical', 'hybrid', 'online-service')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid category');
  END;

  CREATE TRIGGER IF NOT EXISTS projects_category_update_check
  BEFORE UPDATE OF category ON projects
  FOR EACH ROW
  WHEN NEW.category NOT IN ('3d-print', 'plush', 'electronics', 'mechanical', 'hybrid', 'online-service')
  BEGIN
    SELECT RAISE(ABORT, 'Invalid category');
  END;
`;

/** Each entry upgrades the schema by one user_version. Append; never edit a released entry. */
const MIGRATIONS = [SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4];

export type Db = Database.Database;

export function openDb(file: string): Db {
  if (file !== ':memory:') ensureDataDirs({ dbFile: file });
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

const holder = globalThis as { guildDb?: Db };

/** The app's shared connection, opened on first use so that builds never touch the database. */
export function getDb(): Db {
  return (holder.guildDb ??= openDb(databasePath()));
}
