(() => {
  'use strict';

  const STORAGE_KEY = 'cg_active_handoff';
  const HOST_ID = 'creative-guild-order-companion-host';
  const GUILD_ORIGIN = 'https://guild.vcorp.ai';

  function detectPlatform(hostname) {
    const h = hostname.toLowerCase();
    if (h === 'xometry.com' || h.endsWith('.xometry.com')) return 'xometry';
    if (h === 'mfg.com' || h.endsWith('.mfg.com')) return 'mfg';
    if (h === 'thomasnet.com' || h.endsWith('.thomasnet.com')) return 'thomasnet';
    return null;
  }

  const currentPlatform = detectPlatform(window.location.hostname);
  if (!currentPlatform) return;

  // Verified + fallback DOM hints from upstream real-browser spec (20270102-e38709be).
  // Never touches password inputs, CAPTCHA fields (g-recaptcha-response), or submit/checkout buttons.
  const SELECTORS = {
    xometry: {
      title: 'input[name*="name" i], input[placeholder*="part" i], input[aria-label*="part" i]',
      qty: 'input[type="number"][name*="qty" i], input[name*="quantity" i], input[aria-label*="quantity" i]',
      notes: 'textarea[name*="note" i], textarea[placeholder*="note" i], textarea',
      upload: 'input[type="file"]',
      dropzone: '[class*="dropzone" i], [class*="upload" i]',
      tip: 'Xometry: Wait 3-8s for quoting SPA hydration. Drag extracted STEP/STL/3MF (<=150 MB); put 2D PDF drawings in Notes/Drawing.',
    },
    mfg: {
      title: 'input[name*="title" i], input[name*="rfq" i], input[placeholder*="title" i], input[placeholder*="part" i]',
      qty: 'input[name*="qty" i], input[name*="quantity" i], input[type="number"]',
      notes: 'textarea[name*="desc" i], textarea[name*="note" i], textarea[name*="spec" i], textarea',
      upload: 'input[type="file"]',
      dropzone: '[class*="dropzone" i], [class*="upload" i]',
      tip: 'MFG.com: Ensure you signed into a Buyer account ("I\'m a Buyer"). Complete any reCAPTCHA and Submit RFQ manually.',
    },
    thomasnet: {
      title: 'input[name*="subject" i], input[name*="project" i], input[name*="title" i]',
      qty: 'input[name*="qty" i], input[name*="quantity" i], input[type="number"]',
      notes: 'textarea[name*="message" i], textarea[name*="desc" i], textarea[name*="details" i], textarea',
      upload: 'input[type="file"]',
      dropzone: '[class*="dropzone" i], [class*="upload" i]',
      tip: 'Thomasnet: Complete any DataDome check manually. Paste the pure English RFQ into shortlisted supplier forms and submit manually.',
    },
  };

  const STEPS = [
    '1. Confirm your own buyer account is signed in',
    '2. Extract ZIP & upload single CAD file(s)',
    '3. Fill process, material, qty & English RFQ notes',
    '4. Review DFM warnings, tolerances & pricing tiers',
    '5. Confirm checkout/submit manually & log quote back',
  ];

  function isVisibleElement(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isSafeEditableInput(el) {
    if (!isVisibleElement(el)) return false;
    if (el.disabled || el.readOnly) return false;
    const name = (el.getAttribute('name') || '').toLowerCase();
    const id = (el.id || '').toLowerCase();
    if (name.includes('captcha') || id.includes('captcha') || name.includes('password') || name.includes('token')) {
      return false;
    }
    if (el instanceof HTMLInputElement) {
      const t = (el.type || 'text').toLowerCase();
      if (['password', 'hidden', 'file', 'submit', 'button', 'checkbox', 'radio', 'email', 'tel'].includes(t)) {
        return false;
      }
      return true;
    }
    return el instanceof HTMLTextAreaElement;
  }

  function setControlledValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function firstSafeMatch(selector) {
    try {
      const nodes = document.querySelectorAll(selector);
      for (const el of nodes) {
        if (isSafeEditableInput(el)) return el;
      }
    } catch {
      return null;
    }
    return null;
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  function highlightUploadZone(platform) {
    const cfg = SELECTORS[platform];
    let target = null;
    const fileInput = document.querySelector(cfg.upload);
    if (fileInput) {
      target = isVisibleElement(fileInput)
        ? fileInput
        : fileInput.closest('label, button, [role="button"], form, section, div') || fileInput.parentElement;
    }
    if (!target) {
      const buttons = Array.from(document.querySelectorAll('button, [role="button"], a'));
      target = buttons.find((b) => isVisibleElement(b) && /upload\s*(3d|cad|file)/i.test(b.textContent || '')) || null;
    }
    if (!target) {
      target = document.querySelector(cfg.dropzone);
    }
    if (!target || !(target instanceof HTMLElement)) {
      return false;
    }
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const prevOutline = target.style.outline;
    const prevOffset = target.style.outlineOffset;
    target.style.outline = '3px solid #10b981';
    target.style.outlineOffset = '4px';
    setTimeout(() => {
      target.style.outline = prevOutline;
      target.style.outlineOffset = prevOffset;
    }, 6000);
    return true;
  }

  function renderWidget(handoff) {
    if (document.getElementById(HOST_ID)) return;
    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483640;font-family:system-ui,-apple-system,sans-serif;';
    const shadow = host.attachShadow({ mode: 'open' });

    const stepsDone = Array.isArray(handoff.stepsDone) && handoff.stepsDone.length === 5
      ? [...handoff.stepsDone]
      : [false, false, false, false, false];
    let collapsed = false;
    const cfg = SELECTORS[currentPlatform];

    function buildHtml() {
      const doneCount = stepsDone.filter(Boolean).length;
      const pill = `${handoff.platform.toUpperCase()} · ${doneCount}/5`;
      return `
        <style>
          .card { width: 336px; max-width: calc(100vw - 24px); background: #0f241e; color: #e5eeea; border: 1px solid #2d6253; border-radius: 12px; box-shadow: 0 14px 36px rgba(0,0,0,0.42); font-size: 12.5px; line-height: 1.45; overflow: hidden; }
          .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; background: #0b1a16; border-bottom: 1px solid #22473c; }
          .title { font-weight: 700; font-size: 13px; color: #6fd4b5; }
          .pill { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: #183d33; color: #a7f3d0; }
          .head-btns { display: flex; gap: 4px; }
          .icon-btn { background: transparent; border: 1px solid #2b5448; color: #c7dad3; border-radius: 6px; padding: 2px 7px; cursor: pointer; font-size: 12px; }
          .icon-btn:hover { border-color: #54c7a5; color: #fff; }
          .body { padding: 11px 12px; display: ${collapsed ? 'none' : 'block'}; }
          .proj { font-weight: 600; font-size: 13px; margin: 0 0 4px; word-break: break-word; }
          .meta { color: #9ab0a7; font-size: 11.5px; margin: 0 0 8px; }
          .trust { background: #133129; border: 1px solid #265b4c; border-radius: 8px; padding: 6px 8px; font-size: 11px; color: #b7ded0; margin-bottom: 8px; }
          .tip { font-size: 11px; color: #d6e4df; margin: 0 0 8px; }
          .steps { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 5px; }
          .steps label { display: flex; align-items: flex-start; gap: 6px; cursor: pointer; font-size: 11.5px; }
          .steps input { margin-top: 2px; accent-color: #54c7a5; }
          .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
          .btn { padding: 7px 8px; border-radius: 7px; border: 1px solid #2e6555; background: #15362d; color: #e5eeea; font-weight: 600; font-size: 11.5px; cursor: pointer; text-align: center; }
          .btn:hover { border-color: #54c7a5; }
          .btn-primary { grid-column: span 2; background: #54c7a5; color: #06211a; border-color: #54c7a5; }
          .btn-primary:hover { background: #6fd4b5; }
          .status { margin-top: 8px; font-size: 11px; color: #86efac; min-height: 15px; }
        </style>
        <div class="card">
          <div class="head">
            <div>
              <span class="title">Creative Guild Companion</span>
              <span class="pill">${pill}</span>
            </div>
            <div class="head-btns">
              <button class="icon-btn" id="cg-toggle" type="button">${collapsed ? 'Expand' : 'Min'}</button>
              <button class="icon-btn" id="cg-close" type="button" aria-label="Close">&times;</button>
            </div>
          </div>
          <div class="body">
            <p class="proj" id="cg-proj-title"></p>
            <p class="meta" id="cg-proj-meta"></p>
            <div class="trust">Zero-Trust: Uses your own signed-in session. Never reads passwords/cookies, never bypasses CAPTCHA, and never auto-clicks Submit/Checkout.</div>
            <p class="tip" id="cg-platform-tip"></p>
            <ul class="steps">
              ${STEPS.map(
                (label, idx) =>
                  `<li><label><input type="checkbox" data-step="${idx}" ${stepsDone[idx] ? 'checked' : ''}/><span>${label}</span></label></li>`,
              ).join('')}
            </ul>
            <div class="actions">
              <button class="btn btn-primary" id="cg-fill" type="button">Fill Visible RFQ Fields</button>
              <button class="btn" id="cg-highlight" type="button">Highlight Upload Zone</button>
              <button class="btn" id="cg-copy" type="button">Copy English RFQ</button>
              <button class="btn" id="cg-log" type="button" style="grid-column: span 2;">Log Quote Back to Guild</button>
            </div>
            <div class="status" id="cg-status"></div>
          </div>
        </div>
      `;
    }

    function mount() {
      shadow.innerHTML = buildHtml();
      const titleEl = shadow.getElementById('cg-proj-title');
      const metaEl = shadow.getElementById('cg-proj-meta');
      const tipEl = shadow.getElementById('cg-platform-tip');
      const statusEl = shadow.getElementById('cg-status');
      if (titleEl) titleEl.textContent = handoff.projectTitle;
      if (metaEl) metaEl.textContent = `${handoff.process} · ${handoff.material} · Qty ${handoff.qty}`;
      if (tipEl) tipEl.textContent = cfg.tip;

      const setStatus = (msg) => {
        if (statusEl) statusEl.textContent = msg;
      };

      shadow.getElementById('cg-toggle')?.addEventListener('click', () => {
        collapsed = !collapsed;
        mount();
      });
      shadow.getElementById('cg-close')?.addEventListener('click', () => {
        host.remove();
      });

      shadow.querySelectorAll('input[data-step]').forEach((cb) => {
        cb.addEventListener('change', (ev) => {
          const idx = Number(ev.target.getAttribute('data-step'));
          stepsDone[idx] = Boolean(ev.target.checked);
          chrome.storage.local.set({ [STORAGE_KEY]: { ...handoff, stepsDone } });
          mount();
        });
      });

      shadow.getElementById('cg-fill')?.addEventListener('click', async () => {
        let filled = 0;
        const titleInput = firstSafeMatch(cfg.title);
        if (titleInput) {
          setControlledValue(titleInput, `${handoff.projectTitle} (${handoff.process})`);
          filled++;
        }
        const qtyInput = firstSafeMatch(cfg.qty);
        if (qtyInput) {
          setControlledValue(qtyInput, String(handoff.qty));
          filled++;
        }
        const notesInput = firstSafeMatch(cfg.notes);
        if (notesInput) {
          setControlledValue(notesInput, handoff.englishRfqBrief);
          filled++;
        }
        const copied = await copyToClipboard(handoff.englishRfqBrief);
        if (filled > 0) {
          setStatus(`Filled ${filled} visible field(s)${copied ? ' + copied English RFQ to clipboard.' : '.'}`);
        } else {
          setStatus(
            copied
              ? 'No visible RFQ text fields yet (upload CAD or open RFQ form first). English RFQ copied to clipboard!'
              : 'No visible RFQ text fields yet. Upload CAD or open the RFQ form first.',
          );
        }
      });

      shadow.getElementById('cg-highlight')?.addEventListener('click', () => {
        const ok = highlightUploadZone(currentPlatform);
        setStatus(
          ok
            ? 'Highlighted upload area in green. Drag your extracted CAD files there.'
            : 'Upload zone not found yet (wait for SPA hydration or sign in first).',
        );
      });

      shadow.getElementById('cg-copy')?.addEventListener('click', async () => {
        const copied = await copyToClipboard(handoff.englishRfqBrief);
        setStatus(copied ? 'Copied 100% pure English RFQ brief.' : 'Clipboard blocked by browser; copy from Guild tab.');
      });

      shadow.getElementById('cg-log')?.addEventListener('click', () => {
        const lang = handoff.lang === 'en' ? 'en' : 'zh';
        const url = `${GUILD_ORIGIN}/${lang}/manufacture?log_order=${encodeURIComponent(handoff.orderId)}&quote_url=${encodeURIComponent(window.location.href)}`;
        window.open(url, '_blank', 'noopener,noreferrer');
      });
    }

    mount();
    document.documentElement.appendChild(host);
  }

  chrome.storage.local.get(STORAGE_KEY, (data) => {
    const handoff = data?.[STORAGE_KEY];
    if (!handoff || typeof handoff !== 'object') return;
    if (!handoff.expiresAt || Date.now() > Number(handoff.expiresAt)) return;
    renderWidget(handoff);
  });
})();
