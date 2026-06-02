# How FocusGuard Works

FocusGuard is a Manifest V3 Chrome extension that tracks time on selected social sites and hard-blocks them once the daily limit is reached.

## Components

- Background service worker: background.js
  - Keeps the daily usage state in chrome.storage.
  - Watches navigation and tab activity to measure time on tracked sites.
  - Schedules alarms to roll the daily counters.
- Content script: content.js
  - Runs on target sites at document_start.
  - Checks whether the site should be blocked and can trigger the block flow.
- Blocked page: blocked.html + blocked.js
  - The replacement page shown when the daily limit is exceeded.
- Popup UI: popup.html + popup.js
  - Shows current limits and usage and allows changes.

## High-level flow

1. The background service worker loads daily state from chrome.storage.
2. When a tracked site opens, the content script runs early and asks the background worker whether the site is allowed.
3. The background worker tracks time for the active tab and updates usage totals.
4. If the daily limit is reached, the background worker flags the site as blocked.
5. The content script redirects the tab to blocked.html for that site.
6. The popup UI reads and writes settings in chrome.storage to update limits.

## Data stored

- Daily usage totals per site.
- User-configured limits for each site.
- A last-reset date to roll over daily usage.

No data leaves the browser; everything stays in chrome.storage.
