// ─────────────────────────────────────────────────────────────
//  FocusGuard — Background Service Worker v2
// ─────────────────────────────────────────────────────────────

const SITES = {
  facebook:  { label: "Facebook",    patterns: ["facebook.com"],              color: "#1877F2" },
  instagram: { label: "Instagram",   patterns: ["instagram.com"],             color: "#E1306C" },
  twitter:   { label: "Twitter / X", patterns: ["twitter.com", "x.com"],      color: "#1DA1F2" },
  tiktok:    { label: "TikTok",      patterns: ["tiktok.com"],                color: "#69C9D0" },
  youtube:   { label: "YouTube",     patterns: ["youtube.com"],               color: "#FF0000" },
  reddit:    { label: "Reddit",      patterns: ["reddit.com"],                color: "#FF4500" }
};

function getSiteKey(hostname) {
  hostname = hostname.replace(/^www\./, "");
  for (const [key, data] of Object.entries(SITES)) {
    if (data.patterns.some(p => hostname === p || hostname.endsWith("." + p))) return key;
  }
  return null;
}

// ─── State ─────────────────────────────────────────────────────

async function getState() {
  return new Promise(resolve => {
    chrome.storage.local.get(["usage", "limits", "blocked", "lastResetDate", "streaks", "totalAllTime"], data => {
      resolve({
        usage:        data.usage        || {},
        limits:       data.limits       || {},
        blocked:      data.blocked      || {},
        streaks:      data.streaks      || {},      // { facebook: 3 } days clean
        totalAllTime: data.totalAllTime || {},      // { facebook: 123456ms } lifetime usage
        lastResetDate: data.lastResetDate || null
      });
    });
  });
}

async function saveState(patch) {
  return new Promise(resolve => chrome.storage.local.set(patch, resolve));
}

// ─── Daily Reset ───────────────────────────────────────────────

function todayString() {
  return new Date().toLocaleDateString("en-CA");
}

async function maybeResetDaily() {
  const state = await getState();
  const today = todayString();
  if (state.lastResetDate === today) return;

  // Update streaks: if a site had a limit and stayed under it all day → streak++
  const newStreaks = { ...state.streaks };
  for (const key of Object.keys(SITES)) {
    if (state.limits[key]) {
      const used = state.usage[key] || 0;
      const limit = state.limits[key];
      if (!state.blocked[key] && used < limit) {
        newStreaks[key] = (newStreaks[key] || 0) + 1;
      } else if (state.blocked[key]) {
        newStreaks[key] = 0; // reset streak if blocked
      }
    }
  }

  // Add today's usage to all-time
  const newAllTime = { ...state.totalAllTime };
  for (const [key, ms] of Object.entries(state.usage)) {
    newAllTime[key] = (newAllTime[key] || 0) + ms;
  }

  await saveState({
    usage: {},
    blocked: {},
    streaks: newStreaks,
    totalAllTime: newAllTime,
    lastResetDate: today
  });
  console.log("[FocusGuard] Daily reset:", today);
}

// ─── Alarms ────────────────────────────────────────────────────

// Create alarms only if they don't exist
chrome.alarms.get("tick", alarm => {
  if (!alarm) chrome.alarms.create("tick", { periodInMinutes: 1/60 });
});
chrome.alarms.get("midnight-reset", alarm => {
  if (!alarm) chrome.alarms.create("midnight-reset", { periodInMinutes: 1 });
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === "midnight-reset") await maybeResetDaily();
  if (alarm.name === "tick") await tickActiveTabs();
});

// ─── Tab Tracking ──────────────────────────────────────────────

const activeTabs = new Map(); // tabId → { siteKey, lastTickTime }
let windowFocused = true;

