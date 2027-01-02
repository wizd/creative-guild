'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lang } from '@/lib/i18n.ts';
import {
  ACCOUNT_READY_STATES,
  DEFAULT_ACCOUNT_PREFS,
  MANUFACTURE_PLATFORMS,
  ORDER_STATUSES,
  PLATFORMS,
  STORE_EVENT,
  buildBookmarkletCode,
  buildRfqPackDownloadUrl,
  countCompletedSteps,
  deleteTrackedOrder,
  getActiveOrderId,
  loadAccountPreferences,
  loadTrackedOrders,
  sanitizeExternalHttpsUrl,
  sanitizeMfgPrivateRfqUrl,
  saveAccountPreferences,
  setActiveOrderId,
  updateTrackedOrder,
  upsertTrackedOrder,
  type AccountPreferences,
  type AccountReadyState,
  type ManufacturePlatformId,
  type OrderStatus,
  type TrackedOrder,
} from '@/lib/manufacture.ts';

export type HubProjectOption = {
  slug: string;
  title_zh: string;
  title_en: string;
  category: string;
};

type Props = {
  lang: Lang;
  projects: HubProjectOption[];
};

const STATUS_LABELS: Record<Lang, Record<OrderStatus, string>> = {
  zh: {
    preparing: '准备发单包',
    uploaded: '已上传 CAD',
    rfq_sent: '已发询价 / RFQ',
    quoted: '已获报价',
    ordered: '已确认下单',
    delivered: '已收货验收',
  },
  en: {
    preparing: 'Preparing Pack',
    uploaded: 'CAD Uploaded',
    rfq_sent: 'RFQ Sent',
    quoted: 'Quoted',
    ordered: 'Ordered',
    delivered: 'Delivered',
  },
};

const ACCOUNT_LABELS: Record<Lang, Record<AccountReadyState, string>> = {
  zh: {
    not_registered: '未注册',
    registered: '已注册买家号',
    logged_in: '当前浏览器已登录',
  },
  en: {
    not_registered: 'Not registered',
    registered: 'Registered buyer account',
    logged_in: 'Signed in on this browser',
  },
};

const STEP_SHORT: Record<Lang, readonly string[]> = {
  zh: ['1. 账号就绪', '2. 上传 CAD', '3. 填工艺/RFQ', '4. DFM 与比价', '5. 确认下单回填'],
  en: ['1. Account Ready', '2. Upload CAD', '3. Process & RFQ', '4. DFM & Compare', '5. Confirm & Log'],
};

