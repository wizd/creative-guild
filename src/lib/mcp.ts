import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { MAX_MCP_ASSET_BYTES, saveAsset } from './assets.ts';
import {
  ANONYMOUS_PRINCIPAL,
  issueCredential,
  listCredentials,
  permissionsFor,
  revokeCredential,
  type AuthPrincipal,
} from './credentials.ts';
import type { Db } from './db.ts';
import {
  createProject,
  deleteProjectAuthorized,
  forkProject,
  getProject,
  listForks,
  listProjects,
  updateProject,
  upsertProject,
} from './projects.ts';
import {
  createProjectInput,
  deleteProjectInput,
  forkProjectInput,
  getProjectInput,
  issueCredentialInput,
  listCredentialsInput,
  listProjectsInput,
  revokeCredentialInput,
  updateProjectInput,
  uploadAssetInput,
  upsertProjectInput,
  whoamiInput,
  type Project,
} from './schema.ts';

export const RPC = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  unauthorized: -32001,
  forbidden: -32003,
  notFound: -32004,
  payloadTooLarge: -32013,
} as const;

class RpcError extends Error {
  code: number;
  data?: unknown;
  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.code = code;
    this.data = data;
  }
}

export type AccessLevel = 'public' | 'publisher' | 'admin';

export type Context = {
  db: Db;
  siteUrl: string;
  auth?: AuthPrincipal;
  canWrite?: boolean;
  uploadDir?: string;
};

type Method = {
  description: string;
  access: AccessLevel;
  writes: boolean;
  destructive?: boolean;
  input: z.ZodType;
  run: (params: unknown, ctx: ResolvedContext) => Record<string, unknown>;
};

type ResolvedContext = {
  db: Db;
  siteUrl: string;
  auth: AuthPrincipal;
  uploadDir?: string;
};

function resolveContext(ctx: Context): ResolvedContext {
  if (ctx.auth) {
    return { db: ctx.db, siteUrl: ctx.siteUrl, auth: ctx.auth, uploadDir: ctx.uploadDir };
  }
  if (ctx.canWrite) {
    return {
      db: ctx.db,
      siteUrl: ctx.siteUrl,
      auth: {
        authenticated: true,
        source: 'env_admin',
        role: 'admin',
        author_name: 'Guild Admin',
        author_url: null,
        credential_id: null,
        label: 'root-admin',
      },
      uploadDir: ctx.uploadDir,
    };
  }
  return { db: ctx.db, siteUrl: ctx.siteUrl, auth: ANONYMOUS_PRINCIPAL, uploadDir: ctx.uploadDir };
}

const withUrl = (project: Project, { siteUrl }: ResolvedContext) => ({
  ...project,
  url: `${siteUrl}/en/projects/${project.slug}`,
});

const summary = (project: Project, ctx: ResolvedContext) => {
  const { phases, bom, engineering_spec: _omit, ...rest } = withUrl(project, ctx);
  return { ...rest, phases: phases.map(({ key, status }) => ({ key, status })), bom_items: bom.length };
};

const notFound = (ref: string) => new RpcError(RPC.notFound, `Project not found: ${ref}`);
const forbidden = (message: string) => new RpcError(RPC.forbidden, message);

function method<S extends z.ZodType>(
  description: string,
  access: AccessLevel,
  input: S,
  run: (params: z.output<S>, ctx: ResolvedContext) => Record<string, unknown>,
  options?: { destructive?: boolean },
): Method {
  return {
    description,
    access,
    writes: access !== 'public',
    destructive: options?.destructive ?? false,
    input,
    run: run as Method['run'],
  };
}

function decodeBase64Strict(raw: string): Buffer | null {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned || cleaned.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) return null;
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0) return null;
  return buf;
}

