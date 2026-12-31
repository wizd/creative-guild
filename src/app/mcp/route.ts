import { authenticateBearer } from '@/lib/credentials.ts';
import { getDb } from '@/lib/db.ts';
import { RPC, handleRpc, rpcError } from '@/lib/mcp.ts';
import { siteUrl } from '@/lib/site.ts';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 10 * 1024 * 1024;
const NO_STORE = { 'Cache-Control': 'no-store' };

/** Reads the body, giving up as soon as it grows past the limit. */
async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BYTES) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function POST(request: Request) {
  const text = await readBody(request);
  if (text === null) {
    return Response.json(rpcError(null, RPC.invalidRequest, `Body exceeds ${MAX_BYTES} bytes`), {
      status: 413,
      headers: NO_STORE,
    });
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json(rpcError(null, RPC.parse, 'Parse error'), { status: 400, headers: NO_STORE });
  }
  const db = getDb();
  const auth = authenticateBearer(db, request.headers.get('authorization'));
  const response = handleRpc(body, {
    db,
    siteUrl: siteUrl(),
    auth,
  });
  return response
    ? Response.json(response, { headers: NO_STORE })
    : new Response(null, { status: 202, headers: NO_STORE });
}
