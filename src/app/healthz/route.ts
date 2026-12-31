import { getDb } from '@/lib/db.ts';

export const dynamic = 'force-dynamic';

export function GET() {
  const { projects } = getDb().prepare('SELECT count(*) AS projects FROM projects').get() as { projects: number };
  return Response.json({ ok: true, projects });
}
