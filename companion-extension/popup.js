(() => {
  'use strict';

  const STORAGE_KEY = 'cg_active_handoff';
  const card = document.getElementById('handoff-card');
  const clearBtn = document.getElementById('clear-btn');

  const STAGE_NAMES = {
    pcb: 'PCB Fab',
    print3d: '3D Print',
    cnc_mfg: 'CNC / OEM',
    crowdfunding: 'Crowdfunding',
    retail: 'Retail / Digital',
  };

  function render(handoff) {
    if (!card) return;
    if (!handoff || !handoff.expiresAt || Date.now() > Number(handoff.expiresAt)) {
      card.innerHTML =
        '<strong>No active outlet handoff</strong><p class="muted" style="margin:4px 0 0">Launch any PCB, 3D print, CNC, crowdfunding, or retail outlet from a Creative Guild project page to start a 24-hour guided session.</p>';
      return;
    }
    const minsLeft = Math.max(1, Math.round((Number(handoff.expiresAt) - Date.now()) / 60000));
    const hrs = Math.floor(minsLeft / 60);
    const mins = minsLeft % 60;
    const done = Array.isArray(handoff.stepsDone) ? handoff.stepsDone.filter(Boolean).length : 0;
    const stageLabel = STAGE_NAMES[handoff.stage] || 'Outlet';

    card.textContent = '';
    const title = document.createElement('strong');
    title.textContent = handoff.projectTitle || handoff.projectSlug;
    const meta = document.createElement('div');
    meta.className = 'muted';
    meta.style.marginTop = '4px';
    meta.textContent = `[${stageLabel}] ${handoff.displayName || handoff.platform} · Qty ${handoff.qty || 1}`;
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
