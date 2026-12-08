import { STATIC_HOST } from './hosting.js';

// First-party, cookie-free analytics. Respects Do Not Track / Global Privacy Control and skips automated browsers.
const blocked = () => typeof navigator === 'undefined' || navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true || navigator.webdriver;
let lastPage = '';

function device() {
  const width = window.innerWidth;
  return width < 700 ? 'mobile' : width < 1100 && matchMedia('(pointer: coarse)').matches ? 'tablet' : 'desktop';
}

export function track(name, props = {}) {
  if (STATIC_HOST || blocked()) return;
  const body = JSON.stringify({ name, path: location.pathname, referrer: name === 'pageview' ? document.referrer : '', device: device(), props });
  fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'same-origin' }).catch(() => {});
}

/** One page view per distinct public path; the internal team area is never counted. */
export function trackPage(pathname) {
  if (pathname.startsWith('/team') || pathname === lastPage) return;
  lastPage = pathname;
  track('pageview');
}
