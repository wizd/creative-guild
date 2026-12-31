// node scripts/import.ts <file.json> [--if-empty]
// Validates every record, then upserts them by slug in one transaction.
import fs from 'node:fs';
import { z } from 'zod';
import { databasePath, openDb } from '../src/lib/db.ts';
import { importProjects } from '../src/lib/projects.ts';
import { importRecord } from '../src/lib/schema.ts';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: node scripts/import.ts <file.json> [--if-empty]');
  process.exit(2);
}

const parsed = z.array(importRecord).min(1).safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
if (!parsed.success) {
  console.error(`${file} is not valid; nothing was imported.\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}

const db = openDb(databasePath());
const { n } = db.prepare('SELECT count(*) AS n FROM projects').get() as { n: number };
if (args.includes('--if-empty') && n > 0) {
  console.log(`Database already holds ${n} projects; import skipped.`);
} else {
  importProjects(db, parsed.data);
  console.log(`Imported ${parsed.data.length} projects into ${databasePath()}.`);
}
db.close();
