// Anonymous view counts for the owner's statistics page. Sends one tiny beacon per screen and
// session to /api/atlas-views: the screen name, a random per-browser ID, and three coarse classes
// (device, installed app or browser tab, and how the reader arrived). No IP address, user agent,
// referrer address or account is sent or stored.
(() => {
  const endpoint = '/api/atlas-views';
  const deviceKey = 'wonder-atlas-device';
  const sentKey = 'wonder-atlas-views-sent';
  const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  function clientId() {
    try {
      let id = localStorage.getItem(deviceKey);
      if (!/^[a-f0-9]{32}$/.test(id ?? '')) { id = randomHex(); localStorage.setItem(deviceKey, id); }
      return id;
    } catch { return randomHex(); }
  }
  function deviceClass() {
    const ua = navigator.userAgent || '';
    if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'tablet';
    if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'phone' : 'tablet';
    if (/iPhone|iPod|Mobile/i.test(ua)) return 'phone';
    if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return 'desktop';
    return 'other';
  }
  const display = () => (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) ? 'app' : 'browser';
  // How this session began. Decided once from the referrer and kept for the whole session.
  function origin() {
    try {
      const saved = sessionStorage.getItem('wonder-atlas-origin');
      if (saved) return saved;
      let kind = 'direct';
      if (document.referrer) {
        const host = new URL(document.referrer).hostname.replace(/^www\./, '');
        if (host === location.hostname) kind = 'site';
        else if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex)\./.test(host + '.') || /^search\./.test(host)) kind = 'search';
        else if (/(^|\.)(facebook|instagram|t\.co|twitter|x|reddit|pinterest|youtube|tiktok|whatsapp|linkedin)\./.test(host + '.')) kind = 'social';
        else kind = 'other';
      }
      sessionStorage.setItem('wonder-atlas-origin', kind);
      return kind;
    } catch { return 'direct'; }
  }
  const seen = new Set();
  function track(screen) {
    screen = String(screen || '').toLowerCase().replace(/[^a-z0-9_.:-]+/g, '-').replace(/^[^a-z0-9]+/, '').slice(0, 60);
    if (!screen || seen.has(screen)) return;
    seen.add(screen);
    try {
      fetch(endpoint, {method: 'POST', keepalive: true, headers: {'content-type': 'application/json'},
        body: JSON.stringify({screen, clientId: clientId(), device: deviceClass(), display: display(), origin: origin()})}).catch(() => {});
    } catch {}
  }
  // Screens announce themselves with a visible heading marked data-heading-route.
  let queued = false;
  function scan() {
    queued = false;
    track('app');
    document.querySelectorAll('[data-heading-route]').forEach(el => {
      if (el.offsetParent !== null) track(el.dataset.headingRoute);
    });
  }
  const schedule = () => { if (!queued) { queued = true; setTimeout(scan, 600); } };
  window.AtlasViews = {track};
  new MutationObserver(schedule).observe(document.documentElement, {subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style']});
  addEventListener('hashchange', schedule);
  schedule();
})();
