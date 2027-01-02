(() => {
  'use strict';

  const VERSION = '2.0.0';
  const STORAGE_KEY = 'cg_active_handoff';
  const HANDOFF_TTL_MS = 24 * 60 * 60 * 1000;
  const ALLOWED_PLATFORMS = new Set([
    'jlc_cn',
    'jlcpcb',
    'pcbway',
    'seeed_fusion',
    'oshpark',
    'nextpcb',
    'aisler',
    'elecrow',
    'bambu_cn',
    'bambu_global',
    'jlc3dp_cn',
    'jlc3dp_global',
    'wenext',
    'craftcloud',
    'pcbway_3d',
    'printables',
    'xometry',
    'mfg',
    'thomasnet',
    'jlc_cnc',
    'alibaba_1688',
    'kickstarter',
    'indiegogo',
    'crowdsupply',
    'backerkit',
    'modian',
    'xiaomiyoupin',
    'makuake',
    'taobao',
    'jd',
    'pinduoduo',
    'xiaohongshu',
    'douyin_shop',
    'amazon',
    'walmart',
    'etsy',
    'shopify',
    'tindie',
    'lectronz',
    'cults3d',
    'creem',
  ]);
  const ALLOWED_STAGES = new Set(['pcb', 'print3d', 'cnc_mfg', 'crowdfunding', 'retail']);

  if (window.location.protocol !== 'https:' || window.location.hostname !== 'guild.vcorp.ai') {
    return;
  }

  function announceReady() {
    window.postMessage(
      {
        type: 'CREATIVE_GUILD_COMPANION_READY',
        version: VERSION,
      },
      window.location.origin,
    );
  }

  announceReady();

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'CREATIVE_GUILD_COMPANION_PING') {
      announceReady();
      return;
    }

    if (msg.type !== 'CREATIVE_GUILD_RFQ_HANDOFF') return;
    const payload = msg.payload;
    if (!payload || typeof payload !== 'object') return;
    if (!ALLOWED_PLATFORMS.has(payload.platform)) return;

    const now = Date.now();
    const brief = String(payload.outletBrief || payload.englishRfqBrief || '').slice(0, 16000);
    const steps = Array.isArray(payload.steps) && payload.steps.length === 5
      ? payload.steps.map((s) => String(s || '').slice(0, 260))
      : null;

    const record = {
      orderId: String(payload.orderId || '').slice(0, 80),
      projectSlug: String(payload.projectSlug || '').slice(0, 100),
      projectTitle: String(payload.projectTitle || 'Creative Guild Project').slice(0, 180),
      platform: payload.platform,
      stage: ALLOWED_STAGES.has(payload.stage) ? payload.stage : 'cnc_mfg',
      displayName: String(payload.displayName || payload.platform).slice(0, 80),
      briefLang: payload.briefLang === 'zh' ? 'zh' : 'en',
      process: String(payload.process || '').slice(0, 140),
      material: String(payload.material || '').slice(0, 140),
      finish: String(payload.finish || '').slice(0, 140),
      tolerance: String(payload.tolerance || '').slice(0, 140),
      qty: Math.max(1, Math.min(100000, Number(payload.qty) || 1)),
      leadTime: String(payload.leadTime || '').slice(0, 100),
      englishRfqBrief: String(payload.englishRfqBrief || brief).slice(0, 16000),
      outletBrief: brief,
      steps,
      lang: payload.lang === 'en' ? 'en' : 'zh',
      stepsDone: [false, false, false, false, false],
      createdAt: now,
      expiresAt: now + HANDOFF_TTL_MS,
    };

    chrome.storage.local.set({ [STORAGE_KEY]: record }, () => {
      window.postMessage(
        {
          type: 'CREATIVE_GUILD_RFQ_HANDOFF_ACK',
          orderId: record.orderId,
          version: VERSION,
        },
        window.location.origin,
      );
    });
  });
})();
