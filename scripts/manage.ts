// node scripts/manage.ts list | delete <slug> | backup <file>
import { databasePath, openDb } from '../src/lib/db.ts';
import { deleteProject } from '../src/lib/projects.ts';

const [command, argument] = process.argv.slice(2);
const db = openDb(databasePath());

if (command === 'list') {
  console.table(db.prepare('SELECT slug, title_zh, category, forked_phase, created_at FROM projects ORDER BY created_at DESC').all());
} else if (command === 'delete' && argument) {
  const deleted = deleteProject(db, argument);
  console.log(deleted ? `Deleted ${argument}.` : `No project with slug ${argument}.`);
  process.exitCode = deleted ? 0 : 1;
} else if (command === 'backup' && argument) {
  await db.backup(argument);
  console.log(`Backed up to ${argument}.`);
} else {
  console.error('Usage: node scripts/manage.ts list | delete <slug> | backup <file>');
  process.exitCode = 2;
}
db.close();
