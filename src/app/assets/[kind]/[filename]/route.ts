import fs from 'node:fs';
import { Readable } from 'node:stream';
import { resolveAssetFile } from '../../../../lib/assets.ts';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ kind: string; filename: string }> };

function buildHeaders(mime: string, ext: string, size: number, etag: string): Record<string, string> {
  return {
    'Content-Type': mime,
    'Content-Length': String(size),
    ETag: etag,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'X-Content-Type-Options': 'nosniff',
    ...(ext === 'svg' ? { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}),
  };
}

function statAsset(kind: string, filename: string) {
  const resolved = resolveAssetFile(kind, filename);
  if (!resolved) return { error: 400 as const };
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(resolved.filePath);
  } catch {
    return { error: 404 as const };
  }
  if (!stat.isFile() || stat.isSymbolicLink()) return { error: 404 as const };
  const etag = `"${filename}-${stat.size}"`;
  return { resolved, stat, etag };
}

export async function GET(request: Request, { params }: Context) {
  const { kind, filename } = await params;
  const found = statAsset(kind, filename);
  if ('error' in found) {
    return new Response(found.error === 400 ? 'Bad Request' : 'Not Found', {
      status: found.error,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const headers = buildHeaders(found.resolved.mime, found.resolved.ext, found.stat.size, found.etag);
  if (request.headers.get('if-none-match') === found.etag) {
    return new Response(null, { status: 304, headers });
  }
  const nodeStream = fs.createReadStream(found.resolved.filePath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  return new Response(webStream, { status: 200, headers });
}

export async function HEAD(_request: Request, { params }: Context) {
  const { kind, filename } = await params;
  const found = statAsset(kind, filename);
  if ('error' in found) {
    return new Response(null, { status: found.error, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(null, {
    status: 200,
    headers: buildHeaders(found.resolved.mime, found.resolved.ext, found.stat.size, found.etag),
  });
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Max-Age': '86400',
    },
  });
}
