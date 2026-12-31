// node scripts/manage.ts list | delete <id_or_slug> | backup <file>
// node scripts/manage.ts token create --name <author> --label <label> [--role publisher|admin] [--url <https://...>]
// node scripts/manage.ts token list
// node scripts/manage.ts token revoke <id_or_prefix>
import { issueCredential, listCredentials, revokeCredential, type CredentialRole } from '../src/lib/credentials.ts';
import { databasePath, openDb } from '../src/lib/db.ts';
import { deleteProject } from '../src/lib/projects.ts';

function flagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

const args = process.argv.slice(2);
const [command, subcommand, ...rest] = args;
const db = openDb(databasePath());

try {
  if (command === 'list') {
    console.table(
      db
        .prepare(
          'SELECT slug, title_zh, category, author_name, license, forked_phase, created_at FROM projects ORDER BY created_at DESC',
        )
        .all(),
    );
  } else if (command === 'delete' && subcommand) {
    const deleted = deleteProject(db, subcommand);
    console.log(deleted ? `Deleted ${subcommand}.` : `No project matching ${subcommand}.`);
    process.exitCode = deleted ? 0 : 1;
  } else if (command === 'backup' && subcommand) {
    await db.backup(subcommand);
    console.log(`Backed up to ${subcommand}.`);
  } else if (command === 'token' && subcommand === 'create') {
    const author = flagValue(rest, '--name')?.trim();
    const label = flagValue(rest, '--label')?.trim();
    const roleRaw = (flagValue(rest, '--role')?.trim() || 'publisher') as CredentialRole;
    const url = flagValue(rest, '--url')?.trim();
    if (!author || !label || (roleRaw !== 'publisher' && roleRaw !== 'admin')) {
      console.error(
        'Usage: node scripts/manage.ts token create --name <author> --label <label> [--role publisher|admin] [--url <https://...>]',
      );
      process.exitCode = 2;
    } else {
      const issued = issueCredential(db, {
        author_name: author,
        label,
        role: roleRaw,
        author_url: url,
      });
      console.log(JSON.stringify(issued, null, 2));
    }
  } else if (command === 'token' && subcommand === 'list') {
    console.table(listCredentials(db));
  } else if (command === 'token' && subcommand === 'revoke' && rest[0]) {
    const result = revokeCredential(db, rest[0]);
    if (!result.ok) {
      console.error(
        result.reason === 'ambiguous'
          ? `Multiple credentials match prefix "${rest[0]}". Specify the full credential id.`
          : `No credential matching "${rest[0]}".`,
      );
      process.exitCode = 1;
    } else {
      console.log(`Revoked credential ${result.credential.id} (${result.credential.token_prefix}).`);
    }
  } else {
    console.error(
      [
        'Usage:',
        '  node scripts/manage.ts list',
        '  node scripts/manage.ts delete <id_or_slug>',
        '  node scripts/manage.ts backup <file>',
        '  node scripts/manage.ts token create --name <author> --label <label> [--role publisher|admin] [--url <https://...>]',
        '  node scripts/manage.ts token list',
        '  node scripts/manage.ts token revoke <id_or_prefix>',
      ].join('\n'),
    );
    process.exitCode = 2;
  }
} finally {
  db.close();
}
