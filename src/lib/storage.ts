import fs from 'node:fs';
import path from 'node:path';

export const ASSET_DIRS = ['thumbs', 'models', 'files', 'images'] as const;
export type AssetDir = (typeof ASSET_DIRS)[number];

export const dataDir = () => process.env.DATA_DIR || './var';

export const databasePath = () => {
  if (process.env.DATABASE_PATH) return process.env.DATABASE_PATH;
  if (process.env.DATA_DIR) return path.join(process.env.DATA_DIR, 'db', 'guild.db');
  return './var/guild.db';
};

export const uploadDir = () => process.env.UPLOAD_DIR || path.join(dataDir(), 'uploads');

export function ensureDataDirs(options?: { dbFile?: string; uploads?: string }) {
  const dbFile = options?.dbFile ?? databasePath();
  if (dbFile && dbFile !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbFile)), { recursive: true });
  }
  const uploads = options?.uploads ?? uploadDir();
  if (uploads) {
    for (const dir of ASSET_DIRS) {
      fs.mkdirSync(path.resolve(uploads, dir), { recursive: true });
    }
  }
}
