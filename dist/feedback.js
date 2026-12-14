// Reporting a problem with any piece of content: a picture card, a story scene, a quiz question, a
// reading lesson or book page, an explorer stop, or a spoken title. The control is a small, faint flag that needs a
// one-second press and hold (keyboard and assistive-technology activation open it directly), then a
// chosen reason and an explicit send, so a stray tap sends nothing. Reports go to /api/atlas-flags,
// a private review queue in R2. Nothing about the reader is sent except a random per-browser ID.
(() => {
  const endpoint = '/api/atlas-flags';
  const HOLD_MS = 1000;
  const sentKey = 'wonder-atlas-reported';
  const deviceKey = 'wonder-atlas-device';
  const dialog = document.getElementById('report-dialog');
  const form = document.getElementById('report-form');
  const context = document.getElementById('report-context');
  const reasonsBox = document.getElementById('report-reasons');
  const note = document.getElementById('report-note');
  const status = document.getElementById('report-status');
  const send = document.getElementById('report-send');
  const noteLabel = form.querySelector('label[for="report-note"]');
  const noteText = noteLabel.textContent;
  const buttons = new Set();
  let current = null, origin = null, sending = false;

  const reasons = [
    ['wrong-picture', 'The picture is wrong or doesn’t match', target => target.image],
    ['low-quality', 'The picture is blurry, broken or hard to see', target => target.image],
    ['wrong-fact', 'Something it says is wrong', () => true],
    ['sounds-wrong', 'The voice sounds wrong or mispronounces a word', target => target.spoken !== false],
    ['not-relevant', 'It doesn’t belong here', () => true],
    ['not-for-kids', 'It isn’t right for children', () => true],
    ['other', 'Something else', () => true]
  ];

  const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  // One random ID per browser lets the server cap repeats. It is not tied to a person.
  function device() {
    try {
      let id = localStorage.getItem(deviceKey);
      if (!/^[a-f0-9]{32}$/.test(id ?? '')) {
        id = randomHex();
        localStorage.setItem(deviceKey, id);
      }
      return id;
    } catch { return randomHex(); }
  }
  function reported() {
    try { return new Set(JSON.parse(localStorage.getItem(sentKey) || '[]')); } catch { return new Set(); }
  }
  const short = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
  const assetPath = value => {
    if (typeof value !== 'string' || !value) return '';
    let path = value;
    try { path = new URL(value, location.href).pathname; } catch {}
    path = path.replace(/^\/+/, '');
    return /^[A-Za-z0-9_][A-Za-z0-9_/.-]{0,199}$/.test(path) && !path.split('/').some(part => part.startsWith('.')) ? path : '';
  };

  // Turns what a page describes into the report the server accepts. Returns null if nothing is reportable.
  function normalize(raw) {
    if (!raw || !raw.kind) return null;
    const target = String(raw.id ?? '').replace(/[^A-Za-z0-9_.:-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 120);
    if (!target) return null;
    const route = /^#[A-Za-z0-9_/.:-]{0,179}$/.test(raw.route ?? location.hash) ? (raw.route ?? location.hash) : '';
    return {
      kind: raw.kind, target, position: short(String(raw.position ?? ''), 40), route,
      image: assetPath(raw.image), audio: assetPath(raw.audio),
      title: short(raw.title, 160), text: short(raw.text, 1200), alt: short(raw.alt, 240),
      spoken: raw.spoken
    };
  }
  const reportKey = report => report.kind + '|' + report.target + '|' + report.position;

  function refreshButton(button) {
    const report = normalize(button.reportTarget());
    button.hidden = !report;
    const done = !!report && reported().has(reportKey(report));
    button.classList.toggle('is-reported', done);
    button.setAttribute('aria-disabled', String(done));
    const label = done ? 'Reported for review. Thank you.' : 'Report a problem with this ' + (button.reportNoun || 'page');
    button.setAttribute('aria-label', label);
    button.title = done ? label : 'Press and hold to report a problem';
  }

  function hint(button, message) {
    const tip = button.querySelector('.report-flag-tip');
    tip.textContent = message;
    button.classList.add('show-tip');
    clearTimeout(button.tipTimer);
    button.tipTimer = setTimeout(() => button.classList.remove('show-tip'), 2200);
  }

  // Opens the form for `button`'s content. Returns false when there is nothing new to report.
  function open(button) {
    if (dialog.open) return false;
    const raw = button.reportTarget();
    const report = normalize(raw);
    if (!report || reported().has(reportKey(report))) {
      if (buttons.has(button)) refreshButton(button);
      return false;
    }
    current = report;
    origin = button;
    form.reset();
    status.textContent = '';
    reasonsBox.querySelectorAll('label').forEach(label => label.remove());
    // A short form (raw.choices: [[reason, label], …], the first one chosen) suits a report that is
    // almost always the same, such as a spoken title that says a word wrong.
    const preset = (Array.isArray(raw.choices) ? raw.choices : []).filter(([value]) => reasons.some(([known]) => known === value));
    const quick = preset.length > 0;
    const choices = quick ? preset : reasons.filter(([, , applies]) => applies(report));
    for (const [value, text] of choices) {
      const label = document.createElement('label');
      label.innerHTML = '<input type="radio" name="report-reason"> <span></span>';
      label.firstChild.value = value;
      label.lastChild.textContent = text;
      reasonsBox.appendChild(label);
    }
    if (quick) reasonsBox.querySelector('input').checked = true;
    noteLabel.textContent = quick && raw.noteLabel ? raw.noteLabel : noteText;
    context.textContent = [report.title, report.position].filter(Boolean).join(' · ');
    // A modal opened from inside a full-screen element must live in it to be visible.
    const fullscreen = document.fullscreenElement || document.webkitFullscreenElement;
    const host = fullscreen || document.body;
    if (dialog.parentElement !== host) host.appendChild(dialog);
    dialog.showModal();
    (quick ? send : reasonsBox.querySelector('input')).focus();
    return true;
  }

  function cancelHold(button) {
    clearTimeout(button.holdTimer);
    button.holdTimer = 0;
    button.classList.remove('is-holding');
  }

  // Creates a report control. `target` is called when the control is used and returns what is on
  // screen: {kind, id, title, text, image, audio, alt, position, route, spoken}. `noun` names it.
  function button(target, {noun = 'page', className = ''} = {}) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = ('report-flag ' + className).trim();
    el.innerHTML = '<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="report-flag-ring" cx="18" cy="18" r="16"/></svg>' +
      '<span class="report-flag-icon" aria-hidden="true">⚑</span><span class="report-flag-tip" aria-hidden="true"></span>';
    el.reportTarget = target;
    el.reportNoun = noun;
    el.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || el.holdTimer) return;
      event.stopPropagation();
      refreshButton(el);
      if (el.getAttribute('aria-disabled') === 'true') return hint(el, 'Already reported. Thank you!');
      // Stops text selection and the long-press menu on touch screens while the hold runs.
      event.preventDefault();
      el.classList.add('is-holding');
      el.holdTimer = setTimeout(() => { cancelHold(el); open(el); }, HOLD_MS);
    });
    for (const name of ['pointerup', 'pointerleave', 'pointercancel']) {
      el.addEventListener(name, () => {
        if (!el.holdTimer) return;
        cancelHold(el);
        hint(el, 'Hold to report a problem');
      });
    }
    el.addEventListener('contextmenu', event => event.preventDefault());
    // Pointer presses are handled by the hold above. Keyboard and assistive-technology activation
    // reports detail 0, so those open the form directly.
    el.addEventListener('click', event => {
      event.stopPropagation();
      if (event.detail === 0) open(el);
    });
    for (const name of ['pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup']) {
      el.addEventListener(name, event => event.stopPropagation(), {passive: true});
    }
    buttons.add(el);
    refreshButton(el);
    return el;
  }

  // Adds a long press to a control that already does something on a tap, such as a title's sound
  // icon: holding `element` for `ms` reports what `target` returns, and the tap that ends the hold
  // does nothing else. `hotspot` (a child of the control) limits where the hold starts. The element
  // gets the class `is-holding` while the hold runs. `onDone(opened)` runs when the hold completes.
  function hold(element, target, {hotspot = element, ms = 1500, onDone = () => {}} = {}) {
    let press = null;
    const stop = () => {
      if (!press) return;
      clearTimeout(press.timer);
      press = null;
      element.classList.remove('is-holding');
    };
    hotspot.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || dialog.open) return;
      if (!normalize(target())) return;
      stop();
      press = {id: event.pointerId, x: event.clientX, y: event.clientY, timer: setTimeout(() => {
        stop();
        // The press ends after the form opens: swallow the click it makes, wherever it lands.
        const swallow = click => { click.preventDefault(); click.stopImmediatePropagation(); };
        const disarm = () => window.removeEventListener('click', swallow, {capture: true});
        window.addEventListener('click', swallow, {capture: true, once: true});
        window.addEventListener('pointerup', () => setTimeout(disarm, 50), {capture: true, once: true});
        element.reportTarget = target;
        onDone(open(element));
      }, ms)};
      element.classList.add('is-holding');
    });
    hotspot.addEventListener('pointermove', event => {
      if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) stop();
    });
    for (const name of ['pointerup', 'pointercancel', 'pointerleave']) hotspot.addEventListener(name, stop);
    hotspot.addEventListener('contextmenu', event => event.preventDefault());
  }

  // Pages call this after they change what is on screen, so each control shows its current state.
  function refresh() {
    for (const el of buttons) {
      if (!el.isConnected) { buttons.delete(el); continue; }
      cancelHold(el);
      refreshButton(el);
    }
  }

  document.getElementById('report-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (sending) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    current = null;
    if (origin?.isConnected) origin.focus({preventScroll: true});
    origin = null;
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !current) return;
    const reason = new FormData(form).get('report-reason');
    if (!reason) {
      status.textContent = 'Choose what is wrong first.';
      reasonsBox.querySelector('input')?.focus();
      return;
    }
    if (navigator.onLine === false) {
      status.textContent = 'You’re offline. Send the report when you’re back online.';
      return;
    }
    const report = current;
    const {spoken, ...fields} = report;
    sending = true;
    send.disabled = true;
    status.textContent = 'Sending…';
    // Until every server understands reports on all content, also send the fields an older server
    // reads for picture cards. A newer server ignores them.
    const legacy = /^[a-z0-9][a-z0-9_-]{0,79}$/.test(fields.target) && fields.image
      ? {cardId: fields.target, description: fields.text.slice(0, 400)} : {};
    // A slow or dropped connection must not leave the dialog on “Sending…” forever.
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 20000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: {'content-type': 'application/json'}, signal: abort.signal,
        body: JSON.stringify({...fields, ...legacy, clientId: device(), reason, note: note.value.trim()})
      });
      if (response.status === 429) throw new Error('limit');
      if (!response.ok) throw new Error('rejected');
      const done = reported();
      done.add(reportKey(report));
      try { localStorage.setItem(sentKey, JSON.stringify([...done].slice(-500))); } catch {}
      const host = dialog.parentElement;
      sending = false;
      dialog.close();
      refresh();
      const toast = document.createElement('p');
      toast.className = 'report-confirmation';
      toast.setAttribute('role', 'status');
      host.appendChild(toast);
      toast.textContent = 'Thanks! Sent for review.';
      setTimeout(() => toast.remove(), 2600);
    } catch (error) {
      status.textContent = error.message === 'limit'
        ? 'Too many reports today. Please try again tomorrow.'
        : navigator.onLine === false
          ? 'You’re offline. Send the report when you’re back online.'
          : error.name === 'AbortError'
            ? 'The internet is too slow right now. Please try again in a moment.'
            : 'Couldn’t send the report. Check your connection and try again.';
    } finally {
      clearTimeout(timeout);
      sending = false;
      send.disabled = false;
    }
  });

  window.AtlasReport = {button, hold, refresh, isOpen: () => dialog.open};
  // Older page scripts asked this before handling keys.
  window.AtlasFeedback = {isOpen: () => dialog.open};
})();
