(() => {
  const endpoint = '/api/atlas-feedback';
  const dialog = document.getElementById('feedback-dialog');
  const form = document.getElementById('feedback-form');
  const title = document.getElementById('feedback-title');
  const context = document.getElementById('feedback-context');
  const note = document.getElementById('feedback-note');
  const status = document.getElementById('feedback-status');
  const cancel = document.getElementById('feedback-cancel');
  const editor = document.getElementById('feedback-editor');
  const pronunciation = document.getElementById('feedback-pronunciation');
  const page = new URL(location.href);
  let report, origin, busy = false;

  function editorURL(enabled) {
    const url = new URL(location.href);
    if (enabled) url.searchParams.set('editor', '1');
    else url.searchParams.delete('editor');
    return url.pathname + url.search + url.hash;
  }

  function signInURL() {
    return '/signin-with-chatgpt?return_to=' + encodeURIComponent(editorURL(true));
  }

  editor.addEventListener('focus', () => {
    if (!editor.dataset.ready) editor.href = editorURL(true);
  });
  editor.addEventListener('click', () => {
    if (editor.dataset.ready === 'signin') editor.href = signInURL();
    else editor.href = editorURL(editor.dataset.ready !== 'exit');
  });
  if (page.searchParams.get('editor') === '1') {
    editor.textContent = 'Sign in to edit';
    editor.dataset.ready = 'signin';
    editor.href = signInURL();
    editor.target = '_top';
    fetch(endpoint, {cache: 'no-store'}).then(response => response.json()).then(result => {
      if (result.editor !== true) return;
      document.documentElement.classList.add('atlas-editor');
      editor.dataset.ready = 'exit';
      editor.textContent = 'Exit editor';
      editor.href = editorURL(false);
      editor.removeAttribute('target');
    }).catch(() => {});
  }

  function open(kind, details, trigger) {
    if (!document.documentElement.classList.contains('atlas-editor') || dialog.open) return;
    origin = trigger;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    report = {id, kind, ...details,
      route: /^#[a-z0-9_/-]+$/i.test(location.hash) ? location.hash : undefined,
      version: document.getElementById('site-build').dateTime};
    title.textContent = kind === 'photo' ? 'Flag photo' : 'Flag narration';
    pronunciation.hidden = kind !== 'narration';
    context.textContent = [report.title, report.scene && 'Picture ' + report.scene].filter(Boolean).join(' · ');
    form.reset();
    status.hidden = true;
    const fullscreen = document.fullscreenElement || document.webkitFullscreenElement;
    (fullscreen || document.body).appendChild(dialog);
    dialog.showModal();
  }

  function setBusy(value) {
    busy = value;
    for (const control of form.querySelectorAll('button,textarea')) control.disabled = value;
  }

  async function send(reason) {
    if (busy || !reason || !report) return;
    setBusy(true);
    status.hidden = true;
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({...report, reason, note: note.value})
      });
      if (!response.ok) {
        throw new Error(response.status === 403 ? 'Sign in as the editor and try again.' : 'Could not send. Try again.');
      }
      const confirmation = document.createElement('p');
      confirmation.className = 'feedback-confirmation';
      confirmation.setAttribute('role','status');
      dialog.parentElement.appendChild(confirmation);
      dialog.close();
      confirmation.textContent = 'Feedback sent';
      setTimeout(() => confirmation.remove(), 2500);
    } catch (error) {
      status.textContent = error instanceof TypeError ? 'Could not connect. Try again.' : error.message;
      status.hidden = false;
    } finally {
      setBusy(false);
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    send(event.submitter?.value ?? 'accuracy');
  });
  for (const button of form.querySelectorAll('[name="reason"]')) {
    button.addEventListener('click', event => {
      event.preventDefault();
      send(button.value);
    });
  }
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => { report = null; origin?.focus(); });

  function card(kind, item, image, trigger) {
    const {location: section} = catalog[item.track];
    const details = {type: 'card', item: item.id || item.name, title: item.name, section: section.id};
    if (kind === 'photo') {
      if (!image) return;
      details.asset = image;
    } else {
      const id = 'entry-' + item.track;
      const generated = typeof atlasSupplementalNarration === 'undefined' ? undefined : atlasSupplementalNarration[id];
      details.asset = 'audio/' + (generated ?? item.narrationFile ?? id + '.mp3');
      details.line = [item.description, item.fact].filter(Boolean).join(' ').slice(0,1200);
      if (activeTrack === id) details.seconds = Math.round(audioPlayer.currentTime * 10) / 10;
    }
    open(kind, details, trigger);
  }

  window.AtlasFeedback = { open, card, isOpen: () => dialog.open };
})();
