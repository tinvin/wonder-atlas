/* Footer link to the content manager (/cms.html). It opens only after a long press (or holding
   Enter or Space), so a tap by a young reader does nothing. A ring fills while it is held. */
(function () {
  'use strict';
  var button = document.getElementById('owner-link');
  if (!button) return;
  var HOLD = 900;
  var timer = 0, frame = 0, began = 0;
  function fill() {
    button.style.setProperty('--hold', String(Math.min(1, (performance.now() - began) / HOLD)));
    frame = requestAnimationFrame(fill);
  }
  function cancel() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    timer = frame = 0;
    button.classList.remove('holding');
    button.style.setProperty('--hold', '0');
  }
  function start(event) {
    if (event) event.preventDefault();
    if (timer) return;
    button.classList.add('holding');
    began = performance.now();
    fill();
    timer = setTimeout(function () {
      cancel();
      location.href = '/cms.html';
    }, HOLD);
  }
  button.addEventListener('pointerdown', function (event) {
    if (event.button === 0) start(event);
  });
  ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(function (type) {
    button.addEventListener(type, cancel);
  });
  button.addEventListener('contextmenu', function (event) { event.preventDefault(); });
  button.addEventListener('click', function (event) { event.preventDefault(); });
  button.addEventListener('keydown', function (event) {
    if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) start(event);
  });
  button.addEventListener('keyup', cancel);
})();
