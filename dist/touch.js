(() => {
  const editable = 'input,textarea,[contenteditable]:not([contenteditable="false"])';
  const activatable = 'button,a[href],summary';
  const touchOptions = {capture:true,passive:false};
  let primary = null;
  let lastTouch = -Infinity;

  // iPadOS 15 also emits WebKit gesture events for native page magnification.
  for (const type of ['gesturestart','gesturechange']) {
    document.addEventListener(type,event=>event.preventDefault(),touchOptions);
  }

  document.addEventListener('touchstart',event=>{
    lastTouch = performance.now();
    if (!primary) {
      const touch = event.changedTouches[0];
      const target = touch.target.closest(activatable);
      primary = {
        id:touch.identifier,x:touch.clientX,y:touch.clientY,
        target:touch.target.closest(editable) ? null : target,
        time:lastTouch,multiple:false,moved:false,done:false
      };
    }
    if (event.touches.length>1) primary.multiple = true;
  },{capture:true,passive:true});

  function findPrimary(touches) {
    return Array.from(touches).find(touch=>touch.identifier===primary.id);
  }

  function movedAway(touch) {
    return Math.hypot(touch.clientX-primary.x,touch.clientY-primary.y)>12;
  }

  document.addEventListener('touchmove',event=>{
    if (!primary || primary.done) return;
    const touch = findPrimary(event.changedTouches);
    if (touch && movedAway(touch)) primary.moved = true;
  },{capture:true,passive:true});

  function endTouch(event) {
    if (!primary) return;
    const touch = findPrimary(event.changedTouches);
    if (primary.multiple && event.type==='touchend' && event.cancelable &&
        !event.target.closest(editable)) {
      // Safari may skip its native click once a second touch joins. Restore only
      // a clean primary tap, without intercepting native touchmove scrolling.
      event.preventDefault();
      const control = primary.target;
      if (touch && !primary.done && !primary.moved && !movedAway(touch) &&
          performance.now()-primary.time<600 && control?.isConnected &&
          !control.matches(':disabled,[aria-disabled="true"]') &&
          document.elementFromPoint(touch.clientX,touch.clientY)?.closest(activatable)===control) {
        control.click();
      }
    }
    if (touch) primary.done = true;
    lastTouch = performance.now();
    if (!event.touches.length) primary = null;
  }

  document.addEventListener('touchend',endTouch,touchOptions);
  document.addEventListener('touchcancel',endTouch,{capture:true,passive:true});
  document.addEventListener('contextmenu',event=>{
    if (!event.target.closest(editable) &&
        (primary || event.pointerType==='touch' || performance.now()-lastTouch<1000)) {
      event.preventDefault();
    }
  },true);
})();
