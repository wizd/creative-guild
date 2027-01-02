'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { Lang } from '@/lib/i18n.ts';
import {
  LEAD_TIME_OPTIONS,
  MANUFACTURE_PLATFORMS,
  PLATFORMS,
  PROCESS_PRESETS,
  STORE_EVENT,
  analyzeProjectManufacturing,
  broadcastExtensionHandoff,
  buildEnglishRfqBrief,
  buildRfqPackDownloadUrl,
  buildVendorTargetUrl,
  countCompletedSteps,
  loadAccountPreferences,
  loadTrackedOrders,
  sanitizeExternalHttpsUrl,
  updateTrackedOrder,
  upsertTrackedOrder,
  type AccountPreferences,
  type AccountReadyState,
  type ManufacturePlatformId,
  type ManufacturingConfig,
  type ManufacturingProjectInput,
  type TrackedOrder,
} from '@/lib/manufacture.ts';

type Props = {
  project: ManufacturingProjectInput;
  lang: Lang;
};

const ACCOUNT_STATE_LABEL: Record<Lang, Record<AccountReadyState, string>> = {
  zh: {
    not_registered: '未注册账号',
    registered: '已注册买家号',
    logged_in: '浏览器已登录',
  },
  en: {
    not_registered: 'Not registered',
    registered: 'Buyer account ready',
    logged_in: 'Signed in',
  },
};

const ACCOUNT_STATE_STYLE: Record<AccountReadyState, string> = {
  not_registered: 'border-line bg-page text-soft',
  registered: 'border-amber-600/35 bg-amber-500/12 text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-200',
  logged_in: 'border-mat/40 bg-mat/15 text-link',
};

const STEP_META: Record<
  Lang,
  Array<{ title: string; desc: (platform: ManufacturePlatformId) => string }>
> = {
  zh: [
    {
      title: 'Step 1 · 确认平台买家账号已就绪',
      desc: (p) =>
        p === 'xometry'
          ? '打开 Xometry 登录入口（支持 Google 一键登录），确认当前浏览器已登录自有买家账号。'
          : p === 'mfg'
            ? '在 MFG.com 务必选「I\'m a Buyer」注册/登录（注册含 reCAPTCHA 须本人手动通过）。'
            : '登录 Thomasnet 买家账号；如遇 DataDome 验证请本人手动完成，勿使用任何绕过脚本。',
    },
    {
      title: 'Step 2 · 解压发单包并上传单件 CAD',
      desc: (p) =>
        p === 'xometry'
          ? '解压刚下载的 .zip，等待 Xometry 报价页加载 3–8 秒后拖入单件 STEP/STL/3MF（≤150 MB，勿直接拖 ZIP/PDF）。'
          : p === 'mfg'
            ? '解压发单包后在 Create an RFQ 上传单件 CAD 与 2D PDF 图纸（无 3D 图纸可走 Partial RFQ）。'
            : '筛选 3–5 家美国原厂加入 Shortlist，在 Request a Quote 附上解压后的单件 CAD 与 BOM.csv。',
    },
    {
      title: 'Step 3 · 填入工艺参数与纯英文 RFQ 规格',
      desc: (p) =>
        p === 'xometry'
          ? '选择工艺/材料/数量/公差与表面处理；将纯英文 RFQ 备注与 2D PDF 放入 Notes/Drawing 标签页并点 Apply All。'
          : '粘贴自动复制的 100% 纯英文 RFQ Brief（或点击伴侣插件「Fill Visible RFQ Fields」安全预填可见输入框）。',
    },
    {
      title: 'Step 4 · 核对 DFM 反馈、交期与多厂比价',
      desc: () => '检查壁厚、螺纹、公差与不同数量阶梯（如 1 / 5 / 25 件）单价差异，确认无加工风险。',
    },
    {
      title: 'Step 5 · 本人确认下单并回填报价链接/单号',
      desc: () => '亲自在官网核对收货地址与费用后手动确认提交/付款，并将报价链接或金额回填下方以便持续追踪。',
    },
  ],
  en: [
    {
      title: 'Step 1 · Confirm your buyer account is signed in',
      desc: (p) =>
        p === 'xometry'
          ? 'Open Xometry login (Google SSO supported) and confirm you are signed into your own buyer account.'
          : p === 'mfg'
            ? 'Use an "I\'m a Buyer" account on MFG.com (complete any signup Google reCAPTCHA manually).'
            : 'Sign in on Thomasnet and complete any DataDome Device Check manually if prompted.',
    },
    {
      title: 'Step 2 · Extract the RFQ pack & upload individual CAD files',
      desc: (p) =>
        p === 'xometry'
          ? 'Unzip the downloaded archive, wait 3-8s for Xometry SPA hydration, and drop individual STEP/STL/3MF files (<=150 MB; never ZIP/PDF).'
          : p === 'mfg'
            ? 'Extract the pack and attach individual CAD + 2D PDF drawings in Create an RFQ (or use Partial RFQ if CAD is incomplete).'
            : 'Shortlist 3-5 vetted US factories and attach extracted CAD files + BOM.csv in Request a Quote.',
    },
    {
      title: 'Step 3 · Configure process & paste pure English RFQ Brief',
      desc: (p) =>
        p === 'xometry'
          ? 'Set process, material, qty, features, and finish; place 2D PDF drawings and pure English RFQ notes inside Notes/Drawing and click Apply All.'
          : 'Paste the copied 100% pure English RFQ Brief (or click "Fill Visible RFQ Fields" in the Chrome Companion).',
    },
    {
      title: 'Step 4 · Review DFM feedback, tolerances & tiered pricing',
      desc: () => 'Verify wall thickness, tapped holes, tolerances, and unit-price breaks across quantities before committing.',
    },
    {
      title: 'Step 5 · Confirm checkout yourself & log the quote URL',
      desc: () => 'Verify shipping/billing and click Submit/Checkout yourself on the platform, then record the quote URL/amount below.',
    },
  ],
};

