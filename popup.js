// ─────────────────────────────────────────────────────────────
//  FocusGuard — Popup Script v3.3
//
//  Real-time fix: popup reads chrome.storage.local every 1s
//  directly — no message passing (unreliable popup↔background).
//  Background writes usage every tick → popup reads it → instant.
// ─────────────────────────────────────────────────────────────

// ── Formatters ───────────────────────────────────────────────

function msToHM(ms) {
  if (!ms || ms < 1000) return "0m";
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function msToCountdown(ms) {
  if (ms <= 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = n => String(n).padStart(2, '0');
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function getProgressColor(pct) {
  if (pct >= 1)    return "var(--accent)";
  if (pct >= 0.75) return "var(--yellow)";
  return "var(--green)";
}

function getCountdownColor(pct) {
  if (pct >= 0.9)  return "var(--accent)";
  if (pct >= 0.75) return "var(--yellow)";
  return "var(--green)";
}

function getBadge(key, usage, limits, blocked) {
  if (blocked[key])        return `<span class="badge badge-blocked">Blocked</span>`;
  if (!limits[key])        return `<span class="badge badge-none">No limit</span>`;
  const pct = (usage[key] || 0) / limits[key];
  if (pct >= 0.75)         return `<span class="badge badge-warn">⚠ ${Math.round(pct*100)}%</span>`;
  if ((usage[key]||0) > 0) return `<span class="badge badge-active">Active</span>`;
  return `<span class="badge badge-set">Set</span>`;
}

// ── Live storage poll ─────────────────────────────────────────
// Reads usage+blocked+limits from storage every 1s.
// Updates only the countdown/progress/used elements in-place.
// No full re-render → no flicker, no scroll reset.

function readStorage(keys) {
  return new Promise(resolve => chrome.storage.local.get(keys, resolve));
}

async function liveStorageTick() {
  // Only run if the DOM is rendered (site-list has children)
  if (!document.getElementById('site-list')?.children.length) return;

  const data = await readStorage(['usage', 'blocked', 'limits']);
  const usage   = data.usage   || {};
  const blocked = data.blocked || {};
  const limits  = data.limits  || {};

  // Update summary
  const totalMs = Object.values(usage).reduce((a, b) => a + b, 0);
  const totalEl = document.getElementById('total-time');
  if (totalEl) totalEl.textContent = msToHM(totalMs);

  const blockedCount = Object.values(blocked).filter(Boolean).length;
  const blockedEl = document.getElementById('sites-blocked');
  if (blockedEl) blockedEl.textContent = blockedCount;

  // Per-site updates
  for (const key of Object.keys(limits)) {
    const limit = limits[key];
    if (!limit) continue;

    const used  = usage[key] || 0;
    const isBlk = !!blocked[key];
    const pct   = Math.min(used / limit, 1);

    // Remaining countdown
    const remEl = document.getElementById(`remaining-${key}`);
    if (remEl) {
      if (isBlk) {
        remEl.textContent = "BLOCKED";
        remEl.style.color = "var(--accent)";
      } else {
        remEl.textContent = msToCountdown(Math.max(0, limit - used));
        remEl.style.color = getCountdownColor(pct);
      }
    }

    // Progress bar
    const barEl = document.getElementById(`progbar-${key}`);
    if (barEl) {
      barEl.style.width = `${pct * 100}%`;
      barEl.style.background = getProgressColor(pct);
    }

    // Used label
    const usedEl = document.getElementById(`usedlbl-${key}`);
    if (usedEl) usedEl.textContent = msToHM(used);
  }
}

// ── Spinner state ─────────────────────────────────────────────

const spinnerState = {};

function initSpinner(key, limitMs) {
  if (spinnerState[key]) return;
  const totalMin = limitMs ? Math.floor(limitMs / 60000) : 0;
  spinnerState[key] = { hours: Math.floor(totalMin / 60), minutes: totalMin % 60 };
}

function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }

function renderSpinnerVal(key) {
  const hEl = document.getElementById(`spin-h-${key}`);
  const mEl = document.getElementById(`spin-m-${key}`);
  if (hEl) hEl.textContent = String(spinnerState[key].hours).padStart(2, '0');
  if (mEl) mEl.textContent = String(spinnerState[key].minutes).padStart(2, '0');
}

// ── Full render ───────────────────────────────────────────────

const SITES_FALLBACK = {
  facebook:  { label: "Facebook",    color: "#1877F2" },
  instagram: { label: "Instagram",   color: "#E1306C" },
  twitter:   { label: "Twitter / X", color: "#1DA1F2" },
  tiktok:    { label: "TikTok",      color: "#69C9D0" },
  youtube:   { label: "YouTube",     color: "#FF0000" },
  reddit:    { label: "Reddit",      color: "#FF4500" }
};

let _cachedSites = null;

function doRender(state) {
  const { sites, usage, limits, blocked, streaks, totalAllTime } = state;
  _cachedSites = sites;

  // Summary
  const totalMs = Object.values(usage).reduce((a, b) => a + b, 0);
  document.getElementById('total-time').textContent    = msToHM(totalMs);
  document.getElementById('sites-tracked').textContent = Object.keys(limits).length;
  document.getElementById('sites-blocked').textContent = Object.values(blocked).filter(Boolean).length;

  const list = document.getElementById('site-list');
  const scrollTop = list.scrollTop;
  list.innerHTML = '';

  for (const key of Object.keys(sites)) {
    const site  = sites[key];
    const used  = usage[key] || 0;
    const limit = limits[key] || 0;
    const isBlk = !!blocked[key];
    const pct   = limit ? Math.min(used / limit, 1) : 0;

    initSpinner(key, limit);

    let remainingHtml = '';
    if (limit) {
      const cdColor = isBlk ? 'var(--accent)' : getCountdownColor(pct);
      const cdText  = isBlk ? 'BLOCKED' : msToCountdown(Math.max(0, limit - used));
      remainingHtml = `
        <div class="remaining-wrap">
          <span class="remaining-label">remaining</span>
          <span class="remaining-val" id="remaining-${key}" style="color:${cdColor}">${cdText}</span>
        </div>
      `;
    }

    const card = document.createElement('div');
    card.className = 'site-card' + (isBlk ? ' blocked' : limit ? ' has-limit' : '');
    card.innerHTML = `
      <div class="site-top">
        <div class="site-dot" style="background:${site.color}"></div>
        <div class="site-name">${site.label}</div>
        ${getBadge(key, usage, limits, blocked)}
      </div>

      ${limit ? `
        <div class="prog-wrap">
          <div class="prog-bar" id="progbar-${key}"
            style="width:${pct*100}%;background:${getProgressColor(pct)};"></div>
        </div>
      ` : ''}

      ${remainingHtml}

      <div class="site-bottom">
        <div class="time-info">
          ${limit
            ? `<span class="time-used" id="usedlbl-${key}">${msToHM(used)}</span> / ${msToHM(limit)}`
            : `<span>${msToHM(used)} today</span>`
          }
        </div>
        <div class="time-picker">
          <div class="spinner-wrap">
            <button class="spinner-btn" data-key="${key}" data-field="hours" data-dir="1">▲</button>
            <div class="spinner-val" id="spin-h-${key}">${String(spinnerState[key].hours).padStart(2,'0')}</div>
            <button class="spinner-btn" data-key="${key}" data-field="hours" data-dir="-1">▼</button>
            <div class="spinner-label">hr</div>
          </div>
          <div class="time-colon">:</div>
          <div class="spinner-wrap">
            <button class="spinner-btn" data-key="${key}" data-field="minutes" data-dir="1">▲</button>
            <div class="spinner-val" id="spin-m-${key}">${String(spinnerState[key].minutes).padStart(2,'0')}</div>
            <button class="spinner-btn" data-key="${key}" data-field="minutes" data-dir="-1">▼</button>
            <div class="spinner-label">min</div>
          </div>
          <button class="btn-set" data-key="${key}" ${isBlk ? 'disabled' : ''}>Set</button>
          ${limit ? `<button class="btn-remove" data-remove="${key}">✕</button>` : ''}
        </div>
      </div>
    `;
    list.appendChild(card);
  }

  list.scrollTop = scrollTop;

  // Bind spinners
  list.querySelectorAll('.spinner-btn').forEach(btn => {
    btn.addEventListener('mousedown', e => {
      e.preventDefault();
      const key   = btn.dataset.key;
      const field = btn.dataset.field;
      const dir   = parseInt(btn.dataset.dir);
      spinnerState[key][field] = clamp(spinnerState[key][field] + (dir === 1 ? 1 : -1), 0, field === 'hours' ? 23 : 59);
      renderSpinnerVal(key);
    });
  });

  // Bind Set
  list.querySelectorAll('.btn-set').forEach(btn => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.key;
      const { hours, minutes } = spinnerState[key];
      const totalMin = hours * 60 + minutes;
      if (totalMin < 1) { showToast('Set at least 1 minute', true); return; }
      await chrome.runtime.sendMessage({ type: 'SET_LIMIT', siteKey: key, limitMs: totalMin * 60000 });
      showToast(`${sites[key].label}: ${hours > 0 ? hours+'h ' : ''}${minutes}m limit set`);
      loadState();
    });
  });

  // Bind Remove
  list.querySelectorAll('[data-remove]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.remove;
      delete spinnerState[key];
      await chrome.runtime.sendMessage({ type: 'SET_LIMIT', siteKey: key, limitMs: 0 });
      showToast('Limit removed');
      loadState();
    });
  });

  renderStats(sites, usage, limits, blocked, streaks, totalAllTime);
}

