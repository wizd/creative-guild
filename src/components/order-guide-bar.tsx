'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Lang } from '@/lib/i18n.ts';
import {
  PLATFORMS,
  STORAGE_KEYS,
  STORE_EVENT,
  countCompletedSteps,
  getActiveOrderId,
  loadTrackedOrders,
  updateTrackedOrder,
  type TrackedOrder,
} from '@/lib/manufacture.ts';

const STEP_LABELS: Record<Lang, readonly string[]> = {
  zh: [
    '1. 确认平台买家账号已登录',
    '2. 解压发单包并上传单件 CAD',
    '3. 填入工艺参数与纯英文 RFQ',
    '4. 核对 DFM 反馈与阶梯报价',
    '5. 人工确认下单并回填报价单',
  ],
  en: [
    '1. Confirm buyer account is signed in',
    '2. Extract pack & upload single CAD',
    '3. Fill process & pure English RFQ',
    '4. Review DFM & tiered quotes',
    '5. Confirm checkout & log quote URL',
  ],
};

export function ManufactureNavLink({ lang, label }: { lang: Lang; label: string }) {
  const [activeCount, setActiveCount] = useState(0);

  useEffect(() => {
    const sync = () => {
      const unfinished = loadTrackedOrders().filter((o) => o.status !== 'delivered').length;
      setActiveCount(unfinished);
    };
    sync();
    window.addEventListener(STORE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(STORE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return (
    <Link
      href={`/${lang}/manufacture`}
      data-testid="nav-manufacture-link"
      className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-ink whitespace-nowrap hover:bg-line/50"
    >
      <span>{label}</span>
      {activeCount > 0 && (
        <span
          data-testid="nav-manufacture-badge"
          className="inline-flex min-w-5 items-center justify-center rounded-full bg-mat px-1.5 py-0.5 text-[11px] font-semibold leading-none text-on-mat tabular-nums"
        >
          {activeCount}
        </span>
      )}
    </Link>
  );
}

export function OrderGuideBar({ lang }: { lang: Lang }) {
  const [activeOrder, setActiveOrder] = useState<TrackedOrder | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const sync = () => {
      try {
        if (window.localStorage.getItem(STORAGE_KEYS.guideDismissed) === '1') {
          setDismissed(true);
        } else {
          setDismissed(false);
        }
      } catch {
        setDismissed(false);
      }
      const orders = loadTrackedOrders().filter((o) => o.status !== 'delivered');
      if (orders.length === 0) {
        setActiveOrder(null);
        return;
      }
      const activeId = getActiveOrderId();
      const chosen = orders.find((o) => o.id === activeId) ?? orders[0];
      setActiveOrder(chosen);
    };
    sync();
    window.addEventListener(STORE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(STORE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (!activeOrder || dismissed) return null;

  const done = countCompletedSteps(activeOrder.stepsDone);
  const currentStep = Math.min(5, done + 1);
  const platformName = PLATFORMS[activeOrder.platform]?.displayName ?? activeOrder.platform;
  const projectTitle = lang === 'zh' ? activeOrder.projectTitleZh || activeOrder.projectTitleEn : activeOrder.projectTitleEn || activeOrder.projectTitleZh;

  function toggleStep(idx: number) {
    if (!activeOrder) return;
    const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...activeOrder.stepsDone] as [
      boolean,
      boolean,
      boolean,
      boolean,
      boolean,
    ];
    nextSteps[idx] = !nextSteps[idx];
    const completed = countCompletedSteps(nextSteps);
    const nextStatus =
      completed >= 5
        ? 'ordered'
        : completed >= 3
          ? 'rfq_sent'
          : completed >= 2
            ? 'uploaded'
            : 'preparing';
    updateTrackedOrder(activeOrder.id, { stepsDone: nextSteps, status: nextStatus });
  }

  function hideBar() {
    setDismissed(true);
    try {
      window.localStorage.setItem(STORAGE_KEYS.guideDismissed, '1');
    } catch {
      // ignore
    }
  }

  return (
    <aside
      data-testid="order-guide-bar"
      aria-label={lang === 'zh' ? '持续制造下单指引' : 'Continuous manufacturing order guide'}
      className="fixed right-3 bottom-3 left-3 z-40 mx-auto max-w-4xl rounded-xl border border-mat/50 bg-sheet/95 shadow-lg backdrop-blur-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex shrink-0 items-center rounded-full bg-mat px-2.5 py-0.5 text-xs font-semibold text-on-mat tabular-nums">
            Step {currentStep}/5
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">
              {lang === 'zh'
                ? `继续您的制造下单指引 · ${platformName}`
                : `Continue Manufacturing Guide · ${platformName}`}
            </p>
            <p className="truncate text-xs text-soft">
              {projectTitle} · {done}/5 {lang === 'zh' ? '已完成' : 'done'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="btn-line min-h-9 px-3 text-xs"
          >
            {expanded ? (lang === 'zh' ? '收起步骤' : 'Collapse') : lang === 'zh' ? '展开步骤' : 'Steps'}
          </button>
          <a
            href={activeOrder.targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-line min-h-9 px-3 text-xs"
          >
            {lang === 'zh' ? '打开平台 ↗' : 'Open Vendor ↗'}
          </a>
          <Link href={`/${lang}/manufacture`} className="btn-solid min-h-9 px-3 text-xs">
            {lang === 'zh' ? '前往制造中心' : 'Manufacture Hub'}
          </Link>
          <button
            type="button"
            onClick={hideBar}
            aria-label={lang === 'zh' ? '暂时隐藏指引条' : 'Hide guide bar'}
            className="inline-flex size-9 items-center justify-center rounded-md text-soft hover:bg-line/50 hover:text-ink"
          >
            ×
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-line px-4 py-3">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {STEP_LABELS[lang].map((label, idx) => (
              <li key={idx}>
                <label className="flex items-start gap-2 rounded-md border border-line bg-page/60 p-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeOrder.stepsDone[idx]}
                    onChange={() => toggleStep(idx)}
                    className="mt-0.5 size-3.5 accent-[var(--c-mat)]"
                  />
                  <span className={activeOrder.stepsDone[idx] ? 'line-through text-soft' : 'text-ink'}>{label}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-soft">
            <span>
              {lang === 'zh'
                ? '零信任提示：所有报价与付款均由您本人在平台官方页面确认。'
                : 'Zero-trust reminder: always review and confirm checkout yourself on the official vendor page.'}
            </span>
            <Link href={`/${lang}/projects/${activeOrder.projectSlug}#order-manufacture`} className="font-medium text-link hover:underline">
              {lang === 'zh' ? '回到该项目工作台 →' : 'Back to project workbench →'}
            </Link>
          </div>
        </div>
      )}
    </aside>
  );
}
