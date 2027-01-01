'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getDict, type Lang } from '@/lib/i18n.ts';
import type { ProjectListItem } from '@/lib/schema.ts';
import {
  CATEGORIES,
  ENGINEERING_FILTERS,
  SORT_OPTIONS,
  type Category,
  type EngineeringFilter,
  type SortOption,
} from '@/lib/taxonomy.ts';
import { CategoryDot } from './category-tag.tsx';
import { ProjectCard } from './project-card.tsx';
import { GUILD_SEARCH_EVENT, GUILD_SYNC_SEARCH_EVENT } from './search-input.tsx';

type Props = {
  lang: Lang;
  initialProjects: ProjectListItem[];
  initialTotal: number;
  initialCounts: Record<Category, number>;
  initialFeatureCounts: Record<EngineeringFilter, number>;
  initialCategory?: Category;
  initialFeature?: EngineeringFilter;
  initialQuery?: string;
  initialSort: SortOption;
  initialOffset: number;
  pageSize: number;
};

type ApiResponse = {
  projects: ProjectListItem[];
  total: number;
  counts: Record<Category, number>;
  featureCounts: Record<EngineeringFilter, number>;
  limit: number;
  offset: number;
};

function buildPageHref(
  lang: Lang,
  state: { category?: Category; feature?: EngineeringFilter; query?: string; sort?: SortOption; page?: number },
) {
  const next = new URLSearchParams();
  if (state.query) next.set('q', state.query);
  if (state.category) next.set('category', state.category);
  if (state.feature) next.set('feature', state.feature);
  if (state.sort && state.sort !== 'newest') next.set('sort', state.sort);
  if (state.page && state.page > 1) next.set('page', String(state.page));
  return next.size ? `/${lang}?${next}` : `/${lang}`;
}