export const METHODS: Record<string, Method> = {
  list_projects: method(
    'List maker projects, newest first (or sorted by difficulty/cost). Filter by category, engineering feature (lceda_pcb/pcb_3d/assembly_gallery/scene_previews), and free-text query.',
    'public',
    listProjectsInput,
    (params, ctx) => {
      const { projects, total } = listProjects(ctx.db, params);
      return {
        projects: projects.map((p) => summary(p, ctx)),
        total,
        limit: params.limit,
        offset: params.offset,
      };
    },
  ),
  get_project: method(
    'Get one project in full: phases, bill of materials, engineering_spec (PCB/scene previews/assembly gallery/wiring/pin check/QC gates), assembly steps, author, license, and forks.',
    'public',
    getProjectInput,
    (params, ctx) => {
      const project = getProject(ctx.db, params.project);
      if (!project) throw notFound(params.project);
      const forks = listForks(ctx.db, project.id).map(({ id, slug, forked_phase }) => ({ id, slug, forked_phase }));
      return { project: withUrl(project, ctx), forks };
    },
  ),
  whoami: method(
    'Inspect the current credential status, role, author name, credential id, and granted permissions.',
    'public',
    whoamiInput,
    (_params, ctx) => ({
      authenticated: ctx.auth.authenticated,
      role: ctx.auth.role,
      author_name: ctx.auth.author_name,
      author_url: ctx.auth.author_url,
      credential_id: ctx.auth.credential_id,
      label: ctx.auth.label,
      permissions: permissionsFor(ctx.auth.role),
    }),
  ),
  create_project: method(
    'Publish a new project. Give a title in Chinese or English; a missing language falls back to the other.',
    'publisher',
    createProjectInput,
    (params, ctx) => ({ project: withUrl(createProject(ctx.db, params, ctx.auth), ctx) }),
  ),
  update_project: method(
    'Partially update an existing project by id or slug. Publishers can update their own projects; admins can update any project.',
    'publisher',
    updateProjectInput,
    (params, ctx) => {
      const result = updateProject(ctx.db, params, ctx.auth);
      if (!result.ok) {
        if (result.reason === 'not_found') throw notFound(params.project);
        throw forbidden('You can only update projects owned by your credential');
      }
      return { project: withUrl(result.project, ctx) };
    },
  ),
  upsert_project: method(
    'Idempotently create or update a project by slug without creating duplicate -2 slugs. Checks ownership on update.',
    'publisher',
    upsertProjectInput,
    (params, ctx) => {
      const result = upsertProject(ctx.db, params, ctx.auth);
      if (!result.ok) {
        throw forbidden('You can only update projects owned by your credential');
      }
      return { project: withUrl(result.project, ctx), created: result.created };
    },
  ),
  delete_project: method(
    'Delete a project by id or slug. Publishers can delete their own projects; admins can delete any project.',
    'publisher',
    deleteProjectInput,
    (params, ctx) => {
      const result = deleteProjectAuthorized(ctx.db, params.project, ctx.auth);
      if (!result.ok) {
        if (result.reason === 'not_found') throw notFound(params.project);
        throw forbidden('You can only delete projects owned by your credential');
      }
      return { deleted: true, ...result.deleted };
    },
    { destructive: true },
  ),
  fork_project: method(
    'Fork a project from one of its phases into a new, independent project.',
    'publisher',
    forkProjectInput,
    (params, ctx) => {
      const project = forkProject(ctx.db, params, ctx.auth);
      if (!project) throw notFound(params.project);
      return { project: withUrl(project, ctx) };
    },
  ),
  upload_asset: method(
    'Upload a thumbnail, high-res engineering image (kind=image), 3D model, or downloadable file via base64 (decoded max 6 MB; use POST /api/assets for larger files up to 50 MB or 15 MB for image).',
    'publisher',
    uploadAssetInput,
    (params, ctx) => {
      const data = decodeBase64Strict(params.content_base64);
      if (!data) throw new RpcError(RPC.invalidParams, 'content_base64 must be valid non-empty base64');
      if (data.length > MAX_MCP_ASSET_BYTES) {
        throw new RpcError(
          RPC.payloadTooLarge,
          `Decoded asset exceeds 6 MB limit (${data.length} bytes). Use POST /api/assets (multipart/form-data, up to 50 MB) for larger files.`,
        );
      }
      const saved = saveAsset({
        kind: params.kind,
        filename: params.filename,
        data,
        maxBytes: MAX_MCP_ASSET_BYTES,
        baseDir: ctx.uploadDir,
      });
      if (!saved.ok) {
        throw new RpcError(saved.status === 413 ? RPC.payloadTooLarge : RPC.invalidParams, saved.error);
      }
      return saved.asset;
    },
  ),
  issue_credential: method(
    'Admin only: issue a new maker publisher/admin API credential. Returns the plaintext token once.',
    'admin',
    issueCredentialInput,
    (params, ctx) => issueCredential(ctx.db, params),
  ),
  list_credentials: method(
    'Admin only: list issued credentials with prefix and usage status (never returns tokens or hashes).',
    'admin',
    listCredentialsInput,
    (_params, ctx) => ({ credentials: listCredentials(ctx.db) }),
  ),
  revoke_credential: method(
    'Admin only: revoke an issued credential by id or token_prefix.',
    'admin',
    revokeCredentialInput,
    (params, ctx) => {
      const result = revokeCredential(ctx.db, params.credential);
      if (!result.ok) {
        if (result.reason === 'ambiguous') {
          throw new RpcError(RPC.invalidParams, 'token_prefix matches multiple credentials; pass full credential id');
        }
        throw new RpcError(RPC.notFound, `Credential not found: ${params.credential}`);
      }
      return { credential: result.credential };
    },
    { destructive: true },
  ),
};

