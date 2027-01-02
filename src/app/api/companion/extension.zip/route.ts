import { buildCompanionExtensionZip, COMPANION_EXTENSION_FILENAME } from '@/lib/companion-pack.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const zipBuffer = buildCompanionExtensionZip();
  return new Response(new Uint8Array(zipBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Length': String(zipBuffer.length),
      'Content-Disposition': `attachment; filename="${COMPANION_EXTENSION_FILENAME}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
