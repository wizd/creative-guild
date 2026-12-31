import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Db } from './db.ts';
import { createProject, forkProject, getProject, listForks, listProjects } from './projects.ts';
import {
  createProjectInput,
  forkProjectInput,
  getProjectInput,
  listProjectsInput,
  type Project,
} from './schema.ts';

export const RPC = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  unauthorized: -32001,
  notFound: -32004,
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

export type Context = { db: Db; siteUrl: string; canWrite: boolean };

type Method = {
  description: string;
  writes: boolean;
  input: z.ZodType;
  run: (params: unknown, ctx: Context) => Record<string, unknown>;
};

const withUrl = (project: Project, { siteUrl }: Context) => ({
  ...project,
  url: `${siteUrl}/en/projects/${project.slug}`,
});

const summary = (project: Project, ctx: Context) => {
  const { phases, bom, ...rest } = withUrl(project, ctx);
  return { ...rest, phases: phases.map(({ key, status }) => ({ key, status })), bom_items: bom.length };
};

const notFound = (ref: string) => new RpcError(RPC.notFound, `Project not found: ${ref}`);

function method<S extends z.ZodType>(
  description: string,
  writes: boolean,
  input: S,
  run: (params: z.output<S>, ctx: Context) => Record<string, unknown>,
): Method {
  return { description, writes, input, run: run as Method['run'] };
}

export const METHODS: Record<string, Method> = {
  list_projects: method(
    'List maker projects, newest first. Filter by category and free-text query.',
    false,
    listProjectsInput,
    (params, ctx) => {
      const { projects, total } = listProjects(ctx.db, params);
      return { projects: projects.map((p) => summary(p, ctx)), total, limit: params.limit, offset: params.offset };
    },
  ),
  get_project: method(
    'Get one project in full: phases, bill of materials, assembly steps, and its forks.',
    false,
    getProjectInput,
    (params, ctx) => {
      const project = getProject(ctx.db, params.project);
      if (!project) throw notFound(params.project);
      const forks = listForks(ctx.db, project.id).map(({ id, slug, forked_phase }) => ({ id, slug, forked_phase }));
      return { project: withUrl(project, ctx), forks };
    },
  ),
  create_project: method(
    'Publish a new project. Give a title in Chinese or English; a missing language falls back to the other.',
    true,
    createProjectInput,
    (params, ctx) => ({ project: withUrl(createProject(ctx.db, params), ctx) }),
  ),
  fork_project: method(
    'Fork a project from one of its phases into a new, independent project.',
    true,
    forkProjectInput,
    (params, ctx) => {
      const project = forkProject(ctx.db, params);
      if (!project) throw notFound(params.project);
      return { project: withUrl(project, ctx) };
    },
  ),
};

function call(name: string, params: unknown, ctx: Context) {
  const target = Object.hasOwn(METHODS, name) ? METHODS[name] : undefined;
  if (!target) throw new RpcError(RPC.methodNotFound, `Method not found: ${name}`);
  if (target.writes && !ctx.canWrite) {
    throw new RpcError(RPC.unauthorized, `${name} needs a valid "Authorization: Bearer <token>" header`);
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
function dispatch(name: string, params: unknown, ctx: Context): unknown {
  switch (name) {
    case 'initialize': {
      const wanted = (params as { protocolVersion?: string } | undefined)?.protocolVersion;
      return {
        protocolVersion: wanted && PROTOCOL_VERSIONS.includes(wanted) ? wanted : PROTOCOL_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'creative-guild', version: '0.1.0' },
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
          annotations: { readOnlyHint: !m.writes, destructiveHint: false },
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

function handleOne(body: unknown, ctx: Context): RpcResponse | null {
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
  if (!Array.isArray(body)) return handleOne(body, ctx);
  if (body.length === 0) return rpcError(null, RPC.invalidRequest, 'Invalid Request');
  if (body.length > MAX_BATCH) return rpcError(null, RPC.invalidRequest, `A batch holds at most ${MAX_BATCH} requests`);
  const responses = body.map((item) => handleOne(item, ctx)).filter((r) => r !== null);
  return responses.length ? responses : null;
}

/** Without a configured token, writes are open in development and closed in production. */
export function tokenAllowsWrite(authorization: string | null, token = process.env.GUILD_API_TOKEN) {
  if (!token) return process.env.NODE_ENV !== 'production';
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${token}`));
}
