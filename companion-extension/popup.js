(() => {
  'use strict';

  const STORAGE_KEY = 'cg_active_handoff';
  const card = document.getElementById('handoff-card');
  const clearBtn = document.getElementById('clear-btn');

  function render(handoff) {
    if (!card) return;
    if (!handoff || !handoff.expiresAt || Date.now() > Number(handoff.expiresAt)) {
      card.innerHTML =
        '<strong>No active RFQ handoff</strong><p class="muted" style="margin:4px 0 0">Click "Order with My Account" on any Creative Guild project page to start a 24-hour guided ordering session.</p>';
      return;
    }
    const minsLeft = Math.max(1, Math.round((Number(handoff.expiresAt) - Date.now()) / 60000));
    const hrs = Math.floor(minsLeft / 60);
    const mins = minsLeft % 60;
    const done = Array.isArray(handoff.stepsDone) ? handoff.stepsDone.filter(Boolean).length : 0;

    card.textContent = '';
    const title = document.createElement('strong');
    title.textContent = handoff.projectTitle || handoff.projectSlug;
    const meta = document.createElement('div');
    meta.className = 'muted';
    meta.style.marginTop = '4px';
    meta.textContent = `${String(handoff.platform || '').toUpperCase()} · ${handoff.process} · Qty ${handoff.qty}`;
    const progress = document.createElement('div');
    progress.className = 'muted';
    progress.style.marginTop = '4px';
    progress.textContent = `Checklist: ${done}/5 · Expires in ${hrs}h ${mins}m`;
    card.append(title, meta, progress);
  }

  chrome.storage.local.get(STORAGE_KEY, (data) => render(data?.[STORAGE_KEY]));

  clearBtn?.addEventListener('click', () => {
    chrome.storage.local.remove(STORAGE_KEY, () => render(null));
  });
})();
