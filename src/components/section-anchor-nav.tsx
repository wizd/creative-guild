import { getDict, type Lang } from '@/lib/i18n.ts';

export type AnchorItem = {
  id: string;
  label: string;
};

export function SectionAnchorNav({ items, lang }: { items: AnchorItem[]; lang: Lang }) {
  const t = getDict(lang);
  if (items.length <= 1) return null;
  return (
    <nav
      aria-label={t.anchorNav}
      data-testid="engineering-anchor-nav"
      className="sticky top-0 z-20 -mx-4 mb-6 border-y border-line bg-page/95 px-4 py-2 backdrop-blur-xs sm:mx-0 sm:rounded-lg sm:border"
    >
      <ul className="flex items-center gap-2 overflow-x-auto pb-0.5">
        {items.map((item) => (
          <li key={item.id} className="shrink-0">
            <a
              href={`#${item.id}`}
              className="inline-flex min-h-9 items-center rounded-md border border-line bg-sheet px-3 text-sm font-medium text-ink whitespace-nowrap transition-colors hover:border-mat hover:text-link"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