async function tickActiveTabs() {
  if (!windowFocused) return;
  const now = Date.now();
  const { usage, limits, blocked } = await getState();
  let dirty = false;

  for (const [tabId, info] of activeTabs.entries()) {
    const elapsed = now - info.lastTickTime;
    info.lastTickTime = now;
    const key = info.siteKey;
    if (!key) continue;

    if (blocked[key]) {
      enforceBlock(tabId, key);
      continue;
    }

    usage[key] = (usage[key] || 0) + elapsed;
    dirty = true;

    if (limits[key] && usage[key] >= limits[key]) {
      blocked[key] = true;
      usage[key] = limits[key];
      enforceBlock(tabId, key);
      // Block ALL open tabs for this site
      blockAllTabsForSite(key);
    }
  }

  if (dirty) {
    await saveState({ usage, blocked });
    chrome.runtime.sendMessage({ type: "USAGE_UPDATE", usage, blocked, limits }).catch(() => {});
  }
}

function enforceBlock(tabId, siteKey) {
  const blockUrl = chrome.runtime.getURL(`blocked.html?site=${siteKey}`);
  chrome.tabs.get(tabId, tab => {
    if (chrome.runtime.lastError) return;
    if (tab?.url && !tab.url.startsWith(chrome.runtime.getURL(""))) {
      chrome.tabs.update(tabId, { url: blockUrl });
    }
  });
}

async function blockAllTabsForSite(siteKey) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.url) continue;
    try {
      const hostname = new URL(tab.url).hostname;
      if (getSiteKey(hostname) === siteKey) {
        enforceBlock(tab.id, siteKey);
      }
    } catch {}
  }
}

async function handleTabUrl(tabId, url) {
  if (!url || url.startsWith("chrome://") || url.startsWith("chrome-extension://")) {
    activeTabs.delete(tabId);
    return;
  }
  let hostname;
  try { hostname = new URL(url).hostname; } catch { activeTabs.delete(tabId); return; }

  const key = getSiteKey(hostname);
  if (!key) { activeTabs.delete(tabId); return; }

  const { blocked, limits } = await getState();
  if (blocked[key]) { enforceBlock(tabId, key); activeTabs.delete(tabId); return; }
  if (!limits[key]) { activeTabs.delete(tabId); return; }

  activeTabs.set(tabId, { siteKey: key, lastTickTime: Date.now() });
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) handleTabUrl(tabId, changeInfo.url);
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  // Pause old active tabs
  for (const [id, info] of activeTabs.entries()) {
    info.lastTickTime = Date.now();
  }
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab?.url) handleTabUrl(tabId, tab.url);
});

chrome.tabs.onRemoved.addListener(tabId => activeTabs.delete(tabId));

chrome.windows.onFocusChanged.addListener(windowId => {
  windowFocused = (windowId !== chrome.windows.WINDOW_ID_NONE);
  if (!windowFocused) {
    const now = Date.now();
    for (const info of activeTabs.values()) info.lastTickTime = now;
  }
});

// ─── Messages ──────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "GET_STATE") {
    getState().then(state => sendResponse({ ...state, sites: SITES }));
    return true;
  }
  if (msg.type === "SET_LIMIT") {
    getState().then(async state => {
      if (msg.limitMs === 0) delete state.limits[msg.siteKey];
      else state.limits[msg.siteKey] = msg.limitMs;
      await saveState({ limits: state.limits });
      sendResponse({ ok: true });
    });
    return true;
  }
  if (msg.type === "CHECK_BLOCKED") {
    getState().then(state => sendResponse({ blocked: !!state.blocked[msg.siteKey] }));
    return true;
  }
  if (msg.type === "RESET_SITE") {
    // Manual reset for a specific site (unblock early — for testing/emergencies)
    getState().then(async state => {
      delete state.blocked[msg.siteKey];
      delete state.usage[msg.siteKey];
      await saveState({ blocked: state.blocked, usage: state.usage });
      sendResponse({ ok: true });
    });
    return true;
  }
});

// ─── Init ──────────────────────────────────────────────────────

(async () => {
  await maybeResetDaily();
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.url) await handleTabUrl(tab.id, tab.url);
  }
})();
