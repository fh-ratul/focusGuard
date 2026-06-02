// FocusGuard — blocked.js (external script, required by MV3 CSP)

const QUOTES = [
  "Discipline equals freedom. — Jocko Willink",
  "Deep work is the superpower of the 21st century. — Cal Newport",
  "The successful warrior is the average person, with laser-like focus. — Bruce Lee",
  "You will never reach your destination if you stop and throw stones at every dog that barks. — Churchill",
  "It's not that I'm so smart, it's just that I stay with problems longer. — Einstein",
  "The man who moves a mountain begins by carrying away small stones. — Confucius",
  "Hard choices, easy life. Easy choices, hard life. — Jerzy Gregorek",
  "Do the work. Everyone wants the prize but few are willing to do the work."
];

// Site label
const params = new URLSearchParams(location.search);
const siteKey = params.get('site') || '';
const siteLabels = {
  facebook:  'FACEBOOK.COM',
  instagram: 'INSTAGRAM.COM',
  twitter:   'TWITTER.COM / X.COM',
  tiktok:    'TIKTOK.COM',
  youtube:   'YOUTUBE.COM',
  reddit:    'REDDIT.COM'
};

document.getElementById('site-display').textContent =
  siteLabels[siteKey] || (siteKey ? siteKey.toUpperCase() : 'THIS SITE');

// Random quote
document.getElementById('quote-text').textContent =
  QUOTES[Math.floor(Math.random() * QUOTES.length)];

// Countdown to midnight — ticks every second
function tick() {
  const now = new Date();
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  const diffMs = midnight - now;

  const totalSec = Math.floor(diffMs / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  const pad = n => String(n).padStart(2, '0');

  // Show hh:mm:ss always so user sees full countdown
  document.getElementById('countdown').textContent =
    pad(h) + ':' + pad(m) + ':' + pad(s);

  // Local time
  document.getElementById('local-time').textContent =
    now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

tick();
setInterval(tick, 1000);

// ── Buttons ──────────────────────────────────────────────────

document.getElementById('btn-close').addEventListener('click', () => {
  // Use chrome.tabs API to close current tab (works in extension pages)
  chrome.tabs.getCurrent(tab => {
    if (tab) {
      chrome.tabs.remove(tab.id);
    } else {
      // Fallback: navigate to new tab page
      window.location.href = 'chrome://newtab';
    }
  });
});

document.getElementById('btn-newtab').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://newtab' });
});
