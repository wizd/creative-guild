import { getDb } from '@/lib/db.ts';
import { getProject, listForks } from '@/lib/projects.ts';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

type Context = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { slug } = await params;
  const db = getDb();
  const project = getProject(db, slug);
  if (!project) {
    return Response.json({ error: 'Project not found' }, { status: 404, headers: NO_STORE });
  }
  const forks = listForks(db, project.id);
  return Response.json({ project, forks }, { headers: NO_STORE });
}
