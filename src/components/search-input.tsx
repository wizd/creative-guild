'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CATEGORIES } from '@/lib/taxonomy.ts';
import { SearchIcon } from './icons.tsx';

export const GUILD_SEARCH_EVENT = 'guild:search';
export const GUILD_SYNC_SEARCH_EVENT = 'guild:sync-search';

/** Header search form: live debounced filtering on home pages, regular navigation on detail pages. */
export function SearchInput({ lang, placeholder, submitLabel }: { lang: string; placeholder: string; submitLabel: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const isHome = pathname === `/${lang}`;
  const [value, setValue] = useState(params.get('q') ?? '');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const category = CATEGORIES.find((c) => c === params.get('category'));

  useEffect(() => {
    setValue(params.get('q') ?? '');
  }, [params]);

  useEffect(() => {
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{ q: string }>).detail;
      if (typeof detail?.q === 'string') setValue(detail.q);
    };
    window.addEventListener(GUILD_SYNC_SEARCH_EVENT, onSync);
    return () => window.removeEventListener(GUILD_SYNC_SEARCH_EVENT, onSync);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const emit = (q: string) => {
    window.dispatchEvent(new CustomEvent(GUILD_SEARCH_EVENT, { detail: { q } }));
  };

  const handleChange = (next: string) => {
    setValue(next);
    if (!isHome) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => emit(next), 280);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    if (!isHome) return;
    event.preventDefault();
    if (timerRef.current) clearTimeout(timerRef.current);
    emit(value);
  };

  return (
    <form
      action={`/${lang}`}
      role="search"
      onSubmit={handleSubmit}
      className="order-last flex w-full sm:order-none sm:mx-auto sm:w-auto sm:max-w-md sm:flex-1"
    >
      {!isHome && category && <input type="hidden" name="category" value={category} />}
      <input
        type="search"
        name="q"
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        maxLength={200}
        aria-label={placeholder}
        placeholder={placeholder}
        className="field min-w-0 rounded-r-none"
      />
      <button
        type="submit"
        aria-label={submitLabel}
        className="grid w-12 place-items-center rounded-r-md border border-l-0 border-line text-ink hover:bg-line/50"
      >
        <SearchIcon />
      </button>
    </form>
  );
}