function SkeletonGrid() {
  return (
    <ul aria-busy="true" className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <li key={i} className="overflow-hidden rounded-lg border border-line bg-sheet">
          <div className="aspect-4/3 w-full animate-pulse bg-line/60" />
          <div className="space-y-3 p-4">
            <div className="h-6 w-3/4 animate-pulse rounded bg-line/60" />
            <div className="h-4 w-full animate-pulse rounded bg-line/40" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-line/40" />
            <div className="h-3 w-full animate-pulse rounded bg-line/50" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ProjectBrowser({
  lang,
  initialProjects,
  initialTotal,
  initialCounts,
  initialFeatureCounts,
  initialCategory,
  initialFeature,
  initialQuery,
  initialSort,
  initialOffset,
  pageSize,
}: Props) {
  const t = getDict(lang);
  const [projects, setProjects] = useState<ProjectListItem[]>(initialProjects);
  const [total, setTotal] = useState<number>(initialTotal);
  const [counts, setCounts] = useState<Record<Category, number>>(initialCounts);
  const [featureCounts, setFeatureCounts] = useState<Record<EngineeringFilter, number>>(initialFeatureCounts);
  const [category, setCategory] = useState<Category | undefined>(initialCategory);
  const [feature, setFeature] = useState<EngineeringFilter | undefined>(initialFeature);
  const [query, setQuery] = useState<string>(initialQuery ?? '');
  const [sort, setSort] = useState<SortOption>(initialSort);
  const [offset, setOffset] = useState<number>(initialOffset);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stateRef = useRef({ category, feature, query, sort, offset });
  stateRef.current = { category, feature, query, sort, offset };

  const syncUrl = useCallback(
    (
      next: { category?: Category; feature?: EngineeringFilter; query?: string; sort: SortOption; page?: number },
      mode: 'push' | 'replace' = 'push',
    ) => {
      const url = buildPageHref(lang, next);
      if (mode === 'push') {
        window.history.pushState(null, '', url);
      } else {
        window.history.replaceState(null, '', url);
      }
    },
    [lang],
  );

  const fetchProjects = useCallback(
    async (
      next: { category?: Category; feature?: EngineeringFilter; query: string; sort: SortOption; offset: number },
      options: { append?: boolean; updateHistory?: 'push' | 'replace' | false } = {},
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const append = Boolean(options.append);
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      const trimmed = next.query.trim().slice(0, 200);
      stateRef.current = {
        category: next.category,
        feature: next.feature,
        query: trimmed,
        sort: next.sort,
        offset: append ? stateRef.current.offset : next.offset,
      };
      setCategory(next.category);
      setFeature(next.feature);
      setQuery(trimmed);
      setSort(next.sort);
      if (!append) setOffset(next.offset);

      const apiParams = new URLSearchParams();
      if (next.category) apiParams.set('category', next.category);
      if (next.feature) apiParams.set('feature', next.feature);
      if (trimmed) apiParams.set('q', trimmed);
      apiParams.set('sort', next.sort);
      apiParams.set('limit', String(pageSize));
      apiParams.set('offset', String(next.offset));

      if (options.updateHistory) {
        const page = next.offset > 0 && !append ? Math.floor(next.offset / pageSize) + 1 : undefined;
        syncUrl(
          { category: next.category, feature: next.feature, query: trimmed || undefined, sort: next.sort, page },
          options.updateHistory,
        );
      }

      try {
        const res = await fetch(`/api/projects?${apiParams.toString()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as ApiResponse;
        setCounts(data.counts);
        if (data.featureCounts) setFeatureCounts(data.featureCounts);
        setTotal(data.total);
        if (!append) setOffset(data.offset);
        setProjects((prev) => {
          if (!append) return data.projects;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...data.projects.filter((p) => !seen.has(p.id))];
        });
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(t.loadError);
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [pageSize, syncUrl, t.loadError],
  );

  // Sync with header search bar live events.
  useEffect(() => {
    const onSearch = (event: Event) => {
      const q = (event as CustomEvent<{ q: string }>).detail?.q ?? '';
      const cur = stateRef.current;
      void fetchProjects(
        { category: cur.category, feature: cur.feature, query: q, sort: cur.sort, offset: 0 },
        { updateHistory: 'replace' },
      );
    };
    window.addEventListener(GUILD_SEARCH_EVENT, onSearch);
    return () => window.removeEventListener(GUILD_SEARCH_EVENT, onSearch);
  }, [fetchProjects]);

  // Support browser back/forward navigation.
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q')?.trim().slice(0, 200) ?? '';
      const cat = CATEGORIES.find((c) => c === params.get('category'));
      const feat = ENGINEERING_FILTERS.find((f) => f === params.get('feature'));
      const srt = SORT_OPTIONS.find((s) => s === params.get('sort')) ?? 'newest';
      const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
      window.dispatchEvent(new CustomEvent(GUILD_SYNC_SEARCH_EVENT, { detail: { q } }));
      void fetchProjects(
        { category: cat, feature: feat, query: q, sort: srt, offset: (page - 1) * pageSize },
        { updateHistory: false },
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [fetchProjects, pageSize]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);
  const shownEnd = offset + projects.length;
  const hasMore = shownEnd < total;
  const anyFeatureCount = Object.values(featureCounts).some((n) => n > 0) || Boolean(feature);

  const selectCategory = (target?: Category) => {
    const cur = stateRef.current;
    void fetchProjects(
      { category: target, feature: cur.feature, query: cur.query, sort: cur.sort, offset: 0 },
      { updateHistory: 'push' },
    );
  };

  const selectFeature = (target?: EngineeringFilter) => {
    const cur = stateRef.current;
    const nextFeature = cur.feature === target ? undefined : target;
    void fetchProjects(
      { category: cur.category, feature: nextFeature, query: cur.query, sort: cur.sort, offset: 0 },
      { updateHistory: 'push' },
    );
  };

  const selectSort = (nextSort: SortOption) => {
    const cur = stateRef.current;
    void fetchProjects(
      { category: cur.category, feature: cur.feature, query: cur.query, sort: nextSort, offset: 0 },
      { updateHistory: 'replace' },
    );
  };

  const clearAll = () => {
    window.dispatchEvent(new CustomEvent(GUILD_SYNC_SEARCH_EVENT, { detail: { q: '' } }));
    void fetchProjects(
      { category: undefined, feature: undefined, query: '', sort: 'newest', offset: 0 },
      { updateHistory: 'push' },
    );
  };

  const refresh = () => {
    const cur = stateRef.current;
    void fetchProjects(
      { category: cur.category, feature: cur.feature, query: cur.query, sort: cur.sort, offset: 0 },
      { updateHistory: false },
    );
  };

  const loadMore = () => {
    if (loadingMore || !hasMore) return;
    const cur = stateRef.current;
    void fetchProjects(
      { category: cur.category, feature: cur.feature, query: cur.query, sort: cur.sort, offset: shownEnd },
      { append: true, updateHistory: false },
    );
  };

  const chip = (label: string, count: number, target?: Category) => (
    <li key={target ?? 'all'} className="shrink-0">
      <a
        href={buildPageHref(lang, { category: target, feature, query: query || undefined, sort })}
        aria-current={category === target ? 'true' : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          selectCategory(target);
        }}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-sheet px-4 font-medium whitespace-nowrap hover:border-mat aria-current:border-mat aria-current:bg-mat aria-current:text-on-mat"
      >
        {target && <CategoryDot category={target} />}
        {label}
        <span className="text-sm tabular-nums opacity-75">{count}</span>
      </a>
    </li>
  );

  return (
    <>
      <h1 className="text-3xl sm:text-4xl">{query ? t.results(total, query) : t.tagline}</h1>

      <nav aria-label={t.categoryNav} className="-mx-4 mt-6 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        <ul className="flex gap-2 sm:flex-wrap">
          {chip(t.all, allCount)}
          {CATEGORIES.map((c) => chip(t.category[c], counts[c] ?? 0, c))}
        </ul>
      </nav>

      {anyFeatureCount && (
        <nav aria-label={t.featureFilterNav} className="-mx-4 mt-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <ul className="flex gap-2 sm:flex-wrap">
            {ENGINEERING_FILTERS.map((f) => {
              const active = feature === f;
              return (
                <li key={f} className="shrink-0">
                  <a
                    href={buildPageHref(lang, { category, feature: active ? undefined : f, query: query || undefined, sort })}
                    aria-current={active ? 'true' : undefined}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      selectFeature(f);
                    }}
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'border-mat bg-mat text-on-mat'
                        : 'border-line bg-sheet text-ink hover:border-mat hover:text-link'
                    }`}
                  >
                    {t.feature[f]}
                    <span className="text-xs tabular-nums opacity-75">{featureCounts[f] ?? 0}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-soft tabular-nums" role="status" aria-live="polite">
          {loading ? t.loadingProjects : t.showingOf(projects.length, total)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-sm text-soft">
            <span>{t.sortLabel}</span>
            <select
              aria-label={t.sortLabel}
              value={sort}
              onChange={(e) => selectSort(e.target.value as SortOption)}
              className="min-h-10 rounded-md border border-line bg-sheet px-3 text-ink"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t.sort[option]}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={refresh} disabled={loading} className="btn-line min-h-10 px-3 text-sm">
            {loading ? t.refreshing : t.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-signal/50 bg-sheet p-4">
          <p>{error}</p>
          <button type="button" onClick={refresh} className="btn-line min-h-10 px-3 text-sm">
            {t.retry}
          </button>
        </div>
      )}

      {loading && projects.length === 0 ? (
        <SkeletonGrid />
      ) : projects.length > 0 ? (
        <ul
          className={`mt-6 grid gap-5 transition-opacity sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${loading ? 'opacity-60' : 'opacity-100'}`}
        >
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
          <button type="button" onClick={clearAll} className="btn-line mt-5">
            {t.clear}
          </button>
        </div>
      )}

      {hasMore && (
        <div className="mt-8 flex justify-center">
          <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-line">
            {loadingMore ? t.loadingProjects : t.loadMore}
          </button>
        </div>
      )}
    </>
  );
}