// ── Stats tab ─────────────────────────────────────────────────

function renderStats(sites, usage, limits, blocked, streaks) {
  const todayEl = document.getElementById('stats-today');
  todayEl.innerHTML = '';
  for (const key of Object.keys(sites)) {
    const used  = usage[key] || 0;
    const limit = limits[key] || 0;
    if (!used && !limit) continue;
    const site = sites[key];
    const pct  = limit ? Math.min(used/limit, 1) : 0;
    const row  = document.createElement('div');
    row.className = 'stat-row';
    row.innerHTML = `
      <div class="stat-row-dot" style="background:${site.color}"></div>
      <div class="stat-row-name">${site.label}</div>
      <div class="stat-row-data">
        <div class="stat-row-val">${msToHM(used)}${limit ? ' / '+msToHM(limit) : ''}</div>
        <div class="stat-row-sub">${limit ? Math.round(pct*100)+'% used' : 'no limit'}</div>
      </div>
    `;
    todayEl.appendChild(row);
  }
  if (!todayEl.children.length) {
    todayEl.innerHTML = '<div style="color:var(--muted);font-size:10px;padding:6px 2px;">No tracked usage yet today.</div>';
  }

  const streakEl = document.getElementById('stats-streaks');
  streakEl.innerHTML = '';
  let any = false;
  for (const key of Object.keys(sites)) {
    if (!limits[key]) continue;
    any = true;
    const s   = (streaks || {})[key] || 0;
    const row = document.createElement('div');
    row.className = 'stat-row';
    row.innerHTML = `
      <div class="stat-row-dot" style="background:${sites[key].color}"></div>
      <div class="stat-row-name">${sites[key].label}</div>
      ${s > 0
        ? `<span class="streak-badge">🔥 ${s} day${s>1?'s':''}</span>`
        : `<span style="font-family:var(--mono);font-size:9px;color:var(--muted)">0 days</span>`
      }
    `;
    streakEl.appendChild(row);
  }
  if (!any) {
    streakEl.innerHTML = '<div style="color:var(--muted);font-size:10px;padding:6px 2px;">Set limits to start tracking streaks.</div>';
  }
}

