import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.ts';

export type CredentialRole = 'admin' | 'publisher';

export type CredentialMeta = {
  id: string;
  label: string;
  author_name: string;
  author_url: string | null;
  role: CredentialRole;
  token_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

export type AuthPrincipal = {
  authenticated: boolean;
  source: 'anonymous' | 'env_admin' | 'credential';
  role: 'anonymous' | CredentialRole;
  author_name: string | null;
  author_url: string | null;
  credential_id: string | null;
  label: string | null;
};

export const ANONYMOUS_PRINCIPAL: AuthPrincipal = {
  authenticated: false,
  source: 'anonymous',
  role: 'anonymous',
  author_name: null,
  author_url: null,
  credential_id: null,
  label: null,
};

export const TOKEN_PREFIX = 'cg_live_';

const sha256Buf = (value: string) => createHash('sha256').update(value).digest();
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function generateToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(32).toString('hex')}`;
}

export function extractBearerToken(authorization: string | null): string | null {
  if (!authorization) return null;
  const match = authorization.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

export function permissionsFor(role: AuthPrincipal['role']): string[] {
  if (role === 'admin') {
    return [
      'read',
      'upload_asset',
      'create_project',
      'update_any_project',
      'delete_any_project',
      'fork_project',
      'manage_credentials',
    ];
  }
  if (role === 'publisher') {
    return ['read', 'upload_asset', 'create_project', 'update_own_project', 'delete_own_project', 'fork_project'];
  }
  return ['read'];
}

export function authenticateBearer(
  db: Db,
  authorization: string | null,
  envToken: string | undefined = process.env.GUILD_API_TOKEN,
): AuthPrincipal {
  const rawToken = extractBearerToken(authorization);
  if (!rawToken) return ANONYMOUS_PRINCIPAL;

  if (envToken && envToken.length > 0) {
    if (timingSafeEqual(sha256Buf(rawToken), sha256Buf(envToken))) {
      return {
        authenticated: true,
        source: 'env_admin',
        role: 'admin',
        author_name: 'Guild Admin',
        author_url: null,
        credential_id: null,
        label: 'root-admin',
      };
    }
  }

  const candidateHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT id, label, author_name, author_url, role, token_hash, revoked_at
       FROM credentials
       WHERE token_hash = ?`,
    )
    .get(candidateHash) as
    | {
        id: string;
        label: string;
        author_name: string;
        author_url: string | null;
        role: CredentialRole;
        token_hash: string;
        revoked_at: string | null;
      }
    | undefined;

  if (!row || row.revoked_at !== null) return ANONYMOUS_PRINCIPAL;
  if (!timingSafeEqual(Buffer.from(row.token_hash, 'hex'), Buffer.from(candidateHash, 'hex'))) {
    return ANONYMOUS_PRINCIPAL;
  }

  db.prepare('UPDATE credentials SET last_used_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
  return {
    authenticated: true,
    source: 'credential',
    role: row.role,
    author_name: row.author_name,
    author_url: row.author_url,
    credential_id: row.id,
    label: row.label,
  };
}

export function issueCredential(
  db: Db,
  input: { label: string; author_name: string; author_url?: string | null; role: CredentialRole },
): { token: string; credential: CredentialMeta } {
  const token = generateToken();
  const tokenPrefix = token.slice(0, 14);
  const tokenHash = hashToken(token);
  const credential: CredentialMeta = {
    id: randomUUID(),
    label: input.label,
    author_name: input.author_name,
    author_url: input.author_url ?? null,
    role: input.role,
    token_prefix: tokenPrefix,
    created_at: new Date().toISOString(),
    last_used_at: null,
    revoked_at: null,
  };
  db.prepare(
    `INSERT INTO credentials (id, label, author_name, author_url, role, token_prefix, token_hash, created_at, last_used_at, revoked_at)
     VALUES (@id, @label, @author_name, @author_url, @role, @token_prefix, @token_hash, @created_at, @last_used_at, @revoked_at)`,
  ).run({ ...credential, token_hash: tokenHash });
  return { token, credential };
}

const META_COLUMNS = 'id, label, author_name, author_url, role, token_prefix, created_at, last_used_at, revoked_at';

export function listCredentials(db: Db): CredentialMeta[] {
  return db
    .prepare(`SELECT ${META_COLUMNS} FROM credentials ORDER BY created_at DESC, id`)
    .all() as CredentialMeta[];
}

export function revokeCredential(
  db: Db,
  idOrPrefix: string,
): { ok: true; credential: CredentialMeta } | { ok: false; reason: 'not_found' | 'ambiguous' } {
  const trimmed = idOrPrefix.trim();
  const byId = db.prepare(`SELECT ${META_COLUMNS} FROM credentials WHERE id = ?`).get(trimmed) as
    | CredentialMeta
    | undefined;
  let target = byId;
  if (!target) {
    const matches = db
      .prepare(`SELECT ${META_COLUMNS} FROM credentials WHERE token_prefix = ?`)
      .all(trimmed) as CredentialMeta[];
    if (matches.length > 1) return { ok: false, reason: 'ambiguous' };
    target = matches[0];
  }
  if (!target) return { ok: false, reason: 'not_found' };
  const revokedAt = target.revoked_at ?? new Date().toISOString();
  if (!target.revoked_at) {
    db.prepare('UPDATE credentials SET revoked_at = ? WHERE id = ?').run(revokedAt, target.id);
  }
  return { ok: true, credential: { ...target, revoked_at: revokedAt } };
}
