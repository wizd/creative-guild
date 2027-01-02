import { getDb } from '@/lib/db.ts';
import { isManufacturePlatform, sanitizeMfgPrivateRfqUrl } from '@/lib/manufacture.ts';
import { getProject } from '@/lib/projects.ts';
import { buildRfqManifest, buildRfqPackZip, resolveEffectiveConfig } from '@/lib/rfq-pack.ts';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { slug } = await params;
  const db = getDb();
  const project = getProject(db, slug);
  if (!project) {
    return Response.json({ error: 'Project not found' }, { status: 404, headers: NO_STORE });
  }

  const url = new URL(request.url);
  const rawPlatform = url.searchParams.get('platform');
  if (rawPlatform && !isManufacturePlatform(rawPlatform)) {
    return Response.json(
      { error: 'platform must be one of xometry, mfg, thomasnet' },
      { status: 400, headers: NO_STORE },
    );
  }

  const rawQty = url.searchParams.get('qty');
  const parsedQty = rawQty ? Number(rawQty) : undefined;
  const thomasMode = url.searchParams.get('thomasMode') === 'instant_quote' ? 'instant_quote' : 'search';
  const mfgPrivateRfqUrl = sanitizeMfgPrivateRfqUrl(url.searchParams.get('mfgPrivateRfqUrl')) ?? undefined;

  const config = resolveEffectiveConfig(project, {
    platform: rawPlatform && isManufacturePlatform(rawPlatform) ? rawPlatform : undefined,
    process: url.searchParams.get('process') ?? undefined,
    material: url.searchParams.get('material') ?? undefined,
    finish: url.searchParams.get('finish') ?? undefined,
    tolerance: url.searchParams.get('tolerance') ?? undefined,
    qty: Number.isFinite(parsedQty) ? parsedQty : undefined,
    leadTime: url.searchParams.get('leadTime') ?? undefined,
    notes: url.searchParams.get('notes') ?? undefined,
    thomasMode,
  });

  if (url.searchParams.get('format') === 'manifest') {
    const manifest = buildRfqManifest(project, config, { mfgPrivateRfqUrl });
    return Response.json(manifest, { status: 200, headers: NO_STORE });
  }

  const { zipBuffer, filename } = buildRfqPackZip(project, config, { mfgPrivateRfqUrl });
  return new Response(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(zipBuffer.length),
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
