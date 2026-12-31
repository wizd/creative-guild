import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CategoryDot } from '@/components/category-tag.tsx';
import { ProjectCard } from '@/components/project-card.tsx';
import { getDb } from '@/lib/db.ts';
import { getDict, isLang } from '@/lib/i18n.ts';
import { countByCategory, listProjects } from '@/lib/projects.ts';
import { CATEGORIES, type Category } from '@/lib/schema.ts';

const PAGE_SIZE = 24;

type Props = {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const single = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

export default async function HomePage({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = getDict(lang);

  const search = await searchParams;
  const query = single(search.q)?.trim().slice(0, 200) || undefined;
  const category = CATEGORIES.find((c) => c === single(search.category));
  const requested = Math.min(100000, Math.max(1, Math.trunc(Number(single(search.page))) || 1));

  const db = getDb();
  const counts = countByCategory(db, query);
  const total = category ? counts[category] : Object.values(counts).reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requested, pages);
  const { projects } = listProjects(db, { category, query, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });

  const href = (to: { category?: Category; page?: number }) => {
    const next = new URLSearchParams();
    if (query) next.set('q', query);
    if (to.category) next.set('category', to.category);
    if (to.page && to.page > 1) next.set('page', String(to.page));
    return next.size ? `/${lang}?${next}` : `/${lang}`;
  };

  const chip = (label: string, count: number, target?: Category) => (
    <li key={target ?? 'all'} className="shrink-0">
      <Link
        href={href({ category: target })}
        aria-current={category === target ? 'true' : undefined}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-sheet px-4 font-medium whitespace-nowrap hover:border-mat aria-current:border-mat aria-current:bg-mat aria-current:text-on-mat"
      >
        {target && <CategoryDot category={target} />}
        {label}
        <span className="text-sm tabular-nums opacity-75">{count}</span>
      </Link>
    </li>
  );

  return (
    <>
      <h1 className="text-3xl sm:text-4xl">{query ? t.results(total, query) : t.tagline}</h1>
      <nav aria-label={t.categoryNav} className="-mx-4 mt-6 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <ul className="flex gap-2 sm:flex-wrap">
          {chip(t.all, Object.values(counts).reduce((a, b) => a + b, 0))}
          {CATEGORIES.map((c) => chip(t.category[c], counts[c], c))}
        </ul>
      </nav>

      {projects.length ? (
        <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {projects.map((project, i) => (
            <li key={project.id} className="grid">
              <ProjectCard project={project} lang={lang} eager={i < 4} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-6 rounded-lg border border-line bg-sheet px-6 py-14 text-center">
          <h2 className="text-2xl">{t.emptyTitle}</h2>
          <p className="mt-1 text-soft">{t.emptyBody}</p>
          <Link href={`/${lang}`} className="btn-line mt-5">
            {t.clear}
          </Link>
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-4">
          {page > 1 && (
            <Link href={href({ category, page: page - 1 })} rel="prev" className="btn-line">
              {t.prev}
            </Link>
          )}
          <span className="text-soft tabular-nums">{t.page(page, pages)}</span>
          {page < pages && (
            <Link href={href({ category, page: page + 1 })} rel="next" className="btn-line">
              {t.next}
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
