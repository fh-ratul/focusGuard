// ─────────────────────────────────────────────────────────────
//  FocusGuard — Content Script
//  Runs at document_start to catch navigation before render
// ─────────────────────────────────────────────────────────────

(async () => {
  const hostname = location.hostname.replace(/^www\./, "");

  // Ask background: is this site blocked?
  let siteKey = null;

  // Determine site key from hostname
  const sitePatterns = {
    facebook: ["facebook.com"],
    instagram: ["instagram.com"],
    twitter: ["twitter.com", "x.com"],
    tiktok: ["tiktok.com"],
    youtube: ["youtube.com"],
    reddit: ["reddit.com"]
  };

  for (const [key, patterns] of Object.entries(sitePatterns)) {
    if (patterns.some(p => hostname === p || hostname.endsWith("." + p))) {
      siteKey = key;
      break;
    }
  }

  if (!siteKey) return;

  // Ask background worker for blocked status
  try {
    const response = await chrome.runtime.sendMessage({
      type: "CHECK_BLOCKED",
      siteKey
    });

    if (response?.blocked) {
      // Redirect immediately to blocked page
      window.location.replace(
        chrome.runtime.getURL(`blocked.html?site=${siteKey}`)
      );
    }
  } catch (e) {
    // Extension context may not be ready — fail silently
  }

  // Also listen for runtime reset messages (midnight reset)
  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type === "FOCUS_GUARD_RESET") {
      // Page is no longer blocked — do nothing, user can stay
    }
  });
})();
