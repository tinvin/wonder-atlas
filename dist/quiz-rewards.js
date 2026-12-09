// Quiz rewards (QUIZ.md, Rewards): confetti, level-up banner, treasure chest, stickers.
const quizRewards = (()=>{
  const L = QuizLogic;
  const overlay = get('qz-overlay'), canvas = get('qz-fx');
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0;
  function burst(power=1) {
    if (reduce || !canvas.getContext) return;
    const g = canvas.getContext('2d');
    canvas.width = canvas.clientWidth; canvas.height = canvas.clientHeight;
    const colors = ['#ffd84d','#ff6b8a','#6cd3ff','#83d6a8','#c79bff'];
    const bits = Array.from({length:Math.round(70*power)},()=>({x:canvas.width/2,y:canvas.height*.4,vx:(Math.random()-.5)*14*power,
      vy:-Math.random()*12*power-3,r:4+Math.random()*6,c:colors[Math.floor(Math.random()*colors.length)],a:Math.random()*6}));
    cancelAnimationFrame(frame);
    let t = 0;
    (function step() {
      g.clearRect(0,0,canvas.width,canvas.height);
      for (const b of bits) { b.x += b.vx; b.y += b.vy; b.vy += .35; b.a += .2; g.fillStyle = b.c; g.save(); g.translate(b.x,b.y); g.rotate(b.a); g.fillRect(-b.r,-b.r/2,b.r*2,b.r); g.restore(); }
      if (++t<90) frame = requestAnimationFrame(step); else g.clearRect(0,0,canvas.width,canvas.height);
    })();
  }
  function show(html,className='') { overlay.className = 'qz-overlay '+className; overlay.innerHTML = html; overlay.hidden = false; }
  function close() { overlay.hidden = true; overlay.innerHTML = ''; }
  function setFor(root) {
    const ids = [...quizCards.values()].filter(entry=>quizEntryRoot(entry)===root).map(entry=>entry.item.id);
    return L.stickerSet(root,ids);
  }
  function stickerHtml(sticker,count) {
    const item = quizCards.get(sticker.key).item;
    return '<span class="qz-sticker r-'+sticker.rarity+(count ? '' : ' qz-locked')+'" aria-label="'+(count ? esc(item.name)+', '+sticker.rarity : 'Sticker not found yet')+'">'+
      picture(photo(item),'','qz-sticker-art')+(count>1 ? '<b class="qz-count">×'+count+'</b>' : '')+'</span>';
  }
  function whenDone(html,className,sound,onShown) {
    return new Promise(done=>{
      show(html+'<button type="button" class="qz-round qz-next" data-qz-continue aria-label="Keep going" title="Keep going"><span aria-hidden="true">➜</span></button>',className);
      overlay.querySelector('[data-qz-continue]').addEventListener('click',()=>{ close(); done(); });
      if (sound) quizSfx.play(sound);
      if (onShown) onShown();
      overlay.querySelector('[data-qz-continue]').focus({preventScroll:true});
    });
  }
  function levelUp(level) {
    const rank = L.rankFor(level);
    return whenDone('<div class="qz-banner"><div class="qz-rank">'+rank.icon+'</div><div class="qz-big" aria-label="Level '+level+'">⬆ '+level+'</div></div>','qz-levelup','levelup',()=>{
      burst(1.6); quizSpeak([quizLine(bank.ui.levelup)]); quizMascot.pose('cheer',2500);
    });
  }
  // Three taps crack the chest open; a sticker comes out (duplicates turn into sparkle dust).
  function chest(root,min) {
    const set = setFor(root);
    return new Promise(done=>{
      let taps = 0;
      show('<button type="button" class="qz-chest" aria-label="Open the treasure chest"><span aria-hidden="true">🎁</span></button>','qz-chest-view');
      quizSpeak([quizLine(bank.ui.chest)]);
      const button = overlay.querySelector('.qz-chest');
      button.focus({preventScroll:true});
      button.addEventListener('click',()=>{
        taps++;
        if (taps<3) { quizSfx.play('chest'); button.classList.remove('crack'); void button.offsetWidth; button.classList.add('crack'); return; }
        const result = L.openChest(S,set,Math.random,{min});
        quizStore.save();
        if (!result.sticker) { close(); done(); return; }
        quizSfx.play('reveal'); burst(result.rarity==='legendary' ? 2 : result.rarity==='epic' ? 1.5 : 1);
        const extra = result.duplicate ? '<p class="qz-dust"><span aria-hidden="true">✨</span> +'+result.dust+'</p>' : '';
        show('<div class="qz-found">'+stickerHtml(result.sticker,1).replace('qz-sticker ','qz-sticker qz-big-sticker ')+extra+'</div>'+
          '<button type="button" class="qz-round qz-next" data-qz-continue aria-label="Keep going" title="Keep going"><span aria-hidden="true">➜</span></button>','qz-found-view');
        quizSpeak([quizLine(result.duplicate ? bank.ui.dust : bank.ui.sticker)]);
        overlay.querySelector('[data-qz-continue]').addEventListener('click',()=>{ close(); done(); });
        overlay.querySelector('[data-qz-continue]').focus({preventScroll:true});
      });
    });
  }
  return {burst,close,setFor,stickerHtml,levelUp,chest,whenDone,show};
})();
