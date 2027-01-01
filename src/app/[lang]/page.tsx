import { notFound } from 'next/navigation';
import { ProjectBrowser } from '@/components/project-browser.tsx';
import { getDb } from '@/lib/db.ts';
import { isLang } from '@/lib/i18n.ts';
import { countByCategory, countByFeature, listProjects, toProjectListItem } from '@/lib/projects.ts';
import { CATEGORIES, ENGINEERING_FILTERS, SORT_OPTIONS } from '@/lib/taxonomy.ts';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 24;

type Props = {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const single = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

export default async function HomePage({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();

  const search = await searchParams;
  const query = single(search.q)?.trim().slice(0, 200) || undefined;
  const category = CATEGORIES.find((c) => c === single(search.category));
  const feature = ENGINEERING_FILTERS.find((f) => f === single(search.feature));
  const sort = SORT_OPTIONS.find((s) => s === single(search.sort)) ?? 'newest';
  const requested = Math.min(100000, Math.max(1, Math.trunc(Number(single(search.page))) || 1));

  const db = getDb();
  const counts = countByCategory(db, query, feature);
  const featureCounts = countByFeature(db, category, query);
  const total = category ? counts[category] : Object.values(counts).reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requested, pages);
  const offset = (page - 1) * PAGE_SIZE;
  const { projects } = listProjects(db, { category, query, feature, sort, limit: PAGE_SIZE, offset });

  return (
    <ProjectBrowser
      lang={lang}
      initialProjects={projects.map(toProjectListItem)}
      initialTotal={total}
      initialCounts={counts}
      initialFeatureCounts={featureCounts}
      initialCategory={category}
      initialFeature={feature}
      initialQuery={query}
      initialSort={sort}
      initialOffset={offset}
      pageSize={PAGE_SIZE}
    />
  );
}
