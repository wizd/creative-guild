import { getDb } from '@/lib/db.ts';
import { countByCategory, countByFeature, listProjects, toProjectListItem } from '@/lib/projects.ts';
import {
  CATEGORIES,
  ENGINEERING_FILTERS,
  SORT_OPTIONS,
  type Category,
  type EngineeringFilter,
  type SortOption,
} from '@/lib/taxonomy.ts';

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

  const rawFeature = searchParams.get('feature')?.trim() || undefined;
  let feature: EngineeringFilter | undefined;
  if (rawFeature) {
    if (!(ENGINEERING_FILTERS as readonly string[]).includes(rawFeature)) {
      return Response.json({ error: `Invalid feature: ${rawFeature}` }, { status: 400, headers: NO_STORE });
    }
    feature = rawFeature as EngineeringFilter;
  } else if (searchParams.get('has_lceda_pcb') === '1' || searchParams.get('has_lceda_pcb') === 'true') {
    feature = 'lceda_pcb';
  } else if (searchParams.get('has_pcb_3d') === '1' || searchParams.get('has_pcb_3d') === 'true') {
    feature = 'pcb_3d';
  } else if (searchParams.get('has_software_ui') === '1' || searchParams.get('has_software_ui') === 'true') {
    feature = 'software_ui';
  } else if (searchParams.get('has_assembly_gallery') === '1' || searchParams.get('has_assembly_gallery') === 'true') {
    feature = 'assembly_gallery';
  } else if (searchParams.get('has_scene_previews') === '1' || searchParams.get('has_scene_previews') === 'true') {
    feature = 'scene_previews';
  } else if (searchParams.get('has_model_gallery') === '1' || searchParams.get('has_model_gallery') === 'true') {
    feature = 'model_gallery';
  }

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
  const counts = countByCategory(db, query, feature);
  const featureCounts = countByFeature(db, category, query);
  const { projects, total } = listProjects(db, {
    category,
    query,
    feature,
    limit: parsedLimit,
    offset: parsedOffset,
    sort,
  });

  return Response.json(
    {
      projects: projects.map(toProjectListItem),
      total,
      counts,
      featureCounts,
      limit: parsedLimit,
      offset: parsedOffset,
    },
    { headers: NO_STORE },
  );
}
