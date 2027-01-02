import { getDb } from '@/lib/db.ts';
import { analyzeProjectManufacturing, sanitizeMfgPrivateRfqUrl } from '@/lib/manufacture.ts';
import { OUTLET_IDS, isOutletId, type OutletPackConfig } from '@/lib/outlets.ts';
import { getProject } from '@/lib/projects.ts';
import {
  buildOutletManifest,
  buildOutletPackZip,
  buildProjectOutletsOverview,
} from '@/lib/rfq-pack.ts';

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
  const format = url.searchParams.get('format');
  const mfgPrivateRfqUrl = sanitizeMfgPrivateRfqUrl(url.searchParams.get('mfgPrivateRfqUrl')) ?? undefined;

  if (format === 'overview') {
    const overview = buildProjectOutletsOverview(project, { mfgPrivateRfqUrl });
    return Response.json(overview, { status: 200, headers: NO_STORE });
  }

  const rawPlatform = url.searchParams.get('platform');
  if (rawPlatform && !isOutletId(rawPlatform)) {
    return Response.json(
      { error: `Invalid platform. Must be one of the ${OUTLET_IDS.length} verified outlets.` },
      { status: 400, headers: NO_STORE },
    );
  }

  const outletId =
    rawPlatform && isOutletId(rawPlatform)
      ? rawPlatform
      : analyzeProjectManufacturing(project).recommendedPlatform;
  const rawQty = url.searchParams.get('qty');
  const parsedQty = rawQty ? Number(rawQty) : undefined;
  const thomasMode = url.searchParams.get('thomasMode') === 'instant_quote' ? 'instant_quote' : 'search';
  const pcbAssembly = url.searchParams.get('pcbAssembly') === 'pcba' ? 'pcba' : 'bare';
  const rawChannel = url.searchParams.get('channelMode');
  const channelMode =
    rawChannel === 'diy_kit' || rawChannel === 'digital' || rawChannel === 'finished' ? rawChannel : undefined;

  const config: Partial<OutletPackConfig> = {
    outlet: outletId,
    process: url.searchParams.get('process') ?? undefined,
    material: url.searchParams.get('material') ?? undefined,
    finish: url.searchParams.get('finish') ?? undefined,
    tolerance: url.searchParams.get('tolerance') ?? undefined,
    qty: Number.isFinite(parsedQty) ? parsedQty : undefined,
    leadTime: url.searchParams.get('leadTime') ?? undefined,
    notes: url.searchParams.get('notes') ?? undefined,
    thomasMode,
    pcbAssembly,
    printTech: url.searchParams.get('printTech') ?? undefined,
    channelMode,
    targetPrice: url.searchParams.get('targetPrice') ?? undefined,
  };

  if (format === 'manifest') {
    const manifest = buildOutletManifest(project, outletId, config, { mfgPrivateRfqUrl });
    return Response.json(manifest, { status: 200, headers: NO_STORE });
  }

  const { zipBuffer, filename } = buildOutletPackZip(project, outletId, config, { mfgPrivateRfqUrl });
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
