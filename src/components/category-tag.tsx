import type { Category } from '@/lib/schema.ts';

/** One spool colour per category, matching the parts in the sample thumbnails. */
export const CATEGORY_COLOR: Record<Category, string> = {
  '3d-print': '#f26b3a',
  plush: '#e58fa8',
  papercraft: '#d9bd7c',
  electronics: '#3e8ede',
  mechanical: '#8fa3ad',
  hybrid: '#4fa36b',
  'online-service': '#8c7be0',
};

export function CategoryDot({ category }: { category: Category }) {
  return (
    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLOR[category] }} />
  );
}

export function CategoryTag({ category, label }: { category: Category; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-sheet px-2.5 py-0.5 text-sm font-medium text-ink">
      <CategoryDot category={category} />
      {label}
    </span>
  );
}
