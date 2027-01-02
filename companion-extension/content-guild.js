(() => {
  'use strict';

  const VERSION = '1.0.0';
  const STORAGE_KEY = 'cg_active_handoff';
  const HANDOFF_TTL_MS = 24 * 60 * 60 * 1000;
  const ALLOWED_PLATFORMS = new Set(['xometry', 'mfg', 'thomasnet']);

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
    const record = {
      orderId: String(payload.orderId || '').slice(0, 80),
      projectSlug: String(payload.projectSlug || '').slice(0, 100),
      projectTitle: String(payload.projectTitle || 'Creative Guild Project').slice(0, 180),
      platform: payload.platform,
      process: String(payload.process || '').slice(0, 140),
      material: String(payload.material || '').slice(0, 140),
      finish: String(payload.finish || '').slice(0, 140),
      tolerance: String(payload.tolerance || '').slice(0, 140),
      qty: Math.max(1, Math.min(100000, Number(payload.qty) || 1)),
      leadTime: String(payload.leadTime || '').slice(0, 100),
      englishRfqBrief: String(payload.englishRfqBrief || '').slice(0, 12000),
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
