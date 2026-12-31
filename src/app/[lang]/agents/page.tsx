import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { getDict, isLang } from '@/lib/i18n.ts';
import { METHODS } from '@/lib/mcp.ts';
import { siteUrl } from '@/lib/site.ts';

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDict(isLang(lang) ? lang : 'en').agents };
}

export default async function AgentsPage({ params }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = getDict(lang);
  const endpoint = `${siteUrl()}/mcp`;
  const example = `curl -s ${endpoint} \\
  -H 'Content-Type: application/json' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"list_projects","params":{"category":"electronics","limit":5}}'`;
  const code = 'mt-2 overflow-x-auto rounded-lg border border-line bg-sheet p-4 text-sm leading-relaxed';
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl">{t.agents}</h1>
      <p className="mt-2 text-lg">{t.agentsIntro}</p>
      <h2 className="mt-8 text-2xl">{t.agentsEndpoint}</h2>
      <pre className={code}>POST {endpoint}</pre>
      <p className="mt-3">{t.agentsAuth}</p>
      <h2 className="mt-8 text-2xl">{t.agentsExample}</h2>
      <pre className={code}>{example}</pre>
      <h2 className="mt-8 text-2xl">{t.agentsMethods}</h2>
      <ul className="mt-3 grid gap-4">
        {Object.entries(METHODS).map(([name, method]) => (
          <li key={name} className="rounded-lg border border-line bg-sheet p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3>
                <code className="text-base">{name}</code>
              </h3>
              {method.writes && <span className="text-sm font-medium text-signal">{t.agentsNeedsToken}</span>}
            </div>
            <p className="mt-1">{t.methodDescriptions[name]}</p>
            <details className="mt-2">
              <summary className="min-h-9 content-center text-link">{t.agentsSchema}</summary>
              <pre className="mt-1 max-h-96 overflow-auto text-sm leading-relaxed">
                {JSON.stringify(z.toJSONSchema(method.input, { io: 'input' }), null, 2)}
              </pre>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
