import Link from 'next/link';
import { Suspense } from 'react';
import { getDict, type Lang } from '@/lib/i18n.ts';
import { LangSwitch, ThemeToggle } from './header-controls.tsx';
import { LogoMark, SearchIcon } from './icons.tsx';
import { ManufactureNavLink } from './order-guide-bar.tsx';
import { SearchInput } from './search-input.tsx';

export function SiteHeader({ lang }: { lang: Lang }) {
  const t = getDict(lang);
  return (
    <header className="border-b border-line bg-sheet">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:gap-x-4 sm:px-6">
        <Link href={`/${lang}`} className="flex min-h-11 items-center gap-2.5 font-display text-2xl font-semibold">
          <LogoMark />
          {t.brand}
        </Link>
        <Suspense
          fallback={
            <form action={`/${lang}`} role="search" className="order-last flex w-full sm:order-none sm:mx-auto sm:w-auto sm:max-w-md sm:flex-1">
              <span className="field rounded-r-none">&nbsp;</span>
              <span className="grid w-12 place-items-center rounded-r-md border border-l-0 border-line text-ink">
                <SearchIcon />
              </span>
            </form>
          }
        >
          <SearchInput lang={lang} placeholder={t.searchPlaceholder} submitLabel={t.search} />
        </Suspense>
        <div className="ml-auto flex items-center gap-0.5 sm:ml-0">
          <ManufactureNavLink lang={lang} label={t.manufacture} />
          <Suspense>
            <LangSwitch lang={lang} label={t.otherLang} />
          </Suspense>
          <ThemeToggle label={t.theme} />
        </div>
      </div>
    </header>
  );
}
