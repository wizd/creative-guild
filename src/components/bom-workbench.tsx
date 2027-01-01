'use client';

import { useMemo, useState } from 'react';
import { formatCost, getDict, pick, type Lang } from '@/lib/i18n.ts';
import type { BomItem } from '@/lib/schema.ts';

type Props = {
  bom: BomItem[];
  costEstimate: number;
  lang: Lang;
};

function lineTotal(item: BomItem) {
  return Math.round(item.qty * item.unit_price * 100) / 100;
}

function sumBom(items: BomItem[]) {
  return Math.round(items.reduce((acc, item) => acc + item.qty * item.unit_price, 0) * 100) / 100;
}

export function BomWorkbench({ bom, costEstimate, lang }: Props) {
  const t = getDict(lang);
  const [search, setSearch] = useState('');
  const [sideFilter, setSideFilter] = useState('');
  const [smtFilter, setSmtFilter] = useState('');
  const [copyState, setCopyState] = useState<{ key: string; status: 'ok' | 'fail' } | null>(null);

  const isEngineeringBom = useMemo(
    () => bom.some((item) => Boolean(item.designator || item.footprint || item.smt_lib || item.side || item.lcsc || item.lcsc_url)),
    [bom],
  );

  const sides = useMemo(
    () => [...new Set(bom.map((i) => i.side?.trim()).filter((v): v is string => Boolean(v)))],
    [bom],
  );

  const smtLibs = useMemo(
    () => [...new Set(bom.map((i) => i.smt_lib?.trim()).filter((v): v is string => Boolean(v)))],
    [bom],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bom.filter((item) => {
      if (sideFilter && (item.side?.trim() || '') !== sideFilter) return false;
      if (smtFilter && (item.smt_lib?.trim() || '') !== smtFilter) return false;
      if (!q) return true;
      const haystack = [
        item.name_zh,
        item.name_en,
        item.designator,
        item.footprint,
        item.smt_lib,
        item.side,
        item.lcsc,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [bom, search, sideFilter, smtFilter]);

  if (!bom.length) {
    return <p className="mt-2 text-soft">{t.bomEmpty}</p>;
  }

  const total = sumBom(bom);
  const other = Math.round((costEstimate - total) * 100) / 100;
  const totalPieces = Math.round(filtered.reduce((acc, item) => acc + item.qty, 0) * 100) / 100;

  async function handleCopy(partCode: string, key: string) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(partCode);
      } else {
        const ta = document.createElement('textarea');
        ta.value = partCode;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('execCommand copy failed');
      }
      setCopyState({ key, status: 'ok' });
    } catch {
      setCopyState({ key, status: 'fail' });
    }
    window.setTimeout(() => {
      setCopyState((prev) => (prev?.key === key ? null : prev));
    }, 2200);
  }

  // Legacy compact BOM table for projects without board-level engineering fields
  if (!isEngineeringBom) {
    const cell = 'px-3 py-2.5 text-right tabular-nums whitespace-nowrap';
    const sum = (label: string, value: number, strong = false) => (
      <tr className={strong ? 'text-lg font-semibold' : ''}>
        <th scope="row" className="px-3 py-1.5 text-left font-[inherit]">
          {label}
        </th>
        <td className={`${cell} hidden sm:table-cell`} />
        <td className={`${cell} hidden sm:table-cell`} />
        <td className={cell}>{formatCost(value, lang)}</td>
      </tr>
    );
    return (
      <div className="mt-4 rounded-lg border border-line bg-sheet p-1">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-line text-sm text-soft">
              <th scope="col" className="px-3 py-2 text-left font-medium">{t.bomItem}</th>
              <th scope="col" className={`${cell} hidden font-medium sm:table-cell`}>{t.bomQty}</th>
              <th scope="col" className={`${cell} hidden font-medium sm:table-cell`}>{t.bomUnitPrice}</th>
              <th scope="col" className={`${cell} font-medium`}>{t.bomSubtotal}</th>
            </tr>
          </thead>
          <tbody>
            {bom.map((item, i) => (
              <tr key={i} className="border-b border-line align-top">
                <td className="px-3 py-2.5 wrap-anywhere">
                  {pick(item, 'name', lang)}
                  {item.url && (
                    <a href={item.url} target="_blank" rel="nofollow ugc noopener noreferrer" className="ml-2 whitespace-nowrap text-link hover:underline">
                      {t.buy}
                    </a>
                  )}
                  <span className="block text-sm text-soft tabular-nums sm:hidden">
                    {item.qty} {item.unit} × {formatCost(item.unit_price, lang)}
                  </span>
                </td>
                <td className={`${cell} hidden sm:table-cell`}>
                  {item.qty} {item.unit}
                </td>
                <td className={`${cell} hidden sm:table-cell`}>{formatCost(item.unit_price, lang)}</td>
                <td className={cell}>{formatCost(lineTotal(item), lang)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {other > 0 && sum(t.bomTotal, total)}
            {other > 0 && sum(t.bomOther, other)}
            {sum(t.cost, costEstimate, true)}
          </tfoot>
        </table>
      </div>
    );
  }

  // Board-level engineering BOM workbench with filters, non-wrapping LCSC copy, and direct purchase links
  const hasFilters = Boolean(search || sideFilter || smtFilter);
  const showDesignator = bom.some((i) => i.designator);
  const showFootprint = bom.some((i) => i.footprint);
  const showSmt = smtLibs.length > 0;
  const showSide = sides.length > 0;
  const showLcsc = bom.some((i) => i.lcsc || i.lcsc_url);

  return (
    <div className="mt-4 space-y-3" data-testid="bom-workbench">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-sheet p-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.bomSearchPlaceholder}
          aria-label={t.bomSearchPlaceholder}
          className="field min-h-10 min-w-0 flex-1 basis-52 text-sm"
        />
        {showSide && (
          <select
            value={sideFilter}
            onChange={(e) => setSideFilter(e.target.value)}
            aria-label={t.bomSide}
            className="min-h-10 min-w-0 max-w-full rounded-md border border-line bg-page px-3 text-sm text-ink"
          >
            <option value="">{t.bomAllSides}</option>
            {sides.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        )}
        {showSmt && (
          <select
            value={smtFilter}
            onChange={(e) => setSmtFilter(e.target.value)}
            aria-label={t.bomSmtLib}
            className="min-h-10 min-w-0 max-w-full rounded-md border border-line bg-page px-3 text-sm text-ink"
          >
            <option value="">{t.bomAllSmt}</option>
            {smtLibs.map((lib) => (
              <option key={lib} value={lib}>
                {lib}
              </option>
            ))}
          </select>
        )}
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSideFilter('');
              setSmtFilter('');
            }}
            className="btn-line min-h-10 px-3 text-sm whitespace-nowrap"
          >
            {t.clearFilters}
          </button>
        )}
        <p className="ml-auto text-xs text-soft tabular-nums" role="status" aria-live="polite">
          {t.bomSummary(filtered.length, bom.length, totalPieces)}
        </p>
      </div>

      <div className="max-w-full overflow-x-auto rounded-lg border border-line bg-sheet">
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-page/60 text-left text-xs font-semibold text-soft uppercase">
              {showDesignator && <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.bomDesignator}</th>}
              <th scope="col" className="px-3 py-2.5">{t.bomItem}</th>
              {showFootprint && <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.bomFootprint}</th>}
              {showSmt && <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.bomSmtLib}</th>}
              {showSide && <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.bomSide}</th>}
              <th scope="col" className="px-3 py-2.5 text-right whitespace-nowrap">{t.bomQty}</th>
              <th scope="col" className="px-3 py-2.5 text-right whitespace-nowrap">{t.bomSubtotal}</th>
              {showLcsc && <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.bomLcsc}</th>}
              <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.bomAction}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-soft">
                  {t.noMatchingRows}
                </td>
              </tr>
            ) : (
              filtered.map((item, idx) => {
                const rowKey = `${item.lcsc || ''}-${idx}`;
                const copied = copyState?.key === rowKey ? copyState.status : null;
                const purchaseUrl =
                  item.lcsc_url ||
                  item.url ||
                  (item.lcsc ? `https://so.szlcsc.com/global.html?k=${encodeURIComponent(item.lcsc)}` : undefined);
                const purchaseLabel = item.lcsc_url || item.lcsc ? t.buyLcsc : t.buy;

                return (
                  <tr key={rowKey} className="border-b border-line align-top last:border-b-0 hover:bg-page/40">
                    {showDesignator && (
                      <td className="max-w-44 px-3 py-2.5 font-mono text-xs text-ink wrap-anywhere">
                        {item.designator || '—'}
                      </td>
                    )}
                    <td className="min-w-40 px-3 py-2.5 font-medium text-ink wrap-anywhere">
                      {pick(item, 'name', lang)}
                    </td>
                    {showFootprint && (
                      <td className="px-3 py-2.5 font-mono text-xs text-soft whitespace-nowrap">
                        {item.footprint || '—'}
                      </td>
                    )}
                    {showSmt && (
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {item.smt_lib ? (
                          <span className="inline-flex rounded border border-line bg-page px-2 py-0.5 text-xs text-ink whitespace-nowrap">
                            {item.smt_lib}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
                    {showSide && (
                      <td className="px-3 py-2.5 text-xs text-soft whitespace-nowrap">{item.side || '—'}</td>
                    )}
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {item.qty} {item.unit}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {formatCost(lineTotal(item), lang)}
                    </td>
                    {showLcsc && (
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {item.lcsc ? (
                          <div className="inline-flex items-center gap-2 whitespace-nowrap">
                            <code className="font-mono text-xs font-semibold text-ink whitespace-nowrap">{item.lcsc}</code>
                            <button
                              type="button"
                              data-testid="copy-lcsc-btn"
                              onClick={() => void handleCopy(item.lcsc!, rowKey)}
                              className="inline-flex min-h-8 shrink-0 items-center rounded border border-line bg-page px-2.5 text-xs font-medium text-ink whitespace-nowrap hover:border-mat"
                            >
                              {copied === 'ok' ? t.copiedPart : copied === 'fail' ? t.copyFailed : t.copyPart}
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {purchaseUrl ? (
                        <a
                          href={purchaseUrl}
                          target="_blank"
                          rel="nofollow ugc noopener noreferrer"
                          className="inline-flex min-h-8 items-center rounded border border-mat/40 bg-mat/10 px-2.5 text-xs font-medium text-link whitespace-nowrap hover:bg-mat/20"
                        >
                          {purchaseLabel} ↗
                        </a>
                      ) : (
                        <span className="text-soft">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Cost summary strip */}
      <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 rounded-lg border border-line bg-sheet px-4 py-3 text-sm tabular-nums">
        {other > 0 && (
          <>
            <span className="text-soft">
              {t.bomTotal}: <strong className="font-medium text-ink">{formatCost(total, lang)}</strong>
            </span>
            <span className="text-soft">
              {t.bomOther}: <strong className="font-medium text-ink">{formatCost(other, lang)}</strong>
            </span>
          </>
        )}
        <span className="text-base font-semibold text-ink">
          {t.cost}: {formatCost(costEstimate, lang)}
        </span>
      </div>
    </div>
  );
}
