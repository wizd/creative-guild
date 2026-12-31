'use client';

import { useSearchParams } from 'next/navigation';

/** Keeps the current query and category when the visitor searches again. */
export function SearchInput({ label }: { label: string }) {
  const params = useSearchParams();
  const query = params.get('q') ?? '';
  const category = params.get('category');
  return (
    <>
      {category && <input type="hidden" name="category" value={category} />}
      <input key={query} type="search" name="q" defaultValue={query} maxLength={200} aria-label={label} placeholder={label} className="field min-w-0 rounded-r-none" />
    </>
  );
}
