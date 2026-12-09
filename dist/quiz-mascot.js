// Pip the owl, drawn in SVG (QUIZ.md, Mascot). Poses are CSS classes on the figure.
const quizMascot = (()=>{
  const svg = '<svg viewBox="0 0 120 130" aria-hidden="true" focusable="false">'+
    '<g class="pip-body"><ellipse cx="60" cy="78" rx="38" ry="42" fill="#b57b45"/><ellipse cx="60" cy="90" rx="24" ry="28" fill="#f4d9a8"/>'+
    '<path class="pip-wing pip-wing-l" d="M24 70 q-16 22 4 44 q10 -22 8 -40z" fill="#8c5a2d"/><path class="pip-wing pip-wing-r" d="M96 70 q16 22 -4 44 q-10 -22 -8 -40z" fill="#8c5a2d"/>'+
    '<path d="M30 42 l-8 -22 l22 12z M90 42 l8 -22 l-22 12z" fill="#8c5a2d"/>'+
    '<g class="pip-eyes"><circle cx="44" cy="58" r="15" fill="#fff"/><circle cx="76" cy="58" r="15" fill="#fff"/>'+
    '<circle class="pip-pupil" cx="46" cy="60" r="7" fill="#17202e"/><circle class="pip-pupil" cx="74" cy="60" r="7" fill="#17202e"/>'+
    '<circle cx="49" cy="57" r="2.4" fill="#fff"/><circle cx="77" cy="57" r="2.4" fill="#fff"/></g>'+
    '<rect class="pip-lid" x="26" y="40" width="68" height="0" fill="#b57b45"/>'+
    '<path d="M54 70 l6 12 l6 -12z" fill="#f2a93b"/><path d="M42 118 l-4 8 h12z M78 118 l4 8 h-12z" fill="#f2a93b"/></g>'+
    '<g class="pip-grad"><path d="M36 28 h48 l-24 -12z" fill="#263c58"/><rect x="42" y="28" width="36" height="6" fill="#263c58"/></g></svg>';
  const poses = ['idle','listen','cheer','dance','think','oops','gasp','sleepy','levelup'];
  let host = null, timer = 0, sleepy = 0;
  function mount(el) {
    host = el;
    el.innerHTML = '<div class="pip pip-idle">'+svg+'</div>';
  }
  function pose(name,ms=1400) {
    if (!host || !poses.includes(name)) return;
    const figure = host.firstChild;
    figure.className = 'pip pip-'+name;
    clearTimeout(timer);
    if (name!=='idle' && name!=='sleepy') timer = setTimeout(()=>{ figure.className = 'pip pip-idle'; },ms);
    wake();
  }
  // After 30 seconds of no taps Pip dozes; the next tap wakes them.
  function wake() { clearTimeout(sleepy); sleepy = setTimeout(()=>{ if (host && !host.closest('[hidden]')) { host.firstChild.className = 'pip pip-sleepy'; quizHooks.sleepy?.(); } },30000); }
  const quizHooks = {};
  return { mount, pose, wake, hooks: quizHooks, stop() { clearTimeout(timer); clearTimeout(sleepy); } };
})();