function call(name: string, params: unknown, ctx: ResolvedContext) {
  const target = Object.hasOwn(METHODS, name) ? METHODS[name] : undefined;
  if (!target) throw new RpcError(RPC.methodNotFound, `Method not found: ${name}`);
  if (target.access !== 'public') {
    if (!ctx.auth.authenticated) {
      throw new RpcError(RPC.unauthorized, `${name} needs a valid "Authorization: Bearer <token>" header`);
    }
    if (target.access === 'admin' && ctx.auth.role !== 'admin') {
      throw new RpcError(RPC.forbidden, `${name} requires an admin credential`);
    }
  }
  const parsed = target.input.safeParse(params ?? {});
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new RpcError(RPC.invalidParams, 'Invalid params', issues);
  }
  return target.run(parsed.data, ctx);
}

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];

const toolCall = z.object({ name: z.string(), arguments: z.record(z.string(), z.unknown()).optional() });

/** The MCP lifecycle and tool methods, so that standard MCP clients can connect to the same endpoint. */
function dispatch(name: string, params: unknown, ctx: ResolvedContext): unknown {
  switch (name) {
    case 'initialize': {
      const wanted = (params as { protocolVersion?: string } | undefined)?.protocolVersion;
      return {
        protocolVersion: wanted && PROTOCOL_VERSIONS.includes(wanted) ? wanted : PROTOCOL_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'creative-guild', version: '0.2.0' },
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return {
        tools: Object.entries(METHODS).map(([toolName, m]) => ({
          name: toolName,
          description: m.description,
          inputSchema: z.toJSONSchema(m.input, { io: 'input' }),
          annotations: { readOnlyHint: !m.writes, destructiveHint: Boolean(m.destructive) },
        })),
      };
    case 'tools/call': {
      const parsed = toolCall.safeParse(params);
      if (!parsed.success) throw new RpcError(RPC.invalidParams, 'tools/call needs a tool name and arguments');
      try {
        const result = call(parsed.data.name, parsed.data.arguments, ctx);
        return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result };
      } catch (error) {
        // Tool failures go back as results so that the model can read and correct them.
        if (!(error instanceof RpcError) || error.code === RPC.methodNotFound) throw error;
        const text = JSON.stringify({ code: error.code, message: error.message, data: error.data });
        return { content: [{ type: 'text', text }], isError: true };
      }
    }
    default:
      return call(name, params, ctx);
  }
}

type RpcId = string | number | null;
export type RpcResponse = { jsonrpc: '2.0'; id: RpcId } & (
  | { result: unknown }
  | { error: { code: number; message: string; data?: unknown } }
);

export const rpcError = (id: RpcId, code: number, message: string, data?: unknown): RpcResponse => ({
  jsonrpc: '2.0',
  id,
  error: { code, message, ...(data === undefined ? {} : { data }) },
});

const request = z.object({
  jsonrpc: z.literal('2.0'),
  method: z.string(),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  params: z.union([z.record(z.string(), z.unknown()), z.array(z.unknown())]).optional(),
});

function handleOne(body: unknown, ctx: ResolvedContext): RpcResponse | null {
  const parsed = request.safeParse(body);
  if (!parsed.success) return rpcError(null, RPC.invalidRequest, 'Invalid Request');
  const { id, method: name, params } = parsed.data;
  // The spec forbids answering notifications, and no method here is useful without an answer.
  if (id === undefined) return null;
  try {
    return { jsonrpc: '2.0', id, result: dispatch(name, params, ctx) };
  } catch (error) {
    if (error instanceof RpcError) return rpcError(id, error.code, error.message, error.data);
    console.error('mcp', name, error);
    return rpcError(id, RPC.internal, 'Internal error');
  }
}

export const MAX_BATCH = 20;

/** Returns null when there is nothing to answer (notifications only). */
export function handleRpc(body: unknown, ctx: Context): RpcResponse | RpcResponse[] | null {
  const resolved = resolveContext(ctx);
  if (!Array.isArray(body)) return handleOne(body, resolved);
  if (body.length === 0) return rpcError(null, RPC.invalidRequest, 'Invalid Request');
  if (body.length > MAX_BATCH) return rpcError(null, RPC.invalidRequest, `A batch holds at most ${MAX_BATCH} requests`);
  const responses = body.map((item) => handleOne(item, resolved)).filter((r) => r !== null);
  return responses.length ? responses : null;
}

/** Legacy root-token helper kept for compatibility. */
export function tokenAllowsWrite(authorization: string | null, token = process.env.GUILD_API_TOKEN) {
  if (!token) return process.env.NODE_ENV !== 'production';
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${token}`));
}