function makeOrderId(slug: string, platform: ManufacturePlatformId): string {
  const short = slug.replace(/[^a-z0-9]/g, '').slice(0, 12) || 'proj';
  const rand = Math.random().toString(36).slice(2, 7);
  return `ord-${platform}-${short}-${Date.now().toString(36)}-${rand}`;
}

export function ManufacturingWorkbench({ project, lang }: Props) {
  const analysis = useMemo(() => analyzeProjectManufacturing(project), [project]);
  const [prefs, setPrefs] = useState<AccountPreferences | null>(null);
  const [config, setConfig] = useState<ManufacturingConfig>(() => analysis.defaultConfig);
  const [showBriefPreview, setShowBriefPreview] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [activeOrder, setActiveOrder] = useState<TrackedOrder | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [companionReady, setCompanionReady] = useState(false);
  const [quoteUrlInput, setQuoteUrlInput] = useState('');
  const [quoteAmountInput, setQuoteAmountInput] = useState('');

  useEffect(() => {
    const sync = () => {
      const loadedPrefs = loadAccountPreferences();
      setPrefs(loadedPrefs);
      const orders = loadTrackedOrders();
      const latestForProject = orders.find((o) => o.projectSlug === project.slug && o.status !== 'delivered') ?? null;
      if (latestForProject) {
        setActiveOrder(latestForProject);
        setQuoteUrlInput(latestForProject.quoteUrl || '');
        setQuoteAmountInput(latestForProject.quoteAmount || '');
      }
    };
    sync();
    window.addEventListener(STORE_EVENT, sync);
    window.addEventListener('storage', sync);

    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== window.location.origin) return;
      if (ev.data?.type === 'CREATIVE_GUILD_COMPANION_READY') {
        setCompanionReady(true);
      }
    };
    window.addEventListener('message', onMsg);
    window.postMessage({ type: 'CREATIVE_GUILD_COMPANION_PING' }, window.location.origin);

    return () => {
      window.removeEventListener(STORE_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('message', onMsg);
    };
  }, [project.slug]);

  if (!analysis.shouldShow) return null;

  const currentPlatform = PLATFORMS[config.platform];
  const matchedPreset =
    PROCESS_PRESETS.find((p) => p.label_en === config.process) ??
    PROCESS_PRESETS[0];

  const englishBrief = useMemo(
    () =>
      buildEnglishRfqBrief(project, config, {
        siteOrigin: typeof window !== 'undefined' ? window.location.origin : 'https://guild.vcorp.ai',
        accountPrefs: prefs ?? undefined,
      }),
    [project, config, prefs],
  );

  const targetUrl = useMemo(
    () => buildVendorTargetUrl(config.platform, project, config, prefs ?? undefined),
    [config, project, prefs],
  );

  const packUrl = useMemo(() => buildRfqPackDownloadUrl(project.slug, config), [project.slug, config]);

  const handleSelectPlatform = (platform: ManufacturePlatformId) => {
    setConfig((prev) => ({ ...prev, platform }));
    setFeedback(null);
  };

  const handlePresetChange = (processLabelEn: string) => {
    const preset = PROCESS_PRESETS.find((p) => p.label_en === processLabelEn);
    setConfig((prev) => ({
      ...prev,
      process: processLabelEn,
      material: preset ? preset.materials[0] : prev.material,
      finish: preset ? preset.finishes[0] : prev.finish,
      tolerance: preset ? preset.tolerances[0] : prev.tolerance,
    }));
  };

  async function copyEnglishBrief() {
    try {
      await navigator.clipboard.writeText(englishBrief);
      setFeedback(
        lang === 'zh'
          ? '已复制 100% 纯英文工业询价单（RFQ Brief）到剪贴板。'
          : 'Copied 100% pure English RFQ Brief to clipboard.',
      );
    } catch {
      setFeedback(
        lang === 'zh'
          ? '浏览器未授予剪贴板权限，请展开下方英文询价单预览手动复制。'
          : 'Clipboard unavailable; expand the English RFQ preview below to copy manually.',
      );
      setShowBriefPreview(true);
    }
  }

  function triggerZipDownload(url: string) {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.slug}-${config.platform}-rfq-pack.zip`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function handleOrderWithMyAccount() {
    const now = new Date().toISOString();
    const reusable =
      activeOrder && activeOrder.projectSlug === project.slug && activeOrder.platform === config.platform && activeOrder.status !== 'delivered'
        ? activeOrder
        : null;

    const order: TrackedOrder = reusable
      ? {
          ...reusable,
          config: { ...config },
          targetUrl,
          updatedAt: now,
        }
      : {
          id: makeOrderId(project.slug, config.platform),
          projectSlug: project.slug,
          projectTitleZh: project.title_zh,
          projectTitleEn: project.title_en,
          platform: config.platform,
          status: 'preparing',
          config: { ...config },
          targetUrl,
          quoteUrl: '',
          quoteAmount: '',
          quoteLeadTime: config.leadTime,
          orderNotes: '',
          stepsDone: [
            prefs?.accounts[config.platform] === 'logged_in',
            false,
            false,
            false,
            false,
          ],
          createdAt: now,
          updatedAt: now,
        };

    // 1. Persist order & activate site-wide floating guide bar
    upsertTrackedOrder(order);
    setActiveOrder(order);
    setQuoteUrlInput(order.quoteUrl);
    setQuoteAmountInput(order.quoteAmount);
    setShowGuide(true);

    // 2. Broadcast handoff to Chrome Companion Extension (if installed)
    broadcastExtensionHandoff({
      orderId: order.id,
      projectSlug: project.slug,
      projectTitle: project.title_en || project.title_zh,
      platform: config.platform,
      process: config.process,
      material: config.material,
      finish: config.finish,
      tolerance: config.tolerance,
      qty: config.qty,
      leadTime: config.leadTime,
      englishRfqBrief: englishBrief,
      lang,
    });

    // 3. Copy pure English RFQ brief
    let copied = false;
    try {
      await navigator.clipboard.writeText(englishBrief);
      copied = true;
    } catch {
      copied = false;
    }

    // 4. Trigger RFQ Pack .zip download
    triggerZipDownload(packUrl);

    // 5. Open verified platform URL in a new tab
    window.open(targetUrl, '_blank', 'noopener,noreferrer');

    setFeedback(
      lang === 'zh'
        ? `已启动 ${currentPlatform.displayName} 下单流：发单包已开始下载${copied ? '、纯英文 RFQ 已复制' : ''}、5 步持续指引已开启。请在新标签页用您自己的账号核对并确认下单。`
        : `Launched ${currentPlatform.displayName} ordering flow: RFQ pack downloading${copied ? ', English RFQ copied' : ''}, and 5-step guide active. Review and confirm checkout in your own account tab.`,
    );
  }

  function toggleStep(stepIndex: number) {
    if (!activeOrder) return;
    const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...activeOrder.stepsDone] as [
      boolean,
      boolean,
      boolean,
      boolean,
      boolean,
    ];
    nextSteps[stepIndex] = !nextSteps[stepIndex];
    const doneCount = countCompletedSteps(nextSteps);
    const nextStatus =
      doneCount >= 5
        ? 'ordered'
        : doneCount >= 3
          ? 'rfq_sent'
          : doneCount >= 2
            ? 'uploaded'
            : 'preparing';
    updateTrackedOrder(activeOrder.id, { stepsDone: nextSteps, status: nextStatus });
    setActiveOrder({ ...activeOrder, stepsDone: nextSteps, status: nextStatus });
  }

  function saveInlineQuoteBack() {
    if (!activeOrder) return;
    const cleanUrl = quoteUrlInput.trim() ? sanitizeExternalHttpsUrl(quoteUrlInput) : '';
    if (quoteUrlInput.trim() && !cleanUrl) {
      setFeedback(
        lang === 'zh'
          ? '报价链接必须是合法的 https:// 地址。'
          : 'Quote URL must be a valid https:// address.',
      );
      return;
    }
    const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...activeOrder.stepsDone] as [
      boolean,
      boolean,
      boolean,
      boolean,
      boolean,
    ];
    if (cleanUrl || quoteAmountInput.trim()) nextSteps[4] = true;
    const nextStatus = activeOrder.status === 'delivered' ? 'delivered' : 'quoted';
    updateTrackedOrder(activeOrder.id, {
      quoteUrl: cleanUrl || '',
      quoteAmount: quoteAmountInput.trim().slice(0, 80),
      stepsDone: nextSteps,
      status: nextStatus,
    });
    setActiveOrder({
      ...activeOrder,
      quoteUrl: cleanUrl || '',
      quoteAmount: quoteAmountInput.trim().slice(0, 80),
      stepsDone: nextSteps,
      status: nextStatus,
    });
    setFeedback(
      lang === 'zh'
        ? '已将报价信息保存到本地追踪台，可在「制造下单中心」随时查看或导出。'
        : 'Saved quote details to your local tracker. View or export anytime in the Manufacture Hub.',
    );
  }

  const readinessBadgeClass =
    analysis.readiness === 'ready'
      ? 'border-mat/40 bg-mat/15 text-link'
      : analysis.readiness === 'partial'
        ? 'border-amber-600/35 bg-amber-500/12 text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-200'
        : 'border-line bg-page text-soft';

  const usingCustomMfgPrivate =
    config.platform === 'mfg' && Boolean(prefs?.mfgPrivateRfqUrl);

  return (
    <section
      id="order-manufacture"
      data-testid="manufacturing-workbench"
      className="mt-12 scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl">
              {lang === 'zh' ? '直接向美国制造平台下单' : 'Order Parts Directly (US Manufacturing)'}
            </h2>
            <span className="inline-flex items-center rounded-full border border-mat/40 bg-mat/12 px-2.5 py-0.5 text-xs font-semibold text-link">
              {lang === 'zh' ? '零信任 · 复用本人浏览器账号' : 'Zero-Trust · Your Own Account'}
            </span>
            {companionReady && (
              <span className="inline-flex items-center rounded-full border border-sky-600/35 bg-sky-500/12 px-2.5 py-0.5 text-xs font-semibold text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200">
                {lang === 'zh' ? 'Chrome 伴侣插件已连接' : 'Chrome Companion Ready'}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-soft">
            {lang === 'zh'
              ? '一键打包项目 CAD、BOM 与 100% 纯英文工业询价单，在您已登录的 Xometry / MFG.com / Thomasnet 浏览器会话中直接报价下单，全程不存密码与 Cookie。'
              : 'Package project CAD, BOM, and a 100% pure English RFQ brief in one click, then quote and order directly in your own signed-in Xometry, MFG.com, or Thomasnet session.'}
          </p>
        </div>
        <Link href={`/${lang}/manufacture`} className="btn-line shrink-0 text-sm">
          {lang === 'zh' ? '制造中心与伴侣插件 ↗' : 'Manufacture Hub & Companion ↗'}
        </Link>
      </div>

      {/* Bridge hint when EasyEDA / JLCPCB PCB section is also present */}
      {analysis.hasJlcpcbSection && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-mat/30 bg-mat/8 px-3.5 py-2.5 text-sm">
          <span>
            {lang === 'zh'
              ? '提示：本项目含嘉立创 EDA Pro PCB 工程——PCB/SMT 制板可直接前往上方「PCB 预览与打板」区；本工作台专用于外壳/结构件 CNC/3D 打印或美国本土 PCBA 代工询价。'
              : 'Tip: This project includes an EasyEDA Pro PCB package above for JLCPCB fab; use this workbench for enclosures, CNC/3D-printed hardware, or US turnkey PCBA sourcing.'}
          </span>
          <a href="#pcb-design" className="font-medium text-link hover:underline">
            {lang === 'zh' ? '返回 PCB 打板区 ↑' : 'Jump to PCB Fab ↑'}
          </a>
        </div>
      )}

      {/* 3-Platform Selector Cards */}
      <div className="mt-5 grid gap-3 md:grid-cols-3" role="radiogroup" aria-label={lang === 'zh' ? '选择美国制造平台' : 'Choose US manufacturing platform'}>
        {MANUFACTURE_PLATFORMS.map((pid) => {
          const spec = PLATFORMS[pid];
          const selected = config.platform === pid;
          const isRecommended = analysis.recommendedPlatform === pid;
          const compat = analysis.platformCompatibility[pid];
          const acctState: AccountReadyState = prefs?.accounts[pid] ?? 'not_registered';

          return (
            <button
              key={pid}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`platform-card-${pid}`}
              onClick={() => handleSelectPlatform(pid)}
              className={`flex flex-col rounded-lg border p-4 text-left transition-colors ${
                selected
                  ? 'border-mat bg-mat/10 ring-1 ring-mat'
                  : 'border-line bg-page/55 hover:border-mat/60'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-display text-lg font-semibold text-ink">{spec.displayName}</span>
                {isRecommended && (
                  <span className="rounded-full bg-mat px-2 py-0.5 text-[11px] font-semibold text-on-mat">
                    {lang === 'zh' ? '智能推荐' : 'Recommended'}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs font-medium text-link">
                {lang === 'zh' ? spec.role_zh : spec.role_en}
              </p>
              <p className="mt-1.5 text-xs text-soft">
                {lang === 'zh' ? compat.note_zh : compat.note_en}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70 text-[11px]">
                <span className={`inline-flex rounded-full border px-2 py-0.5 font-medium ${ACCOUNT_STATE_STYLE[acctState]}`}>
                  {ACCOUNT_STATE_LABEL[lang][acctState]}
                </span>
                <span className="text-soft">
                  ≤ {spec.maxFileSizeMb} MB
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Smart recommendation note & CAD readiness check bar */}
      <div className="mt-4 rounded-lg border border-line bg-page/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${readinessBadgeClass}`}>
              {analysis.readiness === 'ready'
                ? lang === 'zh'
                  ? 'CAD 文件已就绪'
                  : 'CAD Ready'
                : analysis.readiness === 'partial'
                  ? lang === 'zh'
                    ? '部分就绪 / 需参考源码'
                    : 'Partial / Source Advised'
                  : lang === 'zh'
                    ? '需补充 CAD 源文件'
                    : 'CAD Source Needed'}
            </span>
            <span className="text-sm font-medium text-ink">
              {lang === 'zh' ? analysis.readinessSummary_zh : analysis.readinessSummary_en}
            </span>
          </div>
          {project.github_url && (
            <a
              href={project.github_url}
              target="_blank"
              rel="nofollow ugc noopener noreferrer"
              className="text-xs font-medium text-link hover:underline"
            >
              {lang === 'zh' ? 'GitHub CAD 源码直链 ↗' : 'GitHub CAD Source ↗'}
            </a>
          )}
        </div>

        <p className="mt-2 text-xs text-soft">
          {lang === 'zh' ? analysis.recommendationReason_zh : analysis.recommendationReason_en}
        </p>

        {analysis.files.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label={lang === 'zh' ? '检测到的制造文件' : 'Detected manufacturing files'}>
            {analysis.files.map((file) => {
              const okForSelected = file.compatiblePlatforms.includes(config.platform);
              return (
                <li key={file.url}>
                  <a
                    href={file.url}
                    target={file.isLocalAsset ? undefined : '_blank'}
                    rel={file.isLocalAsset ? undefined : 'nofollow ugc noopener noreferrer'}
                    title={lang === 'zh' ? file.note_zh : file.note_en}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      file.directCadReady && okForSelected
                        ? 'border-mat/45 bg-sheet text-ink hover:border-mat'
                        : 'border-line bg-sheet/70 text-soft hover:border-mat/50'
                    }`}
                  >
                    <span className="font-mono font-semibold uppercase text-link">.{file.ext}</span>
                    <span className="max-w-[180px] truncate">{file.name}</span>
                    <span aria-hidden="true">
                      {file.directCadReady && okForSelected ? '✓' : file.previewOnly ? '⚠' : '•'}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}

        {(lang === 'zh' ? analysis.warnings_zh : analysis.warnings_en).length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-amber-800 dark:text-amber-200">
            {(lang === 'zh' ? analysis.warnings_zh : analysis.warnings_en).map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        )}
      </div>

      {/* Interactive Parameters */}
      <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        <label className="block text-sm">
          <span className="font-medium text-ink">{lang === 'zh' ? '制造工艺 (Process)' : 'Process'}</span>
          <select
            value={PROCESS_PRESETS.some((p) => p.label_en === config.process) ? config.process : matchedPreset.label_en}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="field mt-1 text-sm max-w-full"
          >
            {PROCESS_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.label_en}>
                {lang === 'zh' ? `${preset.label_zh}` : preset.label_en}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-ink">{lang === 'zh' ? '材料牌号 (Material)' : 'Material'}</span>
          <input
            type="text"
            list={`materials-${project.slug}`}
            value={config.material}
            onChange={(e) => setConfig((prev) => ({ ...prev, material: e.target.value }))}
            className="field mt-1 text-sm"
          />
          <datalist id={`materials-${project.slug}`}>
            {matchedPreset.materials.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-ink">{lang === 'zh' ? '表面处理 (Surface Finish)' : 'Surface Finish'}</span>
          <input
            type="text"
            list={`finishes-${project.slug}`}
            value={config.finish}
            onChange={(e) => setConfig((prev) => ({ ...prev, finish: e.target.value }))}
            className="field mt-1 text-sm"
          />
          <datalist id={`finishes-${project.slug}`}>
            {matchedPreset.finishes.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-ink">{lang === 'zh' ? '公差等级 (Tolerance)' : 'Tolerance'}</span>
          <input
            type="text"
            list={`tolerances-${project.slug}`}
            value={config.tolerance}
            onChange={(e) => setConfig((prev) => ({ ...prev, tolerance: e.target.value }))}
            className="field mt-1 text-sm"
          />
          <datalist id={`tolerances-${project.slug}`}>
            {matchedPreset.tolerances.map((tol) => (
              <option key={tol} value={tol} />
            ))}
          </datalist>
        </label>

        <label className="block text-sm">
          <span className="font-medium text-ink">{lang === 'zh' ? '目标数量 (Qty)' : 'Quantity'}</span>
          <input
            type="number"
            min={1}
            max={100000}
            value={config.qty}
            onChange={(e) =>
              setConfig((prev) => ({ ...prev, qty: Math.max(1, Math.min(100000, Number(e.target.value) || 1)) }))
            }
            className="field mt-1 text-sm tabular-nums"
          />
        </label>

        <label className="block text-sm">
          <span className="font-medium text-ink">{lang === 'zh' ? '期望交期 (Lead Time)' : 'Target Lead Time'}</span>
          <select
            value={config.leadTime}
            onChange={(e) => setConfig((prev) => ({ ...prev, leadTime: e.target.value }))}
            className="field mt-1 text-sm max-w-full"
          >
            {LEAD_TIME_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Platform-specific options (Thomasnet mode or MFG Private URL note) */}
      <div className="mt-3.5 grid gap-3.5 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          <span className="font-medium text-ink">
            {lang === 'zh'
              ? '额外技术要求（建议使用英文；生成询价单时自动确保 100% 纯英文）'
              : 'Additional technical notes (English; exported RFQ brief stays 100% pure English)'}
          </span>
          <textarea
            rows={2}
            value={config.notes}
            onChange={(e) => setConfig((prev) => ({ ...prev, notes: e.target.value }))}
            placeholder={
              lang === 'zh'
                ? '例如: Break all sharp edges 0.3 mm, tap M3x0.5 holes per drawing, include CoC.'
                : 'e.g. Break all sharp edges 0.3 mm, tap M3x0.5 holes per drawing, include CoC.'
            }
            className="field mt-1 text-sm"
          />
        </label>

        {config.platform === 'thomasnet' && (
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-page/55 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-ink">
              {lang === 'zh' ? 'Thomasnet 入口模式：' : 'Thomasnet Entry Mode:'}
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name={`thomas-mode-${project.slug}`}
                checked={config.thomasMode !== 'instant_quote'}
                onChange={() => setConfig((prev) => ({ ...prev, thomasMode: 'search' }))}
              />
              <span>
                {lang === 'zh'
                  ? `美国供应商目录深链（${analysis.thomasSearchQuery}）`
                  : `US Supplier Directory (${analysis.thomasSearchQuery})`}
              </span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name={`thomas-mode-${project.slug}`}
                checked={config.thomasMode === 'instant_quote'}
                onChange={() => setConfig((prev) => ({ ...prev, thomasMode: 'instant_quote' }))}
              />
              <span>{lang === 'zh' ? 'Thomasnet Instant Quote（Xometry 驱动）' : 'Thomasnet Instant Quote (Xometry)'}</span>
            </label>
          </div>
        )}

        {usingCustomMfgPrivate && (
          <div className="sm:col-span-2 rounded-lg border border-mat/35 bg-mat/10 px-3.5 py-2 text-xs text-ink">
            {lang === 'zh'
              ? `已启用您绑定的 MFG Private RFQ Intake URL：${prefs?.mfgPrivateRfqUrl}`
              : `Using your configured MFG Private RFQ Intake URL: ${prefs?.mfgPrivateRfqUrl}`}
          </div>
        )}
      </div>

      {/* Live Pure English RFQ Brief Preview Toggle */}
      <div className="mt-4 rounded-lg border border-line bg-page/50">
        <button
          type="button"
          onClick={() => setShowBriefPreview((v) => !v)}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm font-medium text-ink"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span>{lang === 'zh' ? '实时纯英文工业询价单预览（RFQ Brief）' : 'Live Pure English RFQ Brief Preview'}</span>
            <span className="rounded bg-mat/15 px-2 py-0.5 text-[11px] font-semibold text-link">
              100% English
            </span>
          </span>
          <span className="text-xs text-soft">{showBriefPreview ? '▲' : '▼'}</span>
        </button>
        {showBriefPreview && (
          <pre
            data-testid="rfq-brief-preview"
            className="max-h-64 overflow-auto border-t border-line bg-sheet p-3.5 font-mono text-xs leading-relaxed text-ink whitespace-pre-wrap"
          >
            {englishBrief}
          </pre>
        )}
      </div>

      {/* Primary Action Buttons */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid="order-with-account-btn"
          onClick={handleOrderWithMyAccount}
          className="btn-solid"
        >
          {lang === 'zh'
            ? `使用我的账号去 ${currentPlatform.displayName} 下单 ↗`
            : `Order on ${currentPlatform.displayName} with My Account ↗`}
        </button>
        <button
          type="button"
          data-testid="copy-rfq-brief-btn"
          onClick={copyEnglishBrief}
          className="btn-line"
        >
          {lang === 'zh' ? '复制纯英文询价单' : 'Copy English RFQ Brief'}
        </button>
        <a
          href={packUrl}
          download={`${project.slug}-${config.platform}-rfq-pack.zip`}
          data-testid="download-rfq-pack-btn"
          className="btn-line"
        >
          {lang === 'zh' ? '仅下载发单包 (.zip)' : 'Download RFQ Pack (.zip)'}
        </a>
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="ml-auto text-sm font-medium text-link hover:underline"
        >
          {showGuide
            ? lang === 'zh'
              ? '收起 5 步持续指引'
              : 'Hide 5-Step Guide'
            : lang === 'zh'
              ? '展开 5 步持续指引'
              : 'Show 5-Step Guide'}
        </button>
      </div>

      {feedback && (
        <p role="status" className="mt-3 rounded-md border border-mat/35 bg-mat/10 px-3.5 py-2 text-sm text-ink">
          {feedback}
        </p>
      )}

      {/* Platform quick auth/captcha hint strip */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-soft">
        <span>{lang === 'zh' ? currentPlatform.captchaNote_zh : currentPlatform.captchaNote_en}</span>
        <a
          href={currentPlatform.verifiedUrls.loginEntry}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-link hover:underline"
        >
          {lang === 'zh' ? '平台买家登录页 ↗' : 'Buyer Login ↗'}
        </a>
        <a
          href={currentPlatform.verifiedUrls.signup}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-link hover:underline"
        >
          {lang === 'zh' ? '新买家注册页 ↗' : 'Buyer Sign Up ↗'}
        </a>
        {config.platform === 'mfg' && currentPlatform.verifiedUrls.partialRfq && (
          <a
            href={currentPlatform.verifiedUrls.partialRfq}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-link hover:underline"
          >
            {lang === 'zh' ? '无 CAD 走 Partial RFQ ↗' : 'MFG Partial RFQ ↗'}
          </a>
        )}
      </div>

      {/* Inline 5-Step Continuous Guide Panel */}
      {(showGuide || activeOrder) && (
        <div
          data-testid="inline-order-guide"
          className="mt-5 rounded-lg border border-mat/40 bg-page/70 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg">
                {lang === 'zh'
                  ? `5 步持续下单指引 · ${currentPlatform.displayName}`
                  : `5-Step Continuous Order Guide · ${currentPlatform.displayName}`}
              </h3>
              <p className="text-xs text-soft">
                {activeOrder
                  ? lang === 'zh'
                    ? `已完成 ${countCompletedSteps(activeOrder.stepsDone)} / 5 步 · 跨页切换或刷新浏览器时底部持续指引条会自动保留进度。`
                    : `Completed ${countCompletedSteps(activeOrder.stepsDone)} / 5 steps · Progress stays pinned in the bottom guide bar across pages and reloads.`
                  : lang === 'zh'
                    ? '点击上方「使用我的账号去下单」即可创建持久追踪单并同步勾选进度。'
                    : 'Click "Order with My Account" above to create a persistent tracked order and save checklist progress.'}
              </p>
            </div>
            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-line min-h-9 px-3 text-xs"
            >
              {lang === 'zh' ? '重新打开目标下单页 ↗' : 'Re-open Vendor Page ↗'}
            </a>
          </div>

          <ol className="mt-3 space-y-2.5">
            {STEP_META[lang].map((step, idx) => {
              const checked = activeOrder?.stepsDone[idx] ?? false;
              return (
                <li
                  key={idx}
                  className={`rounded-md border p-3 transition-colors ${
                    checked ? 'border-mat/50 bg-mat/10' : 'border-line bg-sheet'
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!activeOrder}
                      onChange={() => toggleStep(idx)}
                      className="mt-1 size-4 accent-[var(--c-mat)]"
                    />
                    <span className="min-w-0">
                      <span className={`block text-sm font-semibold ${checked ? 'line-through text-soft' : 'text-ink'}`}>
                        {step.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-soft">{step.desc(config.platform)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>

          {activeOrder && (
            <div className="mt-4 grid gap-2.5 rounded-md border border-line bg-sheet p-3 sm:grid-cols-[1fr_160px_auto]">
              <input
                type="url"
                value={quoteUrlInput}
                onChange={(e) => setQuoteUrlInput(e.target.value)}
                placeholder={
                  lang === 'zh'
                    ? '回填平台报价链接 (https://www.xometry.com/... 或 MFG RFQ 链接)'
                    : 'Paste quote URL (https://www.xometry.com/... or MFG RFQ link)'
                }
                aria-label={lang === 'zh' ? '报价单链接' : 'Quote URL'}
                className="field py-2 text-xs"
              />
              <input
                type="text"
                value={quoteAmountInput}
                onChange={(e) => setQuoteAmountInput(e.target.value)}
                placeholder={lang === 'zh' ? '报价金额 (如 $148.50)' : 'Quote amount (e.g. $148.50)'}
                aria-label={lang === 'zh' ? '报价金额' : 'Quote amount'}
                className="field py-2 text-xs"
              />
              <button
                type="button"
                onClick={saveInlineQuoteBack}
                className="btn-solid min-h-9 px-3 text-xs"
              >
                {lang === 'zh' ? '保存报价进度' : 'Save Quote'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
