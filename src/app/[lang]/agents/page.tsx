import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { WhoamiTester } from '@/components/whoami-tester.tsx';
import { getDict, isLang } from '@/lib/i18n.ts';
import { METHODS, type AccessLevel } from '@/lib/mcp.ts';
import { siteUrl } from '@/lib/site.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDict(isLang(lang) ? lang : 'en').agents };
}

export default async function AgentsPage({ params }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = getDict(lang);
  const base = siteUrl();
  const endpoint = `${base}/mcp`;
  const assetsEndpoint = `${base}/api/assets`;

  const claudeCodeCmd = `claude mcp add --transport http creative-guild ${endpoint} \\
  --header "Authorization: Bearer $GUILD_TOKEN"`;

  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        'creative-guild': {
          url: endpoint,
          headers: { Authorization: 'Bearer cg_live_YOUR_TOKEN' },
        },
      },
    },
    null,
    2,
  );

  const curlWorkflow = `# 1. Verify your credential
curl -s ${endpoint} \\
  -H 'Content-Type: application/json' \\
  -H "Authorization: Bearer $GUILD_TOKEN" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"whoami","params":{}}'

# 2. Upload a thumbnail or 3D model (multipart up to 50 MB; or use MCP upload_asset <= 6 MB)
curl -s ${assetsEndpoint} \\
  -H "Authorization: Bearer $GUILD_TOKEN" \\
  -F kind=thumb -F file=@cover.jpg

# 3. Publish or idempotently sync a project (immediately live, no rebuild)
curl -s ${endpoint} \\
  -H 'Content-Type: application/json' \\
  -H "Authorization: Bearer $GUILD_TOKEN" \\
  -d '{"jsonrpc":"2.0","id":2,"method":"upsert_project","params":{"slug":"my-maker-project","title_zh":"我的创客作品","title_en":"My Maker Project","category":"3d-print","license":"MIT","thumbnail":"/assets/thumbs/<hash>-cover.jpg"}}'`;

  const roleBadge = (access: AccessLevel) => {
    if (access === 'admin') {
      return <span className="rounded-full bg-signal/15 px-2.5 py-0.5 text-xs font-medium text-signal">{t.agentsRoleAdmin}</span>;
    }
    if (access === 'publisher') {
      return <span className="rounded-full bg-mat/15 px-2.5 py-0.5 text-xs font-medium text-link">{t.agentsRolePublisher}</span>;
    }
    return <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-soft">{t.agentsRolePublic}</span>;
  };

  const code = 'mt-2 overflow-x-auto rounded-lg border border-line bg-sheet p-4 text-sm leading-relaxed';

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-3xl">{t.agents}</h1>
      <p className="mt-2 text-lg">{t.agentsIntro}</p>

      <h2 className="mt-8 text-2xl">{t.agentsEndpoint}</h2>
      <pre className={code}>{`POST ${endpoint}\nPOST ${assetsEndpoint}  (multipart/form-data, <= 50 MB)\nGET  ${base}/api/projects\nGET  ${base}/api/projects/<slug>`}</pre>
      <p className="mt-3">{t.agentsAuth}</p>
      <p className="mt-2 text-sm text-soft">{t.agentsWorkflow}</p>

      <WhoamiTester
        labels={{
          title: t.agentsTesterTitle,
          hint: t.agentsTesterHint,
          placeholder: t.agentsTesterPlaceholder,
          button: t.agentsTesterButton,
          testing: t.agentsTesterTesting,
          valid: t.agentsTesterValid,
          anon: t.agentsTesterAnon,
          error: t.agentsTesterError,
        }}
      />

      <h2 className="mt-8 text-2xl">{t.agentsExample}</h2>
      <h3 className="mt-4 text-lg font-semibold">Claude Code</h3>
      <pre className={code}>{claudeCodeCmd}</pre>

      <h3 className="mt-4 text-lg font-semibold">Cursor / MCP JSON Config</h3>
      <pre className={code}>{cursorConfig}</pre>

      <h3 className="mt-4 text-lg font-semibold">curl (whoami → upload → upsert_project)</h3>
      <pre className={code}>{curlWorkflow}</pre>

      <h2 className="mt-8 text-2xl">{t.agentsMethods}</h2>
      <ul className="mt-3 grid gap-4">
        {Object.entries(METHODS).map(([name, method]) => (
          <li key={name} className="rounded-lg border border-line bg-sheet p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3>
                <code className="text-base font-semibold">{name}</code>
              </h3>
              {roleBadge(method.access)}
            </div>
            <p className="mt-1">{t.methodDescriptions[name] ?? method.description}</p>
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
