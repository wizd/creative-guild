import { getDb } from '@/lib/db.ts';
import { countByCategory, listProjects } from '@/lib/projects.ts';
import { CATEGORIES, SORT_OPTIONS, type Category, type SortOption } from '@/lib/taxonomy.ts';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

export function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawCategory = searchParams.get('category')?.trim() || undefined;
  let category: Category | undefined;
  if (rawCategory) {
    if (!(CATEGORIES as readonly string[]).includes(rawCategory)) {
      return Response.json({ error: `Invalid category: ${rawCategory}` }, { status: 400, headers: NO_STORE });
    }
    category = rawCategory as Category;
  }

  const query = searchParams.get('q')?.trim().slice(0, 200) || undefined;

  const rawLimit = searchParams.get('limit');
  const parsedLimit = rawLimit === null || rawLimit === '' ? 24 : Math.trunc(Number(rawLimit));
  if (!Number.isFinite(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
    return Response.json({ error: 'limit must be an integer between 1 and 100' }, { status: 400, headers: NO_STORE });
  }

  const rawOffset = searchParams.get('offset');
  const parsedOffset = rawOffset === null || rawOffset === '' ? 0 : Math.trunc(Number(rawOffset));
  if (!Number.isFinite(parsedOffset) || parsedOffset < 0) {
    return Response.json({ error: 'offset must be a non-negative integer' }, { status: 400, headers: NO_STORE });
  }

  const rawSort = searchParams.get('sort')?.trim() || 'newest';
  if (!(SORT_OPTIONS as readonly string[]).includes(rawSort)) {
    return Response.json({ error: `Invalid sort: ${rawSort}` }, { status: 400, headers: NO_STORE });
  }
  const sort = rawSort as SortOption;

  const db = getDb();
  const counts = countByCategory(db, query);
  const { projects, total } = listProjects(db, {
    category,
    query,
    limit: parsedLimit,
    offset: parsedOffset,
    sort,
  });

  return Response.json(
    { projects, total, counts, limit: parsedLimit, offset: parsedOffset },
    { headers: NO_STORE },
  );
}
