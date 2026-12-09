(() => {
  const dialogs = Array.from(document.querySelectorAll('dialog'));
  if (dialogs.every(dialog => typeof dialog.showModal === 'function')) return;

  const styles = document.createElement('link');
  styles.rel = 'stylesheet';
  styles.href = '/vendor/dialog-polyfill-0.5.6.css';
  document.head.insertBefore(styles,document.head.firstChild);
  for (const dialog of dialogs) {
    window.dialogPolyfill.registerDialog(dialog);
    dialog.setAttribute('role','dialog');
    dialog.setAttribute('aria-modal','true');
  }

  const reader = document.getElementById('picture-reader');
  const lockScroll = () => document.body.classList.toggle('picture-modal-open',reader.open);
  new MutationObserver(lockScroll).observe(reader,{attributes:true,attributeFilter:['open']});
})();