// ── Toast ─────────────────────────────────────────────────────

function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show' + (isError ? ' error' : '');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.className = 'toast'; }, 2200);
}

// ── Footer countdown ──────────────────────────────────────────

function tickFooter() {
  const now = new Date();
  const midnight = new Date(); midnight.setHours(24,0,0,0);
  const diff = midnight - now;
  const pad = n => String(n).padStart(2,'0');
  document.getElementById('footer-countdown').textContent =
    `${pad(Math.floor(diff/3600000))}:${pad(Math.floor((diff%3600000)/60000))}:${pad(Math.floor((diff%60000)/1000))}`;
}

function updateDate() {
  document.getElementById('today-date').textContent =
    new Date().toLocaleDateString('en-US', { weekday:'short', month:'short', day:'numeric' }).toUpperCase();
}

// ── Tabs ──────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
  });
});

// ── Full state load ───────────────────────────────────────────

let _loading = false;

async function loadState() {
  if (_loading) return;
  _loading = true;
  try {
    const state = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    doRender(state);
  } finally {
    _loading = false;
  }
}

// ── Init ──────────────────────────────────────────────────────

updateDate();
tickFooter();
loadState();

setInterval(tickFooter, 1000);

// PRIMARY: read storage every 1s for live countdown updates
// This is reliable because storage is synchronous on the read side
// and background writes to it every alarm tick (~1s) when active.
setInterval(liveStorageTick, 1000);

// FALLBACK: full re-render every 10s (catches badge/label changes)
setInterval(loadState, 10000);
