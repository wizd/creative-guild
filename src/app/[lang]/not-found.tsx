'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getDict } from '@/lib/i18n.ts';

export default function NotFound() {
  const lang = usePathname().startsWith('/zh') ? 'zh' : 'en';
  const t = getDict(lang);
  return (
    <div className="py-16 text-center">
      <h1 className="text-3xl">{t.notFoundTitle}</h1>
      <p className="mt-2 text-soft">{t.notFoundBody}</p>
      <Link href={`/${lang}`} className="btn-solid mt-6">
        {t.home}
      </Link>
    </div>
  );
}
