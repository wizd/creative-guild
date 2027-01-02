(() => {
  'use strict';

  const STORAGE_KEY = 'cg_active_handoff';
  const HOST_ID = 'creative-guild-order-companion-host';
  const GUILD_ORIGIN = 'https://guild.vcorp.ai';

  const DOMAIN_MAP = [
    { match: /(^|\.)xometry\.com$/i, id: 'xometry', stage: 'cnc_mfg', lang: 'en', name: 'Xometry.com' },
    { match: /(^|\.)mfg\.com$/i, id: 'mfg', stage: 'cnc_mfg', lang: 'en', name: 'MFG.com' },
    { match: /(^|\.)thomasnet\.com$/i, id: 'thomasnet', stage: 'cnc_mfg', lang: 'en', name: 'Thomasnet.com' },
    { match: /(^|\.)jlc\.com$/i, id: 'jlc_cn', stage: 'pcb', lang: 'zh', name: '嘉立创 PCB/SMT' },
    { match: /(^|\.)jlcpcb\.com$/i, id: 'jlcpcb', stage: 'pcb', lang: 'en', name: 'JLCPCB' },
    { match: /(^|\.)pcbway\.com$/i, id: 'pcbway', stage: 'pcb', lang: 'en', name: 'PCBWay' },
    { match: /(^|\.)seeedstudio\.com$/i, id: 'seeed_fusion', stage: 'pcb', lang: 'en', name: 'Seeed Fusion' },
    { match: /(^|\.)oshpark\.com$/i, id: 'oshpark', stage: 'pcb', lang: 'en', name: 'OSH Park' },
    { match: /(^|\.)nextpcb\.com$/i, id: 'nextpcb', stage: 'pcb', lang: 'en', name: 'NextPCB' },
    { match: /(^|\.)aisler\.net$/i, id: 'aisler', stage: 'pcb', lang: 'en', name: 'AISLER' },
    { match: /(^|\.)elecrow\.com$/i, id: 'elecrow', stage: 'pcb', lang: 'en', name: 'Elecrow' },
    { match: /(^|\.)makerworld\.com\.cn$/i, id: 'bambu_cn', stage: 'print3d', lang: 'zh', name: '拓竹 MakerWorld 国内站' },
    { match: /(^|\.)makerworld\.com$/i, id: 'bambu_global', stage: 'print3d', lang: 'en', name: 'Bambu MakerWorld' },
    { match: /(^|\.)jlc-3dp\.cn$/i, id: 'jlc3dp_cn', stage: 'print3d', lang: 'zh', name: '嘉立创 3D 打印' },
    { match: /(^|\.)jlc3dp\.com$/i, id: 'jlc3dp_global', stage: 'print3d', lang: 'en', name: 'JLC3DP' },
    { match: /(^|\.)wenext\.cn$/i, id: 'wenext', stage: 'print3d', lang: 'zh', name: '未来工场 WeNext' },
    { match: /(^|\.)craftcloud3d\.com$/i, id: 'craftcloud', stage: 'print3d', lang: 'en', name: 'Craftcloud' },
    { match: /(^|\.)printables\.com$/i, id: 'printables', stage: 'print3d', lang: 'en', name: 'Printables' },
    { match: /(^|\.)(jlc-cnc|jlccnc)\.com$/i, id: 'jlc_cnc', stage: 'cnc_mfg', lang: 'zh', name: '嘉立创 CNC' },
    { match: /(^|\.)1688\.com$/i, id: 'alibaba_1688', stage: 'cnc_mfg', lang: 'zh', name: '1688 源头工厂' },
    { match: /(^|\.)kickstarter\.com$/i, id: 'kickstarter', stage: 'crowdfunding', lang: 'en', name: 'Kickstarter' },
    { match: /(^|\.)indiegogo\.com$/i, id: 'indiegogo', stage: 'crowdfunding', lang: 'en', name: 'Indiegogo' },
    { match: /(^|\.)crowdsupply\.com$/i, id: 'crowdsupply', stage: 'crowdfunding', lang: 'en', name: 'Crowd Supply' },
    { match: /(^|\.)backerkit\.com$/i, id: 'backerkit', stage: 'crowdfunding', lang: 'en', name: 'BackerKit' },
    { match: /(^|\.)modian\.com$/i, id: 'modian', stage: 'crowdfunding', lang: 'zh', name: '摩点众筹' },
    { match: /(^|\.)xiaomiyoupin\.com$/i, id: 'xiaomiyoupin', stage: 'crowdfunding', lang: 'zh', name: '小米有品众筹' },
    { match: /(^|\.)makuake\.com$/i, id: 'makuake', stage: 'crowdfunding', lang: 'en', name: 'Makuake' },
    { match: /(^|\.)taobao\.com$/i, id: 'taobao', stage: 'retail', lang: 'zh', name: '淘宝 / 天猫' },
    { match: /(^|\.)jd\.com$/i, id: 'jd', stage: 'retail', lang: 'zh', name: '京东' },
    { match: /(^|\.)pinduoduo\.com$/i, id: 'pinduoduo', stage: 'retail', lang: 'zh', name: '拼多多' },
    { match: /(^|\.)xiaohongshu\.com$/i, id: 'xiaohongshu', stage: 'retail', lang: 'zh', name: '小红书店铺' },
    { match: /(^|\.)jinritemai\.com$/i, id: 'douyin_shop', stage: 'retail', lang: 'zh', name: '抖音小店' },
    { match: /(^|\.)amazon\.com$/i, id: 'amazon', stage: 'retail', lang: 'en', name: 'Amazon Seller' },
    { match: /(^|\.)walmart\.com$/i, id: 'walmart', stage: 'retail', lang: 'en', name: 'Walmart Marketplace' },
    { match: /(^|\.)etsy\.com$/i, id: 'etsy', stage: 'retail', lang: 'en', name: 'Etsy' },
    { match: /(^|\.)shopify\.com$/i, id: 'shopify', stage: 'retail', lang: 'en', name: 'Shopify' },
    { match: /(^|\.)tindie\.com$/i, id: 'tindie', stage: 'retail', lang: 'en', name: 'Tindie' },
    { match: /(^|\.)lectronz\.com$/i, id: 'lectronz', stage: 'retail', lang: 'en', name: 'Lectronz' },
    { match: /(^|\.)cults3d\.com$/i, id: 'cults3d', stage: 'retail', lang: 'en', name: 'Cults3D' },
    { match: /(^|\.)creem\.io$/i, id: 'creem', stage: 'retail', lang: 'en', name: 'Creem' },
  ];

  const STAGE_BADGES = {
    pcb: { zh: 'PCB打板', en: 'PCB Fab' },
    print3d: { zh: '3D打印', en: '3D Print' },
    cnc_mfg: { zh: 'CNC制造', en: 'CNC / OEM' },
    crowdfunding: { zh: '项目众筹', en: 'Crowdfunding' },
    retail: { zh: '电商上架', en: 'Retail / Digital' },
  };

  function detectSite(hostname) {
    const h = hostname.toLowerCase();
    for (const item of DOMAIN_MAP) {
      if (item.match.test(h)) return item;
    }
    return null;
  }

  const currentSite = detectSite(window.location.hostname);
  if (!currentSite) return;

  const DEFAULT_SELECTORS = {
    title:
      'input[name*="title" i], input[name*="name" i], input[name*="subject" i], input[name*="project" i], input[placeholder*="title" i], input[placeholder*="part" i], input[placeholder*="标题" i]',
    qty: 'input[type="number"][name*="qty" i], input[name*="quantity" i], input[aria-label*="quantity" i], input[type="number"]',
    notes:
      'textarea[name*="desc" i], textarea[name*="note" i], textarea[name*="spec" i], textarea[name*="message" i], textarea[name*="detail" i], textarea',
    upload: 'input[type="file"]',
    dropzone: '[class*="dropzone" i], [class*="upload" i]',
  };

  const DEFAULT_STEPS_EN = [
    '1. Confirm your own account is signed in',
    '2. Extract the Guild pack & upload required files/media',
    '3. Fill title, specs & generated brief',
    '4. Review DFM, pricing, compliance & fees',
    '5. Confirm checkout/publish manually & log URL back',
  ];

  const DEFAULT_STEPS_ZH = [
    '1. 确认浏览器已登录您本人平台账号',
    '2. 解压创客公会发单/上架包并上传文件或主图',
    '3. 填入标题、参数与自动生成的规格/详情文案',
    '4. 核对审单/报价/认证与运费明细',
    '5. 本人手动确认提交或上架，并一键回传链接',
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
    if (name.includes('captcha') || id.includes('captcha') || name.includes('password') || name.includes('token') || name.includes('secret')) {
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
      for (const node of nodes) {
        if (isSafeEditableInput(node)) return node;
      }
    } catch {
      // Ignore invalid selector edge cases.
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

  function highlightUploadZone() {
    let target = null;
    const fileInput = document.querySelector(DEFAULT_SELECTORS.upload);
    if (fileInput instanceof HTMLElement) {
      target = isVisibleElement(fileInput) ? fileInput : fileInput.parentElement;
    }
    if (!target) {
      target = document.querySelector(DEFAULT_SELECTORS.dropzone);
    }
    if (!target || !(target instanceof HTMLElement)) return false;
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

    const stepsDone =
      Array.isArray(handoff.stepsDone) && handoff.stepsDone.length === 5
        ? [...handoff.stepsDone]
        : [false, false, false, false, false];
    let collapsed = false;

    const stage = handoff.stage || currentSite.stage;
    const uiLang = handoff.lang === 'en' ? 'en' : 'zh';
    const briefText = handoff.outletBrief || handoff.englishRfqBrief || '';
    const briefLang = handoff.briefLang || currentSite.lang;
    const stageLabel = (STAGE_BADGES[stage] && STAGE_BADGES[stage][uiLang]) || stage;
    const stepLabels =
      Array.isArray(handoff.steps) && handoff.steps.length === 5
        ? handoff.steps
        : uiLang === 'zh'
          ? DEFAULT_STEPS_ZH
          : DEFAULT_STEPS_EN;

    function buildHtml() {
      const doneCount = stepsDone.filter(Boolean).length;
      const pill = `${stageLabel} · ${doneCount}/5`;
      return `
        <style>
          .card { width: 344px; max-width: calc(100vw - 24px); background: #0f241e; color: #e5eeea; border: 1px solid #2d6253; border-radius: 12px; box-shadow: 0 14px 36px rgba(0,0,0,0.42); font-size: 12.5px; line-height: 1.45; overflow: hidden; }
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
          .steps { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 5px; max-height: 180px; overflow-y: auto; }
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
              <span class="title">Creative Guild v2</span>
              <span class="pill">${pill}</span>
            </div>
            <div class="head-btns">
              <button class="icon-btn" id="cg-toggle" type="button">${collapsed ? (uiLang === 'zh' ? '展开' : 'Expand') : uiLang === 'zh' ? '收起' : 'Min'}</button>
              <button class="icon-btn" id="cg-close" type="button" aria-label="Close">&times;</button>
            </div>
          </div>
          <div class="body">
            <p class="proj" id="cg-proj-title"></p>
            <p class="meta" id="cg-proj-meta"></p>
            <div class="trust">${
              uiLang === 'zh'
                ? '零信任声明：仅复用您本人当前浏览器登录态，绝不读密码/Cookie，绝不绕过验证码，绝不代点最终提交或付款。'
                : 'Zero-Trust: Uses your own signed-in session. Never reads passwords/cookies, never bypasses CAPTCHA, and never auto-clicks Submit/Checkout/Publish.'
            }</div>
            <ul class="steps" id="cg-steps"></ul>
            <div class="actions">
              <button class="btn btn-primary" id="cg-fill" type="button">${uiLang === 'zh' ? '一键预填可见标题/描述/数量' : 'Fill Visible Fields'}</button>
              <button class="btn" id="cg-highlight" type="button">${uiLang === 'zh' ? '高亮文件上传区' : 'Highlight Upload'}</button>
              <button class="btn" id="cg-copy" type="button">${briefLang === 'zh' ? '复制纯中文规格/文案' : 'Copy Pure English Brief'}</button>
              <button class="btn" id="cg-log" type="button" style="grid-column: span 2;">${uiLang === 'zh' ? '记录进度返回创客公会 ↗' : 'Log Progress Back to Guild ↗'}</button>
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
      const stepsEl = shadow.getElementById('cg-steps');
      const statusEl = shadow.getElementById('cg-status');
      if (titleEl) titleEl.textContent = handoff.projectTitle || handoff.projectSlug;
      if (metaEl) metaEl.textContent = `${currentSite.name} · ${stageLabel} · Qty ${handoff.qty || 1}`;

      if (stepsEl) {
        stepLabels.forEach((label, idx) => {
          const li = document.createElement('li');
          const lbl = document.createElement('label');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = Boolean(stepsDone[idx]);
          cb.addEventListener('change', () => {
            stepsDone[idx] = cb.checked;
            chrome.storage.local.set({ [STORAGE_KEY]: { ...handoff, stepsDone } });
            mount();
          });
          const span = document.createElement('span');
          span.textContent = label;
          lbl.append(cb, span);
          li.append(lbl);
          stepsEl.append(li);
        });
      }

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

      shadow.getElementById('cg-fill')?.addEventListener('click', async () => {
        let filled = 0;
        const titleInput = firstSafeMatch(DEFAULT_SELECTORS.title);
        if (titleInput) {
          setControlledValue(titleInput, handoff.projectTitle || handoff.projectSlug);
          filled++;
        }
        const qtyInput = firstSafeMatch(DEFAULT_SELECTORS.qty);
        if (qtyInput) {
          setControlledValue(qtyInput, String(handoff.qty || 1));
          filled++;
        }
        const notesInput = firstSafeMatch(DEFAULT_SELECTORS.notes);
        if (notesInput && briefText) {
          setControlledValue(notesInput, briefText);
          filled++;
        }
        const copied = briefText ? await copyToClipboard(briefText) : false;
        if (filled > 0) {
          setStatus(
            uiLang === 'zh'
              ? `已安全预填 ${filled} 个可见输入框${copied ? '，并同步复制完整文案到剪贴板。' : '。'}`
              : `Filled ${filled} visible field(s)${copied ? ' + copied brief to clipboard.' : '.'}`,
          );
        } else {
          setStatus(
            uiLang === 'zh'
              ? copied
                ? '当前页暂未发现可见文本输入框（请先进入下单/发布表单），完整文案已复制到剪贴板。'
                : '当前页暂未发现可见文本输入框，请先打开对应表单。'
              : copied
                ? 'No visible text inputs yet. Full brief copied to clipboard!'
                : 'No visible text inputs yet. Open the order or listing form first.',
          );
        }
      });

      shadow.getElementById('cg-highlight')?.addEventListener('click', () => {
        const ok = highlightUploadZone();
        setStatus(
          ok
            ? uiLang === 'zh'
              ? '已用绿色高亮文件上传区，请拖入解压后的对应文件。'
              : 'Highlighted upload area in green. Drop your extracted files there.'
            : uiLang === 'zh'
              ? '暂未检测到上传框（请等待页面加载或先登录）。'
              : 'Upload zone not found yet (wait for page hydration or sign in first).',
        );
      });

      shadow.getElementById('cg-copy')?.addEventListener('click', async () => {
        const copied = briefText ? await copyToClipboard(briefText) : false;
        setStatus(
          copied
            ? uiLang === 'zh'
              ? '已复制对应单语规格/上架文案。'
              : 'Copied single-language specification brief.'
            : uiLang === 'zh'
              ? '剪贴板受限，请回到创客公会页面复制。'
              : 'Clipboard blocked; copy from Creative Guild tab.',
        );
      });

      shadow.getElementById('cg-log')?.addEventListener('click', () => {
        const url = `${GUILD_ORIGIN}/${uiLang}/manufacture?log_order=${encodeURIComponent(handoff.orderId || '')}&quote_url=${encodeURIComponent(window.location.href)}`;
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
