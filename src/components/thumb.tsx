import type { Category } from '@/lib/schema.ts';
import { CATEGORY_COLOR } from './category-tag.tsx';

type Props = { src: string | null; category: Category; className?: string; eager?: boolean };

/** The project title always sits next to the thumbnail, so the image itself is decorative. */
export function Thumb({ src, category, className = '', eager }: Props) {
  const box = `aspect-4/3 w-full object-cover ${className}`;
  if (src) {
    // Thumbnails may come from any https host, which next/image cannot allow safely.
    return <img src={src} alt="" width={960} height={720} loading={eager ? 'eager' : 'lazy'} className={box} />;
  }
  return (
    <div className={`${box} grid place-items-center bg-[#0f5b4a]`} aria-hidden="true">
      <svg viewBox="0 0 32 32" className="size-20" fill={CATEGORY_COLOR[category]}>
        <path fillRule="evenodd" d="M9 3h14l7 13-7 13H9L2 16zm7 6.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13z" />
      </svg>
    </div>
  );
}
