import { getDb } from '@/lib/db.ts';
import { RPC, handleRpc, rpcError, tokenAllowsWrite } from '@/lib/mcp.ts';
import { siteUrl } from '@/lib/site.ts';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 512 * 1024;

/** Reads the body, giving up as soon as it grows past the limit. */
async function readBody(request: Request): Promise<string | null> {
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
    return Response.json(rpcError(null, RPC.invalidRequest, `Body exceeds ${MAX_BYTES} bytes`), { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json(rpcError(null, RPC.parse, 'Parse error'), { status: 400 });
  }
  const response = handleRpc(body, {
    db: getDb(),
    siteUrl: siteUrl(),
    canWrite: tokenAllowsWrite(request.headers.get('authorization')),
  });
  return response ? Response.json(response) : new Response(null, { status: 202 });
}
