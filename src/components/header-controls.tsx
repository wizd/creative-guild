'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { Lang } from '@/lib/i18n.ts';

const control = 'inline-flex min-h-11 items-center justify-center rounded-md px-3 text-ink hover:bg-line/50';

export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const other: Lang = lang === 'zh' ? 'en' : 'zh';
  const query = useSearchParams().toString();
  const path = usePathname().replace(/^\/[^/]+/, `/${other}`);
  return (
    <Link
      href={query ? `${path}?${query}` : path}
      hrefLang={other}
      lang={other}
      onClick={() => {
        document.cookie = `lang=${other}; path=/; max-age=31536000; samesite=lax`;
      }}
      className={control}
    >
      {label}
    </Link>
  );
}

export function ThemeToggle({ label }: { label: string }) {
  function toggle() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch {
      // Private mode: the choice lasts for this page only.
    }
  }
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label} className={control}>
      <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M10 3a7 7 0 010 14z" fill="currentColor" />
      </svg>
    </button>
  );
}