function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function ManufactureHub({ lang, projects }: Props) {
  const searchParams = useSearchParams();
  const [prefs, setPrefs] = useState<AccountPreferences>(() => ({
    ...DEFAULT_ACCOUNT_PREFS,
    accounts: { ...DEFAULT_ACCOUNT_PREFS.accounts },
  }));
  const [mfgUrlDraft, setMfgUrlDraft] = useState('');
  const [mfgUrlError, setMfgUrlError] = useState<string | null>(null);
  const [prefsSavedMsg, setPrefsSavedMsg] = useState<string | null>(null);

  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [activeOrderId, setActiveId] = useState<string | null>(null);
  const [quickProjectSlug, setQuickProjectSlug] = useState<string>(projects[0]?.slug ?? '');
  const [quickPlatform, setQuickPlatform] = useState<ManufacturePlatformId>('xometry');
  const [handoffBanner, setHandoffBanner] = useState<string | null>(null);

  const [companionDetected, setCompanionDetected] = useState(false);
  const [bookmarkletCopied, setBookmarkletCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const bookmarkletLinkRef = useRef<HTMLAnchorElement | null>(null);

  const bookmarkletCode = useMemo(
    () => buildBookmarkletCode(typeof window !== 'undefined' ? window.location.origin : 'https://guild.vcorp.ai'),
    [],
  );

  // Attach javascript: href safely via DOM ref to avoid React's unsafe-href console warning
  useEffect(() => {
    if (bookmarkletLinkRef.current) {
      bookmarkletLinkRef.current.setAttribute('href', bookmarkletCode);
    }
  }, [bookmarkletCode]);

  useEffect(() => {
    const sync = () => {
      const loadedPrefs = loadAccountPreferences();
      setPrefs(loadedPrefs);
      setMfgUrlDraft(loadedPrefs.mfgPrivateRfqUrl);
      setOrders(loadTrackedOrders());
      setActiveId(getActiveOrderId());
      setHydrated(true);
    };
    sync();
    window.addEventListener(STORE_EVENT, sync);
    window.addEventListener('storage', sync);

    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== window.location.origin) return;
      if (ev.data?.type === 'CREATIVE_GUILD_COMPANION_READY') {
        setCompanionDetected(true);
      }
    };
    window.addEventListener('message', onMsg);
    window.postMessage({ type: 'CREATIVE_GUILD_COMPANION_PING' }, window.location.origin);

    return () => {
      window.removeEventListener(STORE_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('message', onMsg);
    };
  }, []);

  // Receive extension / bookmarklet ?log_order=<id>&quote_url=<encoded> callback
  useEffect(() => {
    const logOrder = searchParams.get('log_order');
    const rawQuoteUrl = searchParams.get('quote_url');
    if (!logOrder && !rawQuoteUrl) return;

    const safeQuote = sanitizeExternalHttpsUrl(rawQuoteUrl);
    const currentOrders = loadTrackedOrders();
    const target = logOrder
      ? currentOrders.find((o) => o.id === logOrder)
      : currentOrders.find((o) => o.id === getActiveOrderId()) ?? currentOrders[0];

    if (target && safeQuote) {
      const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...target.stepsDone] as [
        boolean,
        boolean,
        boolean,
        boolean,
        boolean,
      ];
      nextSteps[4] = true;
      const nextStatus: OrderStatus = target.status === 'delivered' || target.status === 'ordered' ? target.status : 'quoted';
      updateTrackedOrder(target.id, {
        quoteUrl: safeQuote,
        stepsDone: nextSteps,
        status: nextStatus,
      });
      setActiveOrderId(target.id);
      setHandoffBanner(
        lang === 'zh'
          ? `已自动回填报价链接至订单 ${target.projectTitleZh || target.projectSlug}：${safeQuote}`
          : `Logged quote URL back to order ${target.projectTitleEn || target.projectSlug}: ${safeQuote}`,
      );
    } else if (rawQuoteUrl && !safeQuote) {
      setHandoffBanner(
        lang === 'zh'
          ? '已忽略非 https:// 的报价链接参数（零信任校验）。'
          : 'Ignored non-HTTPS quote_url parameter (zero-trust validation).',
      );
    }
  }, [searchParams, lang]);

  function handleSavePrefs(e: React.FormEvent) {
    e.preventDefault();
    const trimmedMfg = mfgUrlDraft.trim();
    if (trimmedMfg && !sanitizeMfgPrivateRfqUrl(trimmedMfg)) {
      setMfgUrlError(
        lang === 'zh'
          ? '安全校验未通过：仅允许 https://*.mfg.com/* 域名（如 https://app.mfg.com/...）。'
          : 'Validation failed: only https://*.mfg.com/* URLs are permitted.',
      );
      setPrefsSavedMsg(null);
      return;
    }
    setMfgUrlError(null);
    const cleaned: AccountPreferences = {
      ...prefs,
      mfgPrivateRfqUrl: trimmedMfg ? sanitizeMfgPrivateRfqUrl(trimmedMfg) ?? '' : '',
    };
    saveAccountPreferences(cleaned);
    setPrefs(cleaned);
    setPrefsSavedMsg(
      lang === 'zh'
        ? '已保存到当前浏览器本地存储（不上传服务器，零密码与 Cookie 收集）。'
        : 'Saved to local browser storage only (never uploaded to server; zero credentials stored).',
    );
  }

  function handleCreateQuickOrder() {
    const selected = projects.find((p) => p.slug === quickProjectSlug) ?? projects[0];
    if (!selected) return;
    const now = new Date().toISOString();
    const targetUrl =
      quickPlatform === 'mfg' && prefs.mfgPrivateRfqUrl
        ? prefs.mfgPrivateRfqUrl
        : PLATFORMS[quickPlatform].verifiedUrls.quoteOrRfq;
    const order: TrackedOrder = {
      id: `ord-${quickPlatform}-${selected.slug.slice(0, 12)}-${Date.now().toString(36)}`,
      projectSlug: selected.slug,
      projectTitleZh: selected.title_zh,
      projectTitleEn: selected.title_en,
      platform: quickPlatform,
      status: 'preparing',
      config: {
        platform: quickPlatform,
        process: 'CNC Machining (3-Axis / 5-Axis Milling & Turning)',
        material: 'Aluminum 6061-T6',
        finish: 'Bead Blast + Clear Anodize (Type II)',
        tolerance: prefs.defaultTolerance,
        qty: 5,
        leadTime: 'Standard (5-10 Business Days)',
        notes: '',
      },
      targetUrl,
      quoteUrl: '',
      quoteAmount: '',
      quoteLeadTime: 'Standard (5-10 Business Days)',
      orderNotes: '',
      stepsDone: [prefs.accounts[quickPlatform] === 'logged_in', false, false, false, false],
      createdAt: now,
      updatedAt: now,
    };
    upsertTrackedOrder(order);
    setHandoffBanner(
      lang === 'zh'
        ? `已为「${selected.title_zh}」新建 ${PLATFORMS[quickPlatform].displayName} 追踪单并激活全站持续指引条。`
        : `Created tracked ${PLATFORMS[quickPlatform].displayName} order for "${selected.title_en}" and activated the floating guide bar.`,
    );
  }

  function handleExport(format: 'json' | 'csv') {
    let content: string;
    let mime: string;
    let filename: string;
    if (format === 'json') {
      content = JSON.stringify({ exportedAt: new Date().toISOString(), orders }, null, 2);
      mime = 'application/json;charset=utf-8';
      filename = 'creative-guild-manufacture-orders.json';
    } else {
      const headers = [
        'Order_ID',
        'Project_Slug',
        'Project_Title_EN',
        'Platform',
        'Status',
        'Steps_Done',
        'Process',
        'Material',
        'Qty',
        'Quote_Amount',
        'Quote_Lead_Time',
        'Quote_URL',
        'Notes',
        'Updated_At',
      ];
      const rows = [
        headers.join(','),
        ...orders.map((o) =>
          [
            o.id,
            o.projectSlug,
            o.projectTitleEn,
            o.platform,
            o.status,
            `${countCompletedSteps(o.stepsDone)}/5`,
            o.config.process,
            o.config.material,
            o.config.qty,
            o.quoteAmount,
            o.quoteLeadTime,
            o.quoteUrl,
            o.orderNotes,
            o.updatedAt,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ];
      content = `${rows.join('\r\n')}\r\n`;
      mime = 'text/csv;charset=utf-8';
      filename = 'creative-guild-manufacture-orders.csv';
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyBookmarklet() {
    try {
      await navigator.clipboard.writeText(bookmarkletCode);
      setBookmarkletCopied(true);
      setTimeout(() => setBookmarkletCopied(false), 3000);
    } catch {
      setBookmarkletCopied(false);
    }
  }

  return (
    <div data-testid="manufacture-hub" data-hydrated={hydrated ? 'true' : 'false'} className="space-y-10 pb-20">
      {/* Hero Banner */}
      <header className="rounded-xl border border-line bg-sheet p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-mat/40 bg-mat/15 px-3 py-0.5 text-xs font-semibold text-link">
            {lang === 'zh' ? '美国制造平台直连 · 持续用户指引系统' : 'US Manufacturing Direct Order & Guide Hub'}
          </span>
          <span className="rounded-full border border-line bg-page px-3 py-0.5 text-xs font-medium text-soft">
            Xometry.com · MFG.com · Thomasnet.com
          </span>
        </div>
        <h1 className="mt-3 text-4xl">
          {lang === 'zh' ? '制造下单与持续指引中心' : 'Manufacturing Order & Continuous Guide Hub'}
        </h1>
        <p className="mt-2 max-w-3xl text-base text-soft">
          {lang === 'zh'
            ? '用您自己的 Xometry / MFG.com / Thomasnet 买家账号直接把创客公会的 104 个开源项目发往美国工厂打样与生产。全站严格零信任：绝不在服务端保存任何第三方密码或 Cookie，绝不绕过验证码，绝不代点提交或付款。'
            : 'Order prototypes and production parts for all 104 Creative Guild open-source projects directly through your own Xometry, MFG.com, and Thomasnet buyer accounts. Strict zero-trust: no passwords or cookies are ever collected, no CAPTCHAs are bypassed, and you confirm every checkout manually.'}
        </p>
        <nav aria-label={lang === 'zh' ? '页面板块导航' : 'Hub sections'} className="mt-4 flex flex-wrap gap-2">
          <a href="#accounts" className="btn-line min-h-9 px-3 text-sm">
            {lang === 'zh' ? '1. 我的账号与偏好' : '1. My Accounts & Prefs'}
          </a>
          <a href="#orders" className="btn-line min-h-9 px-3 text-sm">
            {lang === 'zh' ? `2. 询价与订单追踪 (${orders.length})` : `2. RFQ & Order Tracker (${orders.length})`}
          </a>
          <a href="#companion" className="btn-line min-h-9 px-3 text-sm">
            {lang === 'zh' ? '3. Chrome 伴侣插件 & Bookmarklet' : '3. Chrome Companion & Bookmarklet'}
          </a>
          <a href="#guide" className="btn-line min-h-9 px-3 text-sm">
            {lang === 'zh' ? '4. 三平台选型与避坑指南' : '4. Platform Matrix & DFM Guide'}
          </a>
        </nav>
      </header>

      {handoffBanner && (
        <div role="status" data-testid="hub-status-banner" className="rounded-lg border border-mat/45 bg-mat/12 px-4 py-3 text-sm text-ink">
          {handoffBanner}
        </div>
      )}

      {/* Section 1: My Accounts & Default Preferences */}
      <section id="accounts" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-2xl">
              {lang === 'zh' ? '1. 我的下单账号与默认偏好' : '1. My Buyer Accounts & Default Preferences'}
            </h2>
            <p className="mt-1 text-sm text-soft">
              {lang === 'zh'
                ? '100% 仅保存在您本机浏览器的 localStorage 中。本系统仅记录您的账号准备状态与收货邮编偏好，绝不索取或存储密码、Token 或 Cookie。'
                : 'Stored 100% locally in your browser localStorage. Records readiness status and shipping preferences only — never asks for or stores passwords, tokens, or cookies.'}
            </p>
          </div>
          <span className="rounded-md border border-mat/40 bg-mat/10 px-2.5 py-1 text-xs font-semibold text-link">
            {lang === 'zh' ? '零信任声明 · 本地仅存偏好' : 'Zero-Trust · Local Storage Only'}
          </span>
        </div>

        <form onSubmit={handleSavePrefs} className="mt-5 space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            {MANUFACTURE_PLATFORMS.map((pid) => {
              const spec = PLATFORMS[pid];
              return (
                <div key={pid} className="rounded-lg border border-line bg-page/55 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg">{spec.displayName}</h3>
                    <span className="text-xs text-link font-medium">
                      {lang === 'zh' ? spec.role_zh : spec.role_en}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-soft">
                    {lang === 'zh' ? spec.captchaNote_zh : spec.captchaNote_en}
                  </p>
                  <label className="mt-3 block text-xs font-medium text-ink">
                    {lang === 'zh' ? '账号就绪状态自检' : 'Account Readiness'}
                    <select
                      data-testid={`account-status-${pid}`}
                      value={prefs.accounts[pid]}
                      onChange={(e) =>
                        setPrefs((prev) => ({
                          ...prev,
                          accounts: {
                            ...prev.accounts,
                            [pid]: e.target.value as AccountReadyState,
                          },
                        }))
                      }
                      className="field mt-1 py-2 text-sm max-w-full"
                    >
                      {ACCOUNT_READY_STATES.map((st) => (
                        <option key={st} value={st}>
                          {ACCOUNT_LABELS[lang][st]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      href={spec.verifiedUrls.loginEntry}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-line min-h-9 px-3 text-xs"
                    >
                      {lang === 'zh' ? '买家登录 ↗' : 'Buyer Login ↗'}
                    </a>
                    <a
                      href={spec.verifiedUrls.signup}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-line min-h-9 px-3 text-xs"
                    >
                      {lang === 'zh' ? '新买家注册 ↗' : 'Buyer Sign Up ↗'}
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-sm sm:col-span-2">
              <span className="font-medium text-ink">
                {lang === 'zh'
                  ? 'MFG Private RFQ Intake URL（可选，仅允许 https://*.mfg.com/*）'
                  : 'MFG Private RFQ Intake URL (optional, strictly https://*.mfg.com/*)'}
              </span>
              <input
                type="url"
                data-testid="mfg-private-url-input"
                value={mfgUrlDraft}
                onChange={(e) => setMfgUrlDraft(e.target.value)}
                placeholder="https://app.mfg.com/rfq/private/your-partner-shop"
                className="field mt-1 text-sm"
              />
              <span className="mt-1 block text-xs text-soft">
                {lang === 'zh'
                  ? '实测说明：Private RFQ Intake Form 是合作工厂发给熟客的私密链接；如填写，从 MFG 下单将直达该链接，留空则默认进入 Create an RFQ 多厂竞价。'
                  : 'Verified note: Private RFQ Intake Forms are shared by a partner shop for direct private RFQs. Leave blank to use MFG Create an RFQ marketplace.'}
              </span>
              {mfgUrlError && (
                <span role="alert" data-testid="mfg-url-error" className="mt-1 block text-xs font-medium text-danger">
                  {mfgUrlError}
                </span>
              )}
            </label>

            <label className="block text-sm">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认收货邮编 (ZIP)' : 'Default ZIP / Postal'}</span>
              <input
                type="text"
                data-testid="default-zip-input"
                value={prefs.defaultZip}
                onChange={(e) => setPrefs((prev) => ({ ...prev, defaultZip: e.target.value }))}
                className="field mt-1 text-sm"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认地区 / 国家' : 'Default Region'}</span>
              <input
                type="text"
                value={prefs.defaultRegion}
                onChange={(e) => setPrefs((prev) => ({ ...prev, defaultRegion: e.target.value }))}
                className="field mt-1 text-sm"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认结算币种' : 'Default Currency'}</span>
              <select
                value={prefs.defaultCurrency}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    defaultCurrency: e.target.value as AccountPreferences['defaultCurrency'],
                  }))
                }
                className="field mt-1 text-sm max-w-full"
              >
                <option value="USD">USD ($)</option>
                <option value="CNY">CNY (¥)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </label>

            <label className="block text-sm sm:col-span-3">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认工程公差标准' : 'Default Tolerance Standard'}</span>
              <input
                type="text"
                value={prefs.defaultTolerance}
                onChange={(e) => setPrefs((prev) => ({ ...prev, defaultTolerance: e.target.value }))}
                className="field mt-1 text-sm"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" data-testid="save-prefs-btn" className="btn-solid">
              {lang === 'zh' ? '保存本地账号与偏好' : 'Save Local Preferences'}
            </button>
            {prefsSavedMsg && (
              <span role="status" data-testid="prefs-saved-msg" className="text-sm text-link font-medium">
                {prefsSavedMsg}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Section 2: Active RFQ & Order Tracking Console */}
      <section id="orders" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl">
              {lang === 'zh' ? '2. 进行中的询价与订单追踪台' : '2. Active RFQ & Order Tracking Console'}
            </h2>
            <p className="mt-1 text-sm text-soft">
              {lang === 'zh'
                ? '汇总从全部 104 个项目发起的制造询价/下单记录，支持接收伴侣插件回传的报价链接、逐单勾选 5 步指引与导出 CSV/JSON。'
                : 'Track manufacturing RFQs and orders across all 104 projects, auto-receive quote URLs from the Chrome Companion, check off 5-step progress, and export CSV/JSON.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={orders.length === 0}
              onClick={() => handleExport('csv')}
              className="btn-line min-h-9 px-3 text-xs disabled:opacity-50"
            >
              {lang === 'zh' ? '导出 CSV' : 'Export CSV'}
            </button>
            <button
              type="button"
              disabled={orders.length === 0}
              onClick={() => handleExport('json')}
              className="btn-line min-h-9 px-3 text-xs disabled:opacity-50"
            >
              {lang === 'zh' ? '导出 JSON' : 'Export JSON'}
            </button>
          </div>
        </div>

        {/* Quick create order bar */}
        {projects.length > 0 && (
          <div className="mt-4 grid gap-2.5 rounded-lg border border-line bg-page/55 p-3.5 sm:grid-cols-[1fr_180px_auto]">
            <select
              aria-label={lang === 'zh' ? '选择创客项目' : 'Choose maker project'}
              data-testid="quick-order-project-select"
              value={quickProjectSlug}
              onChange={(e) => setQuickProjectSlug(e.target.value)}
              className="field py-2 text-sm max-w-full"
            >
              {projects.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {lang === 'zh' ? p.title_zh : p.title_en}
                </option>
              ))}
            </select>
            <select
              aria-label={lang === 'zh' ? '选择目标平台' : 'Choose platform'}
              data-testid="quick-order-platform-select"
              value={quickPlatform}
              onChange={(e) => setQuickPlatform(e.target.value as ManufacturePlatformId)}
              className="field py-2 text-sm max-w-full"
            >
              {MANUFACTURE_PLATFORMS.map((pid) => (
                <option key={pid} value={pid}>
                  {PLATFORMS[pid].displayName}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="create-quick-order-btn"
              onClick={handleCreateQuickOrder}
              className="btn-solid min-h-10 px-4 text-sm"
            >
              {lang === 'zh' ? '+ 新建追踪单' : '+ Track New RFQ'}
            </button>
          </div>
        )}

        {orders.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-line bg-page/40 p-6 text-center text-sm text-soft">
            {lang === 'zh'
              ? '尚无进行中的制造追踪单。可在任意项目详情页点击「使用我的账号去下单」，或在上方直接新建一条追踪记录。'
              : 'No tracked manufacturing orders yet. Click "Order with My Account" on any project page or create one above.'}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {orders.map((order) => {
              const isPinned = activeOrderId === order.id;
              const done = countCompletedSteps(order.stepsDone);
              const title = lang === 'zh' ? order.projectTitleZh || order.projectTitleEn : order.projectTitleEn || order.projectTitleZh;
              const packHref = buildRfqPackDownloadUrl(order.projectSlug, order.config);
              return (
                <article
                  key={order.id}
                  data-testid="tracked-order-card"
                  className={`rounded-lg border p-4 ${isPinned ? 'border-mat bg-mat/6' : 'border-line bg-page/45'}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/${lang}/projects/${order.projectSlug}#order-manufacture`}
                          className="font-display text-xl font-semibold text-ink hover:text-link hover:underline"
                        >
                          {title}
                        </Link>
                        <span className="rounded-full border border-line bg-sheet px-2.5 py-0.5 text-xs font-semibold text-link">
                          {PLATFORMS[order.platform].displayName}
                        </span>
                        <span className="rounded-full bg-mat/15 px-2.5 py-0.5 text-xs font-semibold text-link tabular-nums">
                          {done}/5
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-soft">
                        {order.config.process} · {order.config.material} · Qty {order.config.qty}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={lang === 'zh' ? '订单状态' : 'Order status'}
                        value={order.status}
                        onChange={(e) => updateTrackedOrder(order.id, { status: e.target.value as OrderStatus })}
                        className="field min-h-9 py-1.5 text-xs max-w-full w-auto"
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {STATUS_LABELS[lang][st]}
                          </option>
                        ))}
                      </select>
                      {!isPinned && order.status !== 'delivered' && (
                        <button
                          type="button"
                          onClick={() => setActiveOrderId(order.id)}
                          className="btn-line min-h-9 px-2.5 text-xs"
                        >
                          {lang === 'zh' ? '置顶指引条' : 'Pin Guide'}
                        </button>
                      )}
                      <a href={packHref} download className="btn-line min-h-9 px-2.5 text-xs">
                        .zip
                      </a>
                      <a href={order.targetUrl} target="_blank" rel="noopener noreferrer" className="btn-line min-h-9 px-2.5 text-xs">
                        {lang === 'zh' ? '去平台 ↗' : 'Vendor ↗'}
                      </a>
                      <button
                        type="button"
                        onClick={() => deleteTrackedOrder(order.id)}
                        className="inline-flex min-h-9 items-center rounded-md border border-line px-2.5 text-xs text-danger hover:border-danger"
                      >
                        {lang === 'zh' ? '删除' : 'Delete'}
                      </button>
                    </div>
                  </div>

                  {/* 5-step inline checkboxes */}
                  <div className="mt-3 grid gap-2 sm:grid-cols-5">
                    {STEP_SHORT[lang].map((label, idx) => (
                      <label
                        key={idx}
                        className="flex items-center gap-1.5 rounded border border-line bg-sheet px-2.5 py-1.5 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={order.stepsDone[idx]}
                          onChange={() => {
                            const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...order.stepsDone] as [
                              boolean,
                              boolean,
                              boolean,
                              boolean,
                              boolean,
                            ];
                            nextSteps[idx] = !nextSteps[idx];
                            updateTrackedOrder(order.id, { stepsDone: nextSteps });
                          }}
                          className="size-3.5 accent-[var(--c-mat)]"
                        />
                        <span className={order.stepsDone[idx] ? 'line-through text-soft' : 'text-ink'}>{label}</span>
                      </label>
                    ))}
                  </div>

                  {/* Editable quote fields */}
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-4">
                    <input
                      type="url"
                      value={order.quoteUrl}
                      onChange={(e) => updateTrackedOrder(order.id, { quoteUrl: e.target.value })}
                      placeholder={lang === 'zh' ? '报价单链接 https://...' : 'Quote URL https://...'}
                      className="field py-1.5 text-xs sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={order.quoteAmount}
                      onChange={(e) => updateTrackedOrder(order.id, { quoteAmount: e.target.value })}
                      placeholder={lang === 'zh' ? '报价金额 (如 $165)' : 'Quote amount (e.g. $165)'}
                      className="field py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={order.quoteLeadTime}
                      onChange={(e) => updateTrackedOrder(order.id, { quoteLeadTime: e.target.value })}
                      placeholder={lang === 'zh' ? '实报交期 (如 6 天)' : 'Quoted lead time'}
                      className="field py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={order.orderNotes}
                      onChange={(e) => updateTrackedOrder(order.id, { orderNotes: e.target.value })}
                      placeholder={lang === 'zh' ? '比价备注 / DFM 反馈 / 物流单号…' : 'DFM notes, shop comparison, tracking #…'}
                      className="field py-1.5 text-xs sm:col-span-4"
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Chrome Order Companion Extension & Zero-Install Bookmarklet */}
      <section id="companion" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl">
              {lang === 'zh'
                ? '3. Chrome 辅助下单伴侣插件与免安装 Bookmarklet'
                : '3. Chrome Order Companion Extension & Zero-Install Bookmarklet'}
            </h2>
            <p className="mt-1 text-sm text-soft">
              {lang === 'zh'
                ? '开源 Manifest V3 扩展，仅申请 storage 权限及 4 个白名单域名；在 Xometry / MFG / Thomasnet 页面右下角以 Shadow DOM 悬浮展示分步卡片、高亮上传区并安全预填可见字段。'
                : 'Open-source Manifest V3 extension with minimal storage permission scoped strictly to 4 allowlisted domains. Renders a Shadow DOM step-by-step assistant on Xometry, MFG, and Thomasnet.'}
            </p>
          </div>
          <span
            data-testid="companion-status-badge"
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${
              companionDetected
                ? 'border-mat/45 bg-mat/15 text-link'
                : 'border-line bg-page text-soft'
            }`}
          >
            {companionDetected
              ? lang === 'zh'
                ? '● 已检测到伴侣插件运行中'
                : '● Companion Extension Detected'
              : lang === 'zh'
                ? '○ 尚未检测到插件（可选安装）'
                : '○ Extension Not Detected (Optional)'}
          </span>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {/* Chrome Extension card */}
          <div className="rounded-lg border border-line bg-page/55 p-4">
            <h3 className="text-lg">
              {lang === 'zh' ? '方案 A：Chrome 伴侣插件（Manifest V3 开源包）' : 'Option A: Chrome Companion Extension (MV3)'}
            </h3>
            <p className="mt-1 text-xs text-soft">
              {lang === 'zh'
                ? '支持 24 小时跨站交接：在项目页点击下单后，打开 Xometry/MFG/Thomasnet 自动浮出当前项目卡片、一键预填可见询价框、高亮 CAD 拖拽区，并支持一键把报价链接回传创客公会。'
                : '24-hour cross-site handoff: floating Shadow DOM assistant on vendor pages with Fill Visible RFQ Fields, Highlight Upload Zone, and one-click Log Quote Back.'}
            </p>
            <div className="mt-3">
              <a
                href="/api/companion/extension.zip"
                download="creative-guild-order-companion-mv3.zip"
                data-testid="download-companion-zip-btn"
                className="btn-solid text-sm"
              >
                {lang === 'zh' ? '下载伴侣插件包 (.zip)' : 'Download Companion Extension (.zip)'}
              </a>
            </div>
            <ol className="mt-4 space-y-2 text-xs text-ink">
              <li className="rounded border border-line bg-sheet p-2.5">
                <strong>Step 1:</strong>{' '}
                {lang === 'zh'
                  ? '解压下载的 creative-guild-order-companion-mv3.zip 到本地文件夹。'
                  : 'Extract creative-guild-order-companion-mv3.zip to a local folder.'}
              </li>
              <li className="rounded border border-line bg-sheet p-2.5">
                <strong>Step 2:</strong>{' '}
                {lang === 'zh'
                  ? '在 Chrome 地址栏打开 chrome://extensions 并开启右上角「开发者模式」。'
                  : 'Open chrome://extensions in Chrome and enable "Developer mode" in the top-right corner.'}
              </li>
              <li className="rounded border border-line bg-sheet p-2.5">
                <strong>Step 3:</strong>{' '}
                {lang === 'zh'
                  ? '点击「加载已解压的扩展程序」，选中解压后的 creative-guild-order-companion 目录，刷新本页即可看到绿灯已连接。'
                  : 'Click "Load unpacked", select the extracted creative-guild-order-companion folder, and reload this page.'}
              </li>
            </ol>
          </div>

          {/* Zero-Install Bookmarklet card */}
          <div className="rounded-lg border border-line bg-page/55 p-4">
            <h3 className="text-lg">
              {lang === 'zh' ? '方案 B：零安装 Bookmarklet 书签小工具' : 'Option B: Zero-Install Bookmarklet'}
            </h3>
            <p className="mt-1 text-xs text-soft">
              {lang === 'zh'
                ? '不想装扩展也能用：将下方按钮拖到浏览器书签栏（或复制代码手动新建书签）。在 Xometry / MFG / Thomasnet 页面点击该书签即可唤出轻量浮窗，高亮上传区并一键回传报价链接。'
                : 'No extension install needed: drag the button below to your bookmarks bar (or copy the snippet). Click it on Xometry, MFG, or Thomasnet to highlight the upload dropzone and log quotes back.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a
                ref={bookmarkletLinkRef}
                href="#companion"
                onClick={(e) => e.preventDefault()}
                draggable
                data-testid="bookmarklet-drag-link"
                className="btn-line border-dashed border-mat text-sm font-semibold text-link"
              >
                {lang === 'zh' ? '★ 创客公会下单助手（拖至书签栏）' : '★ Creative Guild Helper (Drag to Bookmarks)'}
              </a>
              <button
                type="button"
                data-testid="copy-bookmarklet-btn"
                onClick={copyBookmarklet}
                className="btn-line text-xs"
              >
                {bookmarkletCopied
                  ? lang === 'zh'
                    ? '已复制 Bookmarklet 代码 ✓'
                    : 'Bookmarklet Copied ✓'
                  : lang === 'zh'
                    ? '复制书签脚本'
                    : 'Copy Script'}
              </button>
            </div>
            <div className="mt-4 rounded border border-line bg-sheet p-3 text-xs text-soft">
              <p className="font-semibold text-ink">
                {lang === 'zh' ? '权限与安全透明承诺' : 'Security & Transparency'}
              </p>
              <ul className="mt-1.5 space-y-1">
                <li>
                  •{' '}
                  {lang === 'zh'
                    ? '仅在 xometry.com / mfg.com / thomasnet.com 域名下生效，其它站点直接退出。'
                    : 'Runs strictly on xometry.com, mfg.com, and thomasnet.com; exits immediately elsewhere.'}
                </li>
                <li>
                  •{' '}
                  {lang === 'zh'
                    ? '不触碰密码框、Cookie 或验证码，永不自动点击 Submit / Checkout 按钮。'
                    : 'Never touches password fields, cookies, or CAPTCHAs; never auto-clicks Submit or Checkout.'}
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Three-Platform Matrix, Buyer Pitfalls & DFM Checklist */}
      <section id="guide" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <h2 className="text-2xl">
          {lang === 'zh'
            ? '4. 三平台选型矩阵、买家建号避坑与 DFM / 比价持续指南'
            : '4. Platform Matrix, Buyer Pitfalls & DFM / Quoting Guide'}
        </h2>
        <p className="mt-1 text-sm text-soft">
          {lang === 'zh'
            ? '以下所有入口 URL、文件格式与防踩坑提示均基于真实浏览器实测核验（2027-01-02）。'
            : 'All URLs, supported CAD formats, and operational guardrails below come directly from verified browser audits.'}
        </p>

        {/* Responsive comparison table */}
        <div className="mt-4 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="bg-page/80 text-ink">
              <tr className="border-b border-line">
                <th className="px-3 py-2.5 font-semibold">{lang === 'zh' ? '对比维度' : 'Dimension'}</th>
                <th className="px-3 py-2.5 font-semibold">Xometry.com</th>
                <th className="px-3 py-2.5 font-semibold">MFG.com</th>
                <th className="px-3 py-2.5 font-semibold">Thomasnet.com</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              <tr>
                <td className="px-3 py-2.5 font-medium text-ink">{lang === 'zh' ? '核心定位' : 'Best For'}</td>
                <td className="px-3 py-2.5">{lang === 'zh' ? '即时报价 + 自动 DFM + 直接下单' : 'Instant quote + auto DFM + direct checkout'}</td>
                <td className="px-3 py-2.5">{lang === 'zh' ? '多厂公开竞价 RFQ / 无图 Partial RFQ' : 'Multi-shop competitive RFQ / Partial RFQ'}</td>
                <td className="px-3 py-2.5">{lang === 'zh' ? '50 万+美国原厂目录 + MCP 筛厂 + 即时报价' : '500k+ US factory directory + Thomas MCP + Instant Quote'}</td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium text-ink">{lang === 'zh' ? '支持 CAD 格式' : 'Supported CAD'}</td>
                <td className="px-3 py-2.5 font-mono">STEP, STP, STL, 3MF, DXF, SLDPRT, X_T</td>
                <td className="px-3 py-2.5 font-mono">STEP, STP, IGES, STL, 3MF, DXF, DWG, PDF</td>
                <td className="px-3 py-2.5 font-mono">STEP, STL, 3MF, DXF, PDF (RFI / IQE)</td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium text-ink">{lang === 'zh' ? '单文件上限' : 'Max File Size'}</td>
                <td className="px-3 py-2.5">150 MB (Web Instant Quote)</td>
                <td className="px-3 py-2.5">500 MB (Public Docs)</td>
                <td className="px-3 py-2.5">150 MB (IQE) / 25–50 MB (Direct RFI)</td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium text-ink">{lang === 'zh' ? '登录与人机验证' : 'Auth & Anti-Bot'}</td>
                <td className="px-3 py-2.5">{lang === 'zh' ? 'Auth0 + Google SSO；无验证码摩擦' : 'Auth0 + Google SSO; no CAPTCHA observed'}</td>
                <td className="px-3 py-2.5">{lang === 'zh' ? '须选 I\'m a Buyer；注册含 Google reCAPTCHA' : 'Must choose "I\'m a Buyer"; signup has reCAPTCHA'}</td>
                <td className="px-3 py-2.5">{lang === 'zh' ? '子页含 DataDome 验证（须手动完成）' : 'DataDome Device Check on subpages (manual)'}</td>
              </tr>
              <tr>
                <td className="px-3 py-2.5 font-medium text-ink">{lang === 'zh' ? '官方帮助中心' : 'Official Help'}</td>
                <td className="px-3 py-2.5">
                  <a href={PLATFORMS.xometry.verifiedUrls.help} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                    community.xometry.com/kb ↗
                  </a>
                </td>
                <td className="px-3 py-2.5">
                  <a href={PLATFORMS.mfg.verifiedUrls.help} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                    mfg.com/marketplace-faqs ↗
                  </a>
                </td>
                <td className="px-3 py-2.5">
                  <a href={PLATFORMS.thomasnet.verifiedUrls.help} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                    help.thomasnet.com ↗
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Pitfall & DFM guidance cards */}
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-line bg-page/50 p-4 text-xs">
            <h3 className="text-base text-ink">{lang === 'zh' ? 'Xometry 避坑要点' : 'Xometry Pitfalls'}</h3>
            <ul className="mt-2 space-y-1.5 text-soft">
              {PLATFORMS.xometry[lang === 'zh' ? 'accountOnboardingSteps_zh' : 'accountOnboardingSteps_en'].map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-line bg-page/50 p-4 text-xs">
            <h3 className="text-base text-ink">{lang === 'zh' ? 'MFG.com 建号与发标避坑' : 'MFG.com Buyer Pitfalls'}</h3>
            <ul className="mt-2 space-y-1.5 text-soft">
              {PLATFORMS.mfg[lang === 'zh' ? 'accountOnboardingSteps_zh' : 'accountOnboardingSteps_en'].map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-line bg-page/50 p-4 text-xs">
            <h3 className="text-base text-ink">{lang === 'zh' ? 'Thomasnet 与 MCP 指南' : 'Thomasnet & MCP Guide'}</h3>
            <ul className="mt-2 space-y-1.5 text-soft">
              {PLATFORMS.thomasnet[lang === 'zh' ? 'accountOnboardingSteps_zh' : 'accountOnboardingSteps_en'].map((s, i) => (
                <li key={i}>• {s}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-line bg-page/55 p-4 text-xs">
          <h3 className="text-base text-ink">
            {lang === 'zh' ? 'STEP vs STL、公差标注与多厂比价检查清单' : 'STEP vs STL, Tolerances & Multi-Shop Comparison Checklist'}
          </h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-3 text-soft">
            <div>
              <strong className="text-ink">{lang === 'zh' ? '文件格式选择' : 'CAD Format Choice'}</strong>
              <p className="mt-1">
                {lang === 'zh'
                  ? 'CNC/钣金/注塑优先导出 STEP (.step/.stp) 实体模型；3D 打印（MJF/SLS/SLA/FDM）可直接用 STL/3MF；GLB 仅作网页展示，发单前须取原 CAD。'
                  : 'Use STEP (.step/.stp) solids for CNC, sheet metal, and molding; STL/3MF is ideal for 3D printing; GLB is web-preview only.'}
              </p>
            </div>
            <div>
              <strong className="text-ink">{lang === 'zh' ? '公差与 2D 工程图' : 'Tolerances & 2D PDF'}</strong>
              <p className="mt-1">
                {lang === 'zh'
                  ? '一般装配默认 ISO 2768-m（±0.125 mm）最具性价比；轴承孔/螺纹/配合面须在 2D PDF 工程图明确标注，并放进 Xometry Notes/Drawing 或 MFG 附件。'
                  : 'ISO 2768-m (+/-0.125 mm) minimizes cost for general fits; call out bearing bores, threads, and GD&T on a 2D PDF drawing.'}
              </p>
            </div>
            <div>
              <strong className="text-ink">{lang === 'zh' ? '三通道组合比价策略' : 'Multi-Platform Strategy'}</strong>
              <p className="mt-1">
                {lang === 'zh'
                  ? '先用 Xometry 1 分钟拿到基准价与 DFM 告警；订单 >$500 或批量 ≥25 件时同步在 MFG.com 发多厂竞价，特殊认证/毛绒/PCBA 走 Thomasnet 原厂直采。'
                  : 'Benchmark instant price & DFM on Xometry first; post to MFG.com for orders >$500 or qty >=25; source certified/plush/PCBA factories on Thomasnet.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
