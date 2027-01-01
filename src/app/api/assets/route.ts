import { ASSET_KINDS, MAX_IMAGE_BYTES, MAX_MULTIPART_BYTES, saveAsset, type AssetKind } from '@/lib/assets.ts';
import { authenticateBearer } from '@/lib/credentials.ts';
import { getDb } from '@/lib/db.ts';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_REQUEST_BYTES = MAX_MULTIPART_BYTES + 2 * 1024 * 1024;

export async function POST(request: Request) {
  const db = getDb();
  const auth = authenticateBearer(db, request.headers.get('authorization'));
  if (!auth.authenticated) {
    return Response.json(
      { error: 'Missing or invalid "Authorization: Bearer <token>" header' },
      { status: 401, headers: NO_STORE },
    );
  }

  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) {
    return Response.json(
      { error: 'Upload exceeds 50 MB limit' },
      { status: 413, headers: NO_STORE },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: 'Expected multipart/form-data body with fields "file" and "kind"' },
      { status: 400, headers: NO_STORE },
    );
  }

  const kindRaw = String(form.get('kind') ?? '').trim();
  if (!(ASSET_KINDS as readonly string[]).includes(kindRaw)) {
    return Response.json(
      { error: 'Field "kind" must be one of thumb, model, file, image' },
      { status: 400, headers: NO_STORE },
    );
  }
  const kind = kindRaw as AssetKind;
  const maxBytes = kind === 'image' ? MAX_IMAGE_BYTES : MAX_MULTIPART_BYTES;

  const file = form.get('file');
  if (!(file instanceof File)) {
    return Response.json({ error: 'Field "file" must be a file upload' }, { status: 400, headers: NO_STORE });
  }
  if (file.size > maxBytes) {
    return Response.json(
      { error: `File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit` },
      { status: 413, headers: NO_STORE },
    );
  }

  const data = Buffer.from(await file.arrayBuffer());
  const saved = saveAsset({
    kind,
    filename: file.name || 'upload.bin',
    data,
    maxBytes,
  });
  if (!saved.ok) {
    return Response.json({ error: saved.error }, { status: saved.status, headers: NO_STORE });
  }
  return Response.json(saved.asset, { status: 201, headers: NO_STORE });
}
