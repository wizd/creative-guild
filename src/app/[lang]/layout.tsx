import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/600.css';
import '../globals.css';
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { OrderGuideBar } from '@/components/order-guide-bar.tsx';
import { SiteHeader } from '@/components/site-header.tsx';
import { getDict, isLang } from '@/lib/i18n.ts';
import { siteUrl } from '@/lib/site.ts';

type Props = { children: ReactNode; params: Promise<{ lang: string }> };

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#112a23' },
  ],
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  const t = getDict(isLang(lang) ? lang : 'en');
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: t.brand, template: `%s · ${t.brand}` },
    description: t.metaDescription,
  };
}

// Runs before first paint, so a stored or system dark theme never flashes light.
const themeScript = `try{var t=localStorage.getItem('theme')}catch(e){}document.documentElement.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')`;

export default async function RootLayout({ children, params }: Props) {
  const { lang: segment } = await params;
  // Pages answer 404 for an unknown language; the shell still needs one to render in.
  const lang = isLang(segment) ? segment : 'en';
  const t = getDict(lang);
  return (
    <html lang={lang === 'zh' ? 'zh-CN' : 'en'} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="btn-solid absolute top-2 left-2 z-10 not-focus:sr-only">
          {t.skip}
        </a>
        <SiteHeader lang={lang} />
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
          {children}
        </main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4 py-4 text-soft sm:px-6">
            <span>{t.brand}</span>
            <div className="flex flex-wrap items-center gap-x-5">
              <Link href={`/${lang}/manufacture`} className="inline-flex min-h-11 items-center text-link hover:underline">
                {t.manufacture}
              </Link>
              <Link href={`/${lang}/agents`} className="inline-flex min-h-11 items-center text-link hover:underline">
                {t.agents}
              </Link>
            </div>
          </div>
        </footer>
        <OrderGuideBar lang={lang} />
      </body>
    </html>
  );
}
