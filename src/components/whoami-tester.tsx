'use client';

import { useState } from 'react';

type Labels = {
  title: string;
  hint: string;
  placeholder: string;
  button: string;
  testing: string;
  valid: string;
  anon: string;
  error: string;
};

type WhoamiResult = {
  authenticated: boolean;
  role: string;
  author_name: string | null;
  author_url: string | null;
  credential_id: string | null;
  label: string | null;
  permissions: string[];
};

export function WhoamiTester({ labels }: { labels: Labels }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WhoamiResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const trimmed = token.trim();
      if (trimmed) headers.Authorization = `Bearer ${trimmed}`;
      const res = await fetch('/mcp', {
        method: 'POST',
        headers,
        cache: 'no-store',
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'whoami', params: {} }),
      });
      const json = (await res.json()) as { result?: WhoamiResult; error?: { message: string } };
      if (!res.ok || json.error || !json.result) {
        setError(json.error?.message || labels.error);
      } else {
        setResult(json.result);
      }
    } catch {
      setError(labels.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 rounded-lg border border-line bg-sheet p-5">
      <h2 className="text-2xl">{labels.title}</h2>
      <p className="mt-2 text-sm text-soft">{labels.hint}</p>
      <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={labels.placeholder}
          aria-label={labels.title}
          className="field flex-1"
        />
        <button type="submit" disabled={busy} className="btn-solid shrink-0">
          {busy ? labels.testing : labels.button}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-signal">
          {error}
        </p>
      )}
      {result && (
        <div role="status" className="mt-4 space-y-2 rounded-md border border-line bg-page p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 font-medium ${
                result.authenticated ? 'bg-mat text-on-mat' : 'border border-line text-soft'
              }`}
            >
              {result.authenticated ? `${labels.valid} · ${result.role}` : labels.anon}
            </span>
            {result.author_name && <span className="font-medium">{result.author_name}</span>}
            {result.label && <span className="text-soft">({result.label})</span>}
          </div>
          {result.credential_id && (
            <p className="text-soft">
              ID: <code>{result.credential_id}</code>
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {result.permissions.map((perm) => (
              <code key={perm} className="rounded border border-line bg-sheet px-2 py-0.5 text-xs">
                {perm}
              </code>
            ))}
          </div>
          <pre className="mt-2 overflow-x-auto rounded border border-line bg-sheet p-3 text-xs leading-relaxed">
            {JSON.stringify(result, null, 2)}
          </pre>
        </div>
      )}
    </section>
  );
}
