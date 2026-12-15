// Quiz v2 (QUIZ.md): rounds, question types, rewards, routes. Rules live in quiz-logic.js.
const quiz = get('quiz');
const atlasHero = document.querySelector('.hero');
const quizBoard = get('quiz-board');
const quizScreen = get('qz-screen');
const L = QuizLogic;
const S = quizStore.state;
const bank = typeof atlasQuizBank==='undefined' ? {items:[],stats:{},versus:{},ui:{}} : atlasQuizBank;
const quizMarkers = ['🔴','🔷','🟩','⭐'];
const quizRoundSize = 8;
const quizCards = new Map(catalog.filter(({item})=>item.id).map(entry=>[entry.item.id,entry]));
const quizAllIds = q => [q.answer,q.card,q.left,q.right,...(q.wrong ?? []),...(q.others ?? []),...(q.order ?? []),...(q.baskets ?? []).flatMap(b=>b.cards)].filter(Boolean);
const quizItems = bank.items.filter(q=>quizAllIds(q).every(id=>quizCards.has(id)));
const quizById = new Map(quizItems.map(q=>[q.id,q]));
const quizStats = bank.stats ?? {};
const quizPlace = id => shelfRoute(quizCards.get(id).location.id);
const quizEntryRoot = entry => { const route = shelfRoute(entry.location.id); return routeTrail(route)[0] ?? route; };
const quizRootOfCard = id => quizEntryRoot(quizCards.get(id));
const quizInScope = (section,filter) => !filter || section===filter || routeTrail(section).includes(filter);
let quizRound = null;
let quizMode = 'home';

const shuffled = list => L.shuffle(list,Math.random);
// Every spoken quiz line is a recorded clip (QUIZ.md, Voice): bank lines by text (atlasHeadingNarration),
// the screens' own lines by id ('qz-…' in atlasSupplementalNarration, dist/feature-voice.js). The publisher's
// feature narration records them all; a missing one is a release error, reported here, never another voice.
const quizMissing = new Set();
const quizNoClip = track => { if (!quizMissing.has(track)) { quizMissing.add(track); console.error('Wonder Atlas: no recorded narration for '+track); } return null; };
const quizLine = text => !text ? null : atlasHeadingNarration[text] ? 'heading:'+text : quizNoClip('heading:'+text);
const quizClip = id => window.FeatureVoice?.has(id) ? id : quizNoClip(id);
const quizSection = route => route && Object.prototype.hasOwnProperty.call(atlasSectionNarration,route) ? 'section:'+route : route ? quizNoClip('section:'+route) : null;
const quizUi = key => quizLine(bank.ui[key]);
const quizCard = id => quizCards.get(id).item;
const quizAnswer = q => q.type==='truefalse' ? (q.truth ? 'yes' : 'no') : q.answer ?? q.card;
const quizLeader = q => q.type==='truefalse' || q.type==='listen' ? q.card : q.type==='order' ? q.order[0] : q.type==='sort' ? q.baskets[0].cards[0] : q.answer ?? q.card;
const quizPick = list => list[Math.floor(Math.random()*list.length)];
const quizToday = () => L.localDate();
const quizReduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Speak a list of clips in turn; then() runs once they have all finished (or failed).
let quizSpeech = {queue:[],token:0,current:'',then:null};
function quizSpeak(ids,then=null) {
  quizSpeech = {queue:ids.filter(Boolean),token:quizSpeech.token+1,current:'',then};
  quizNextClip(quizSpeech.token);
}
function quizNextClip(token) {
  if (token!==quizSpeech.token || quiz.hidden) return;
  const id = quizSpeech.queue.shift();
  if (!id) { quizSpeech.current = ''; const then = quizSpeech.then; quizSpeech.then = null; if (then) then(); return; }
  quizSpeech.current = id;
  playTrack(id,true,true).then(played=>{ if (!played && token===quizSpeech.token && activeTrack===id) quizNextClip(token); });
}
audioPlayer.addEventListener('ended',()=>{
  if (quizSpeech.current && activeTrack===quizSpeech.current) quizNextClip(quizSpeech.token);
});
const pipLine = (keys,pose) => { quizMascot.pose(pose); return quizUi(quizPick(keys)); };

// ----- Making questions -----
function quizPool(filter) { return quizItems.filter(q=>quizInScope(q.section,filter)); }
function quizScopeCards(filter) { return [...quizCards.keys()].filter(id=>quizInScope(quizPlace(id),filter)); }
function quizGenVersus(filter,level) {
  const ids = quizScopeCards(filter).filter(id=>quizStats[id]);
  if (ids.length<2) return null;
  const v = L.makeVersus(quizStats,ids,level,Math.random);
  if (!v) return null;
  const asks = bank.versus[v.stat] ?? bank.versus.size;
  return {id:'v:'+v.stat+':'+v.a+':'+v.b,type:'versus',level,skill:'compare',ask:asks[v.ask],answer:v.answer,left:v.a,right:v.b,stat:v.stat,section:quizPlace(v.a),gen:true};
}
function quizGenLineup(filter) {
  const ids = shuffled(quizScopeCards(filter).filter(id=>L.statValue(quizStats[id],'size')>0));
  const chosen = [];
  for (const id of ids) {
    if (chosen.every(other=>{ const a = L.statValue(quizStats[id],'size'), b = L.statValue(quizStats[other],'size'); return Math.max(a,b)/Math.min(a,b)>=1.3; })) chosen.push(id);
    if (chosen.length===3) break;
  }
  if (chosen.length<3) return null;
  chosen.sort((a,b)=>L.statValue(quizStats[a],'size')-L.statValue(quizStats[b],'size'));
  return {id:'o:'+chosen.join(':'),type:'order',level:3,skill:'compare',ask:bank.ui.sizeOrder,order:chosen,stat:'size',section:quizPlace(chosen[0]),gen:true};
}
const quizTypes = () => L.unlockedTypes(L.levelFor(S.xp));

function quizBuild(mode,filter) {
  const pool = quizPool(filter), types = quizTypes(), rnd = Math.random;
  const round = {mode,filter,index:0,stars:0,xp:0,combo:0,bestCombo:0,rights:0,firsts:0,questions:[],used:{},run:0,reveals:0,
    level:S.hubLevel[filter || 'mix'] ?? 1,size:quizRoundSize,start:S.rounds,over:false,answered:[]};
  if (mode==='daily') {
    const day = L.rng(L.hash('daily:'+quizToday()));
    round.list = L.shuffle(quizItems.filter(q=>q.level<=2+Math.floor(L.levelFor(S.xp)/6)),day).slice(0,5);
    round.size = round.list.length;
  } else if (mode==='review') {
    round.list = shuffled(quizItems.filter(q=>L.isDue(S.questions[q.id],S.rounds))).slice(0,8);
    round.size = round.list.length;
  } else if (mode==='lightning') {
    round.size = 0; round.seconds = 60; round.pool = quizItems.filter(q=>q.type==='pick');
  } else if (pool.length) {
    round.boss = L.pickBoss(pool,types,rnd);
    round.reviews = shuffled(pool.filter(q=>L.isDue(S.questions[q.id],S.rounds))).slice(0,2);
  }
  round.pool = round.pool ?? pool;
  return round;
}
function quizNext(round) {
  const rnd = Math.random;
  if (round.list) return round.list[round.index] ?? null;
  if (round.mode==='lightning') {
    const open = round.pool.filter(q=>!round.used[q.id]);
    const gen = quizGenVersus('',L.levelFor(S.xp)>3 ? 3 : 1+(round.index%2));
    return gen && (rnd()<.4 || !open.length) ? gen : open.length ? quizPick(open) : (round.used = {}, quizPick(round.pool));
  }
  const last = round.index===round.size-1;
  if (last && round.boss && !round.used[round.boss.id]) return {...round.boss,boss:true};
  if ((round.index===2 || round.index===5) && round.reviews?.length) { const q = round.reviews.shift(); if (!round.used[q.id]) return q; }
  const types = quizTypes();
  const stats = Object.keys(quizStats).length;
  if (stats && types.includes('versus') && rnd()<.3) { const gen = quizGenVersus(round.filter,round.level); if (gen && !round.used[gen.id]) return gen; }
  if (stats && types.includes('order') && rnd()<.1) { const gen = quizGenLineup(round.filter); if (gen && !round.used[gen.id]) return gen; }
  return L.pickNext(round.pool,round.level,round.used,types,rnd) ?? quizGenVersus(round.filter,round.level);
}

// ----- Header, screens -----
function quizScreenIs(name) { quizMode = name; quiz.dataset.screen = name; get('qz-leave').hidden = name==='home'; }
function renderQuizHeader() {
  const level = L.levelFor(S.xp), rank = L.rankFor(level);
  const into = S.xp-L.xpForLevel(level), need = L.xpForLevel(level+1)-L.xpForLevel(level);
  const badge = get('qz-level');
  badge.innerHTML = '<span class="qz-rank-icon" aria-hidden="true">'+rank.icon+'</span><span class="qz-xp" aria-hidden="true"><i style="width:'+Math.round(100*into/need)+'%"></i></span><b aria-hidden="true">'+level+'</b>';
  badge.setAttribute('aria-label',rank.name+', level '+level);
  const stars = get('quiz-stars');
  stars.querySelector('b').textContent = S.stars;
  stars.setAttribute('aria-label',S.stars+(S.stars===1?' star':' stars'));
}
function renderQuizCombo() {
  const combo = get('qz-combo'), n = quizRound?.combo ?? 0;
  combo.hidden = n<2;
  combo.querySelector('b').textContent = n;
  combo.classList.toggle('hot',n>=5);
}
function renderQuizPath() {
  const round = quizRound;
  get('qz-path').hidden = !round || round.mode==='lightning';
  if (!round || round.mode==='lightning') return;
  get('qz-path').innerHTML = Array.from({length:round.size},(_,i)=>{
    const state = i<round.index || (i===round.index && round.done) ? 'done' : i===round.index ? 'now' : '';
    const last = i===round.size-1 && round.boss;
    return '<li class="'+state+(last?' boss':'')+'" aria-label="Question '+(i+1)+(state==='done'?', done':state==='now'?', now':'')+'">'+
      '<span aria-hidden="true">'+(last?'🚩':'🐾')+'</span></li>';
  }).join('');
}
// A quiet report control for the question on screen (see feedback.js).
get('qz-actions').appendChild(window.AtlasReport.button(()=>{
  const q = quizRound?.q;
  if (!q || get('qz-actions').hidden) return null;
  const img = document.querySelector('#qz-subject img, #qz-explain img');
  return {kind:'quiz', id:q.id, title:q.ask, text:[q.ask,q.why].filter(Boolean).join(' '),
    image:img?.getAttribute('src'), alt:img?.getAttribute('alt')};
},{noun:'question',className:'quiz-report'}));
function quizShowRound(show) {
  for (const id of ['qz-ask','quiz-board','qz-actions']) get(id).hidden = !show;
  quizScreen.hidden = show;
  if (!show) get('qz-explain').hidden = true;
}

// ----- Question screen -----
function quizTile(id,i,extra='') {
  if (id==='yes' || id==='no') {
    return '<button type="button" class="qz-tile qz-yesno '+id+'" data-card="'+id+'" aria-pressed="false" aria-label="'+(id==='yes'?'Yes, thumbs up':'No, thumbs down')+'">'+
      '<span class="qz-thumb" aria-hidden="true">'+(id==='yes'?'👍':'👎')+'</span><span class="qz-marker" aria-hidden="true">'+quizMarkers[i]+'</span><span class="qz-badge" aria-hidden="true"></span></button>';
  }
  const item = quizCard(id);
  return '<button type="button" class="qz-tile'+extra+'" data-card="'+esc(id)+'" aria-pressed="false" aria-label="'+esc(item.name)+'">'+
    picture(photo(item),'','qz-art')+'<span class="qz-marker" aria-hidden="true">'+quizMarkers[i]+'</span>'+
    '<span class="qz-name qz-words">'+esc(item.name)+'</span><span class="qz-badge" aria-hidden="true"></span></button>';
}
function quizWrongFor(q,answer,count) {
  const skip = new Set([answer,...(q.alsoTrue ?? [])]);
  const home = quizCards.get(answer);
  const pool = [...quizCards.values()].filter(entry=>entry.location===home.location && !skip.has(entry.item.id));
  const ordered = q.level===1 ? shuffled(pool) :
    [...shuffled(pool.filter(entry=>entry.topic===home.topic)),...shuffled(pool.filter(entry=>entry.topic!==home.topic))];
  return ordered.slice(0,count).map(entry=>entry.item.id);
}
function quizChoices(q) {
  if (q.type==='odd') return shuffled([q.answer,...q.others]);
  if (q.type==='truefalse') return ['yes','no'];
  if (q.type==='versus') return shuffled([q.left,q.right]);
  const answer = quizAnswer(q);
  const count = (q.level===1 ? 3 : 4)-1;
  return shuffled([answer,...(q.wrong ? shuffled(q.wrong).slice(0,count) : quizWrongFor(q,answer,count))]);
}
function quizSubjectHtml(q) {
  if (q.type==='closeup') {
    const [x,y,w,h] = q.crop;
    const art = photo(quizCard(q.answer));
    return '<div class="qz-closeup" style="background-image:url(&quot;'+esc(art?.file)+'&quot;);background-size:'+
      (100/w)+'% '+(100/h)+'%;background-position:'+(w<1?100*x/(1-w):0)+'% '+(h<1?100*y/(1-h):0)+'%"></div>';
  }
  if (q.type==='truefalse') return '<div class="qz-subject-card">'+picture(photo(quizCard(q.card)),'','qz-subject-art')+'</div>';
  if (q.type==='listen') return '<button type="button" class="qz-round qz-listen-clip" data-quiz-clip aria-label="Hear the clip" title="Hear the clip"><span aria-hidden="true">👂</span></button>';
  return '';
}
function renderQuizQuestion(narrate=true) {
  const round = quizRound;
  const q = quizNext(round);
  if (!q) { renderQuizEnd(); return; }
  round.q = q; round.used[q.id] = true;
  Object.assign(round,{choices:null,selected:null,seq:[],placed:{},locked:new Set(),step:0,misses:0,done:false,shownAnswer:false});
  quizShowRound(true);
  renderQuizPath(); renderQuizHeader(); renderQuizCombo();
  get('quiz-question').textContent = q.ask;
  const subject = get('qz-subject');
  const html = quizSubjectHtml(q);
  subject.hidden = !html;
  subject.innerHTML = html;
  quizBoard.dataset.type = q.type;
  if (q.type==='order') {
    round.choices = shuffled(q.order);
    quizBoard.className = 'qz-board qz-order qz-count-'+Math.min(round.choices.length,4);
    quizBoard.innerHTML = round.choices.map((id,i)=>quizTile(id,i)).join('');
  } else if (q.type==='sort') {
    round.choices = shuffled(q.baskets.flatMap(b=>b.cards));
    quizBoard.className = 'qz-board qz-sort';
    renderQuizSort();
  } else {
    round.choices = quizChoices(q);
    quizBoard.className = 'qz-board qz-count-'+round.choices.length;
    quizBoard.innerHTML = round.choices.map((id,i)=>quizTile(id,i)).join('');
  }
  get('qz-check').hidden = true;
  get('quiz-next').hidden = true;
  get('qz-hint').hidden = round.mode==='lightning';
  get('qz-hint').disabled = false;
  get('qz-explain').hidden = true;
  get('quiz-feedback').textContent = '';
  window.AtlasReport.refresh();
  if (q.boss) { quizSfx.play('boss'); quizMascot.pose('gasp',1800); }
  if (narrate) playQuizQuestion();
}
function playQuizQuestion() {
  const q = quizRound?.q;
  if (!q) return;
  const clip = quizLine(q.ask);
  get('quiz-replay').classList.toggle('quiz-needs-audio',!clip);
  const lead = q.boss ? quizUi('boss') : null;
  if (q.type==='truefalse') quizSpeak([lead,clip,quizLine(q.say)]);
  else if (q.type==='listen') quizSpeak([lead,clip],()=>playQuizClip());
  else quizSpeak([lead,clip]);
}
// The middle of a card's own narration, no extra recording: skip the spoken title (measured from the
// title's own heading clip) and stop after 9 seconds.
const quizTitleLength = new Map();
function quizTitleSeconds(name) {
  return new Promise(done=>{
    if (quizTitleLength.has(name)) { done(quizTitleLength.get(name)); return; }
    const file = atlasHeadingNarration[name];
    let settled = false;
    const finish = seconds=>{ if (settled) return; settled = true; quizTitleLength.set(name,seconds); done(seconds); };
    if (!file) { finish(3); return; }
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.addEventListener('loadedmetadata',()=>finish(Number.isFinite(probe.duration) ? Math.min(4,probe.duration+.25) : 3));
    probe.addEventListener('error',()=>finish(3));
    setTimeout(()=>finish(3),1500);
    try { probe.src = titleAudioSource(file); } catch { finish(3); }
  });
}
let quizClipStop = 0;
function playQuizClip() {
  const q = quizRound?.q;
  if (!q || q.type!=='listen') return;
  const item = quizCard(q.card), track = 'entry-'+item.track;
  quizTitleSeconds(item.name).then(skip=>{
    if (quizRound?.q!==q) return;
    playTrack(track,true,true).then(()=>{ try { if (audioPlayer.currentTime<skip) audioPlayer.currentTime = skip; } catch {} }).catch(()=>{});
    clearTimeout(quizClipStop);
    quizClipStop = setTimeout(()=>{ if (activeTrack===track && !audioPlayer.paused) audioPlayer.pause(); },9000+skip*1000);
  });
}
function renderQuizSort() {
  const round = quizRound, q = round.q;
  const tray = round.choices.filter(id=>round.placed[id]===undefined);
  quizBoard.innerHTML = '<div class="qz-baskets">'+q.baskets.map((basket,i)=>{
    const first = quizCard(basket.cards[0]);
    const inside = round.choices.filter(id=>round.placed[id]===i);
    return '<div class="qz-basket" data-basket="'+i+'" role="button" tabindex="0" aria-label="Basket: '+esc(basket.label)+'">'+picture(photo(first),'','qz-basket-art')+
      '<span class="qz-basket-label qz-words">'+esc(basket.label)+'</span><span class="qz-basket-items">'+
      inside.map(id=>'<button type="button" class="qz-chip" data-unplace="'+esc(id)+'"'+(round.locked.has(id)?' disabled':'')+' aria-label="Take '+esc(quizCard(id).name)+' back">'+picture(photo(quizCard(id)),'','qz-chip-art')+'</button>').join('')+
      '</span></div>';
  }).join('')+'</div><div class="qz-tray qz-count-'+Math.min(Math.max(tray.length,2),4)+'">'+
    tray.map((id,i)=>quizTile(id,round.choices.indexOf(id)%4,' qz-mini')).join('')+'</div>';
  const chosen = round.selected;
  if (chosen) for (const tile of quizBoard.querySelectorAll('.qz-tile')) tile.setAttribute('aria-pressed',String(tile.dataset.card===chosen));
  get('qz-check').hidden = tray.length>0;
}
function renderQuizEmpty() {
  quizScreenIs('round'); quizShowRound(true);
  get('qz-path').innerHTML = ''; get('qz-subject').hidden = true;
  get('quiz-question').textContent = 'New questions are on the way.';
  quizBoard.className = 'qz-board'; quizBoard.removeAttribute('data-type');
  quizBoard.innerHTML = '<div class="qz-empty"><span aria-hidden="true">🦉📚</span></div>';
  for (const id of ['qz-check','quiz-next','qz-hint']) get(id).hidden = true;
  quizSpeak([quizClip('qz-empty')]);
}

// ----- Answering -----
const quizTileFor = id => quizBoard.querySelector('[data-card="'+CSS.escape(id)+'"]');
function quizTap(tile) {
  const round = quizRound, q = round.q;
  if (round.done || tile.disabled) return;
  quizSfx.play('tap'); quizSfx.unlock();
  const id = tile.dataset.card;
  if (q.type==='order') {
    const at = round.seq.indexOf(id);
    if (at>=0) round.seq.splice(at,1); else round.seq.push(id);
    for (const other of quizBoard.querySelectorAll('.qz-tile')) {
      const n = round.seq.indexOf(other.dataset.card)+1;
      other.setAttribute('aria-pressed',String(n>0));
      other.querySelector('.qz-badge').textContent = n ? String(n) : '';
    }
    get('qz-check').hidden = round.seq.length<round.choices.length;
    quizSpeak([quizLine(quizCard(id).name)]);
    return;
  }
  round.selected = id;
  if (q.type==='sort') { renderQuizSort(); quizSpeak([quizLine(quizCard(id).name)]); return; }
  for (const other of quizBoard.querySelectorAll('.qz-tile')) other.setAttribute('aria-pressed',String(other===tile));
  get('qz-check').hidden = false;
  quizMascot.pose('listen',900);
  if (id==='yes' || id==='no') quizSpeak([quizClip(id==='yes' ? 'qz-yes' : 'qz-no')]); else quizSpeak([quizLine(quizCard(id).name)]);
  if (round.mode==='lightning') checkQuizAnswer();
}
function quizBasketTap(index) {
  const round = quizRound;
  if (round.q?.type==='sort') quizSpeak([quizLine(round.q.baskets[index]?.label)]);
  if (round.done || round.selected==null || round.q.type!=='sort') return;
  round.placed[round.selected] = index;
  round.selected = null;
  quizSfx.play('tap');
  renderQuizSort();
}
function quizUnplace(id) {
  const round = quizRound;
  if (round.done || round.locked.has(id)) return;
  delete round.placed[id];
  renderQuizSort();
}
function quizIsRight() {
  const round = quizRound, q = round.q;
  if (q.type==='order') return round.seq.join()===q.order.join();
  if (q.type==='sort') return round.choices.every(id=>q.baskets[round.placed[id]]?.cards.includes(id));
  return round.selected===quizAnswer(q);
}
function checkQuizAnswer() {
  const round = quizRound, q = round.q;
  if (round.done || (q.type==='sort' ? false : q.type==='order' ? round.seq.length<round.choices.length : !round.selected)) return;
  get('qz-check').hidden = true;
  if (quizIsRight()) { solveQuizQuestion(); return; }
  round.misses++;
  quizSfx.play('wrong');
  if (round.combo>0) { round.combo = 0; renderQuizCombo(); }
  if (round.mode==='lightning') { finishQuizQuestion(0,false); return; }
  if (q.type==='order') {
    for (const tile of quizBoard.querySelectorAll('.qz-tile')) { tile.classList.add('qz-wrong'); setTimeout(()=>tile.classList.remove('qz-wrong'),500); }
    round.seq = round.locked.size ? q.order.filter(id=>round.locked.has(id)) : [];
    for (const tile of quizBoard.querySelectorAll('.qz-tile')) {
      const n = round.seq.indexOf(tile.dataset.card)+1;
      tile.setAttribute('aria-pressed',String(n>0)); tile.querySelector('.qz-badge').textContent = n ? String(n) : '';
    }
  } else if (q.type==='sort') {
    for (const id of round.choices) if (!q.baskets[round.placed[id]]?.cards.includes(id) && !round.locked.has(id)) delete round.placed[id];
    renderQuizSort();
  } else {
    const tile = quizTileFor(round.selected);
    tile.disabled = true; tile.setAttribute('aria-pressed','false'); tile.classList.add('qz-wrong');
    round.selected = null;
  }
  quizHintStep(true);
}
// Hint steps (QUIZ.md, Answering): 1 the spoken hint, 2 one wrong choice goes away (or one is placed), 3 the answer is shown.
function quizHintStep(afterMiss) {
  const round = quizRound, q = round.q;
  round.step++;
  quizMascot.pose(afterMiss ? 'oops' : 'think');
  if (round.step>=3) { revealQuizAnswer(); return; }
  if (round.step===2) {
    if (!quizFadeOne()) { revealQuizAnswer(); return; }
  }
  get('quiz-feedback').textContent = q.hint && round.step===1 ? q.hint : 'Try again.';
  quizSpeak([afterMiss ? pipLine(['pipOops1','pipOops2','pipOops3'],'oops') : pipLine(['pipHint1','pipHint2'],'think'),
    round.step===1 ? (quizLine(q.hint) ?? quizLine(q.ask)) : null]);
}
function quizFadeOne() {
  const round = quizRound, q = round.q;
  if (q.type==='order') {
    const keep = q.order.filter(id=>round.locked.has(id));
    const next = q.order.find(id=>!round.locked.has(id));
    round.locked.add(next); round.seq = q.order.filter(id=>round.locked.has(id));
    for (const tile of quizBoard.querySelectorAll('.qz-tile')) {
      const n = round.seq.indexOf(tile.dataset.card)+1;
      tile.setAttribute('aria-pressed',String(n>0)); tile.querySelector('.qz-badge').textContent = n ? String(n) : '';
      if (round.locked.has(tile.dataset.card)) { tile.disabled = true; tile.classList.add('qz-shown'); }
    }
    return round.locked.size<q.order.length && keep.length<q.order.length;
  }
  if (q.type==='sort') {
    const id = round.choices.find(card=>round.placed[card]===undefined || (!round.locked.has(card) && !q.baskets[round.placed[card]].cards.includes(card)));
    if (!id) return false;
    round.placed[id] = q.baskets.findIndex(b=>b.cards.includes(id)); round.locked.add(id);
    renderQuizSort();
    return round.choices.some(card=>round.placed[card]===undefined);
  }
  const remaining = [...quizBoard.querySelectorAll('.qz-tile:not([disabled])')];
  const fade = shuffled(remaining.filter(tile=>tile.dataset.card!==quizAnswer(q)))[0];
  if (fade) { fade.disabled = true; fade.classList.add('qz-faded'); }
  return quizBoard.querySelectorAll('.qz-tile:not([disabled])').length>1;
}
function solveQuizQuestion() {
  const round = quizRound, q = round.q;
  const used = round.step;
  const first = used===0 && round.misses===0;
  if (q.type==='sort' || q.type==='order') { for (const tile of quizBoard.querySelectorAll('.qz-tile')) tile.classList.add('qz-right'); }
  else { const tile = quizTileFor(round.selected); tile.classList.add('qz-right'); tile.querySelector('.qz-badge').textContent = '★'.repeat(Math.max(1,L.starsFor(used,false))); }
  quizSfx.play('right'); quizSfx.play('star',L.starsFor(used,false));
  finishQuizQuestion(L.starsFor(used,q.boss),first);
}
function revealQuizAnswer() {
  const round = quizRound, q = round.q;
  round.shownAnswer = true;
  quizSfx.play('reveal');
  if (q.type==='order') { round.seq = q.order.slice(); for (const tile of quizBoard.querySelectorAll('.qz-tile')) { const n = q.order.indexOf(tile.dataset.card)+1; tile.querySelector('.qz-badge').textContent = n; tile.classList.add('qz-shown'); } }
  else if (q.type==='sort') { for (const id of round.choices) round.placed[id] = q.baskets.findIndex(b=>b.cards.includes(id)); renderQuizSort(); }
  else quizTileFor(quizAnswer(q))?.classList.add('qz-shown');
  finishQuizQuestion(0,false);
}
function quizRecord(q,first) {
  if (q.gen) return;
  S.questions[q.id] = L.reviewUpdate(S.questions[q.id],first,S.rounds);
}
function finishQuizQuestion(earned,first) {
  const round = quizRound, q = round.q;
  round.done = true;
  quizRecord(q,first);
  round.answered.push(q);
  round.stars += earned;
  S.stars += earned;
  if (earned>0) round.rights++;
  if (q.boss) { round.bossWon = earned>0; round.bossPerfect = earned>=6; }
  if (first) {
    round.firsts++; round.combo++; round.bestCombo = Math.max(round.bestCombo,round.combo);
    for (const id of quizAllIds(q)) if (quizCards.has(id) && id===quizLeader(q)) S.wins[id] = (S.wins[id] ?? 0)+1;
    if (round.combo===3 || round.combo===5 || round.combo===10) { quizSfx.play('combo'); if (round.combo===10) quizRewards.burst(1.3); }
  } else if (earned===0) round.combo = 0;
  const adjusted = L.adjustLevel(round.level,first ? round.run+1 : 0,earned===0 ? round.reveals+1 : round.reveals);
  round.level = adjusted.level; round.run = adjusted.run; round.reveals = adjusted.reveals;
  const gained = L.answerXp(earned,round.combo);
  round.xp += gained; S.xp += gained;
  quizStore.save();
  renderQuizHeader(); renderQuizPath(); renderQuizCombo();
  get('qz-hint').hidden = true; get('qz-check').hidden = true;
  if (round.mode==='lightning') { round.scored = (round.scored ?? 0)+(earned>0 ? 1 : 0); get('qz-timer').dataset.score = round.scored; setTimeout(()=>{ if (quizRound===round && !round.over) { round.index++; renderQuizQuestion(false); } },350); return; }
  for (const tile of quizBoard.querySelectorAll('.qz-tile')) {
    tile.disabled = true;
    if (!tile.classList.contains('qz-right') && !tile.classList.contains('qz-shown') && q.type!=='order' && q.type!=='sort') tile.classList.add('qz-faded');
  }
  quizMascot.pose(earned>0 ? (round.combo>=5 ? 'dance' : 'cheer') : 'think',2000);
  renderQuizExplain(q,earned);
  const next = get('quiz-next');
  next.hidden = false;
  next.setAttribute('aria-label',round.index===round.size-1 ? 'Finish' : 'Next question');
  const index = round.index;
  // The result ends by repeating the answer (a card's name, or yes/no), so it is the last thing heard.
  const answer = q.type==='order' || q.type==='sort' ? null : quizAnswer(q);
  const again = answer==='yes' || answer==='no' ? quizClip(answer==='yes' ? 'qz-yes' : 'qz-no') : answer && quizCards.has(answer) ? quizLine(quizCard(answer).name) : null;
  const clips = (earned>0 ? [pipLine(['pipRight1','pipRight2','pipRight3'],'cheer'),quizLine(q.why)] : [quizUi('reveal'),quizLine(q.why)]).concat(again ? [again] : []);
  quizSpeak(clips,()=>{ if (earned>0) setTimeout(()=>{ if (quizRound===round && round.index===index && round.done && !quiz.hidden && !pictureReader.open && !round.over) nextQuizQuestion(); },1500); });
}
// A reference picture (child, house) drawn to the same scale as the line-up.
const quizRef = (icon,share)=>'<figure class="qz-stand"><span class="qz-stand-art kid" style="font-size:'+Math.max(9,Math.round(150*share))+'px">'+icon+'</span></figure>';
function quizBars(q) {
  const [a,b] = [q.left,q.right], stat = q.stat;
  const va = L.statValue(quizStats[a],stat), vb = L.statValue(quizStats[b],stat), top = Math.max(va,vb);
  const row = (id,value)=>'<div class="qz-bar-row'+(id===q.answer?' win':'')+'">'+picture(photo(quizCard(id)),'','qz-bar-art')+
    '<span class="qz-bar"><i style="width:'+Math.max(3,Math.round(100*value/top))+'%"></i></span><b class="qz-words">'+esc(L.formatStat(stat,value))+'</b></div>';
  if (stat==='size' || stat==='length' || stat==='height') {
    const child = 1.15, house = 8, big = Math.max(L.statValue(quizStats[a],'size'),L.statValue(quizStats[b],'size'))>=4, ref = Math.max(L.statValue(quizStats[a],'size'),L.statValue(quizStats[b],'size'),big ? house : child);
    const stand = (id,value)=>'<figure class="qz-stand"><span class="qz-stand-art" style="height:'+Math.max(10,Math.round(100*value/ref))+'%">'+picture(photo(quizCard(id)),'','qz-stand-img')+'</span></figure>';
    return '<div class="qz-lineup" aria-hidden="true">'+stand(a,L.statValue(quizStats[a],'size'))+quizRef('🧒',child/ref)+(big ? quizRef('🏠',house/ref) : '')+stand(b,L.statValue(quizStats[b],'size'))+'</div>'+row(a,va)+row(b,vb);
  }
  return row(a,va)+row(b,vb);
}
function renderQuizExplain(q,earned) {
  const lead = quizCard(quizLeader(q));
  const explain = get('qz-explain');
  const why = q.why ?? (q.type==='versus' ? '' : '');
  explain.innerHTML = '<div class="qz-why">'+(q.type==='versus' && q.stat ? '<div class="qz-compare">'+quizBars(q)+'</div>' : picture(photo(lead),'','qz-why-art'))+
    '<button type="button" class="qz-round qz-small" data-quiz-why aria-label="Hear why" title="Hear why"'+(q.why?'':' hidden')+'><span aria-hidden="true">🔊</span></button>'+
    '<p class="qz-words">'+esc(why)+'</p></div>'+
    '<button type="button" class="qz-see" data-quiz-see="'+esc(lead.id)+'" aria-label="Go see '+esc(lead.name)+'"><span aria-hidden="true">🔍</span></button>';
  explain.hidden = false;
  get('quiz-feedback').textContent = (earned ? 'You got it! '+earned+(earned===1?' star. ':' stars. ') : 'This is the one. ')+why;
}
function nextQuizQuestion() {
  const round = quizRound;
  if (!round || round.over) return;
  if (round.index>=round.size-1) { round.index = round.size; renderQuizEnd(); return; }
  round.index++;
  renderQuizQuestion();
  get('quiz-replay').focus({preventScroll:true});
}

// ----- End of a round: XP, journey, chest, streak -----
let quizTimer = 0;
function quizStop() { clearInterval(quizTimer); quizTimer = 0; quizRewards.close(); }
function quizRoundRoot(round) {
  if (round.filter) return routeTrail(round.filter)[0] ?? round.filter;
  const id = round.boss ? quizLeader(round.boss) : quizAllIds(round.q ?? {})[0];
  return id && quizCards.has(id) ? quizRootOfCard(id) : null;
}
async function renderQuizEnd() {
  const round = quizRound;
  if (round.over && round.ended) return;
  round.over = true; round.ended = true; clearInterval(quizTimer);
  quizPassport(round);
  const before = L.levelFor(S.xp);
  const lightning = round.mode==='lightning';
  const possible = lightning ? 0 : round.size*3;
  if (!lightning) { S.xp += L.ROUND_XP+(round.bossWon ? L.BOSS_XP : 0); }
  S.rounds++;
  const root = quizRoundRoot(round);
  if (root && !lightning && round.mode!=='review') S.journey[root] = Math.min(L.JOURNEY_STAGES,(S.journey[root] ?? 0)+1);
  const key = round.filter || 'mix';
  const playedLevel = S.hubLevel[key] ?? 1;
  S.hubLevel[key] = round.level;
  if (round.filter && round.stars>=possible/2) L.addSectionLevel(S,round.filter,playedLevel);
  S.bestCombo = Math.max(S.bestCombo,round.bestCombo);
  let streak = null;
  if (round.mode==='daily') { S.daily = L.completeDaily(S.daily,quizToday()); streak = S.daily.streak; }
  if (lightning) S.lightningBest = Math.max(S.lightningBest,round.scored ?? 0);
  quizStore.save();
  const after = L.levelFor(S.xp);
  quizShowRound(false);
  quizScreen.hidden = false;
  get('qz-path').hidden = true; get('qz-combo').hidden = true; get('qz-timer').hidden = true;
  get('quiz-question').textContent = 'You finished!';
  renderQuizHeader();
  quizScreenIs('end');
  const score = lightning ? '⚡ '+(round.scored ?? 0) : '⭐ '+round.stars;
  const best = lightning ? '<p class="qz-best qz-words">Best: '+S.lightningBest+'</p>' : '';
  quizScreen.innerHTML = '<div class="qz-end"><p class="qz-end-stars" aria-label="'+(lightning ? (round.scored ?? 0)+' answers' : round.stars+' of '+possible+' stars')+'">'+score+'</p>'+best+
    (streak ? '<p class="qz-streak" aria-label="'+streak+' day streak"><span aria-hidden="true">🔥</span> '+streak+'</p>' : '')+
    (root && !lightning ? quizJourneyStrip(root) : '')+
    '<div class="qz-end-actions"><button type="button" class="qz-round qz-again" data-quiz-again aria-label="Play again" title="Play again"><span aria-hidden="true">↻</span></button>'+
    '<a class="qz-round qz-small qz-home" href="#quiz" aria-label="Quiz home" title="Quiz home"><span aria-hidden="true">🏠</span></a></div></div>';
  quizSfx.play('win'); quizRewards.burst(round.stars>=possible*.8 ? 1.5 : 1); quizMascot.pose('dance',2500);
  quizSpeak([quizUi('pipDone'),quizClip('qz-done')]);
  if (after>before) await quizRewards.levelUp(after);
  if (lightning && (round.scored ?? 0)<3) return;
  if (round.mode==='review' && !round.list.length) return;
  const chestRoot = root ?? (quizCards.size ? quizRootOfCard(quizPick([...quizCards.keys()])) : null);
  if (chestRoot && !quiz.hidden && quizRound===round) { await quizRewards.chest(chestRoot,round.bossPerfect ? 'rare' : null); renderQuizHeader(); }
  quizScreen.querySelector('[data-quiz-again]')?.focus({preventScroll:true});
}
function quizJourneyStrip(root) {
  const stage = L.journeyStage(S.journey[root] ?? 0);
  return '<ol class="qz-journey" aria-label="Journey, stage '+stage+' of '+L.JOURNEY_STAGES+'">'+Array.from({length:L.JOURNEY_STAGES},(_,i)=>
    '<li class="'+(i<stage?'done':'')+((i+1)%4===0?' mark':'')+'" aria-hidden="true">'+(i===stage-1 ? '🦉' : (i+1)%4===0 ? (i===L.JOURNEY_STAGES-1 ? '🏆' : '🎁') : '·')+'</li>').join('')+'</ol>';
}

// Wonder Passport: a finished round records every section level it played, whatever the score.
// A section quiz is complete once each level its questions offer has been played; levels added
// later reopen it. Kept on the device in the passport store; quiz scoring is unchanged.
const quizPassportApi = window.WonderPassport;
function quizPassport(round) {
  const passport = quizPassportApi;
  if (!passport?.store) return;
  const sections = new Set();
  for (const {section,level} of passport.quizRoundLevels(round.answered)) if (passport.store.markQuizLevel(section,level)) sections.add(section);
  if (!sections.size) return;
  const offered = passport.quizLevelsOffered(quizItems);
  for (const sectionId of sections) {
    const levels = passport.store.quizLevels(sectionId);
    window.dispatchEvent(new CustomEvent('wonder-passport:quiz',{detail:{sectionId,levels,finished:passport.quizProgress(offered[sectionId],levels).finished}}));
  }
}
// Every section with quiz questions, in bank order: {id, levels, total, done, remaining, finished}.
function quizPassportSections() {
  const passport = quizPassportApi, offered = passport.quizLevelsOffered(quizItems);
  return Object.keys(offered).map(id=>({id,levels:offered[id],...passport.quizProgress(offered[id],passport.store.quizLevels(id))}));
}
if (quizPassportApi) quizPassportApi.quizSections = quizPassportSections;

// ----- Quiz home -----
const quizDestinations = () => atlasTaxonomy.roots.filter(root=>quizPool(root).length>=5 || quizScopeCards(root).filter(id=>quizStats[id]).length>=4);
const quizDueCount = () => quizItems.filter(q=>L.isDue(S.questions[q.id],S.rounds)).length;
const quizFighters = () => [...quizCards.keys()].filter(id=>L.canFight(quizStats[id]));
function quizHome() {
  quizStop(); quizRound = null;
  quizScreenIs('home'); quizShowRound(false);
  for (const id of ['qz-path','qz-combo','qz-timer']) get(id).hidden = true;
  get('quiz-question').textContent = 'Pick a game!';
  renderQuizHeader();
  const level = L.levelFor(S.xp), today = quizToday();
  const streak = L.streakOn(S.daily,today), doneToday = S.daily.lastDate===today, due = quizDueCount();
  const tile = (href,icon,label,extra='',locked='')=>locked ?
    '<span class="qz-mode locked" aria-label="'+label+', locked">'+'<span class="qz-mode-icon" aria-hidden="true">'+icon+'</span><span class="qz-lock" aria-hidden="true">🔒</span></span>' :
    '<a class="qz-mode" href="'+href+'" aria-label="'+label+'"><span class="qz-mode-icon" aria-hidden="true">'+icon+'</span>'+extra+'</a>';
  const stickersOwned = Object.keys(S.stickers).length;
  const modes = tile('#quiz/mix','🎲','Mystery mix')+
    tile('#quiz/daily','📅','Daily challenge',(streak ? '<b class="qz-flag">🔥 '+streak+'</b>' : '')+(doneToday ? '<b class="qz-check-mark">✅</b>' : ''))+
    (due ? tile('#quiz/review','🔁','Try again','<b class="qz-flag">'+due+'</b>') : '')+
    tile('#quiz/lightning','⚡','Lightning round','',level>=L.LIGHTNING_LEVEL ? '' : 'x')+
    (quizFighters().length>=4 ? tile('#quiz/showdown','🥊','Showdown') : '')+
    (window.TypeCore ? quizTypeFightTile() : '')+
    tile('#quiz/stickers','📖','Sticker book','<b class="qz-flag">'+stickersOwned+'</b>');
  const dests = quizDestinations().map(root=>{
    const first = [...quizCards.values()].find(entry=>quizEntryRoot(entry)===root && photo(entry.item));
    const stage = L.journeyStage(S.journey[root] ?? 0), reveals = L.journeyReveals(S.journey[root] ?? 0);
    const medals = Math.min(3,(S.sectionsDone[root] ?? []).length);
    return '<a class="qz-dest" href="#quiz/'+esc(root)+'" aria-label="'+esc(shelfWorlds.get(root).name)+'" style="--reveal:'+reveals+'">'+
      (first ? picture(photo(first.item),'','qz-dest-art') : '')+'<span class="qz-dest-name qz-words">'+esc(shelfWorlds.get(root).name)+'</span>'+
      '<span class="qz-dest-trail" aria-hidden="true">'+Array.from({length:L.JOURNEY_STAGES},(_,i)=>'<i class="'+(i<stage?'on':'')+'"></i>').join('')+'</span>'+
      '<span class="qz-medals" aria-hidden="true">'+'🏅'.repeat(medals)+(stage>=L.JOURNEY_STAGES ? '🏆' : '')+'</span></a>';
  }).join('');
  const champs = Object.entries(S.fighters).filter(([id,f])=>f.wins>0 && quizCards.has(id)).sort((a,b)=>b[1].wins-a[1].wins).slice(0,5);
  quizScreen.innerHTML = '<div class="qz-modes">'+modes+'</div>'+(dests ? '<div class="qz-dests">'+dests+'</div>' : '<div class="qz-empty"><span aria-hidden="true">🦉📚</span></div>')+
    (champs.length ? '<div class="qz-champs" aria-label="Champions"><span aria-hidden="true">🏆</span>'+champs.map(([id,f])=>
      '<span class="qz-champ">'+picture(photo(quizCard(id)),'','qz-champ-art')+'<b>'+f.wins+'</b></span>').join('')+'</div>' : '')+
    '<button type="button" class="qz-reset" data-quiz-reset>Reset quiz progress</button>';
  quizMascot.pose('idle');
}

// ----- Sticker book -----
function quizStickerBook() {
  quizStop(); quizRound = null;
  quizScreenIs('stickers'); quizShowRound(false);
  for (const id of ['qz-path','qz-combo','qz-timer']) get(id).hidden = true;
  get('quiz-question').textContent = 'Sticker book';
  renderQuizHeader();
  const pages = atlasTaxonomy.roots.map(root=>{
    const set = quizRewards.setFor(root);
    if (!set.length) return '';
    const got = set.filter(s=>S.stickers[s.key]>0).length;
    return '<section class="qz-page" aria-label="'+esc(shelfWorlds.get(root).name)+', '+got+' of '+set.length+'"><h3 class="qz-words">'+esc(shelfWorlds.get(root).name)+' '+got+'/'+set.length+'</h3><div class="qz-sticker-grid">'+
      set.map(s=>'<button type="button" class="qz-slot" data-sticker="'+esc(s.key)+'" aria-label="'+(S.stickers[s.key]>0 ? esc(quizCard(s.key).name) : 'Sticker not found yet')+'"'+(S.stickers[s.key]>0?'':' disabled')+'>'+quizRewards.stickerHtml(s,S.stickers[s.key] ?? 0)+'</button>').join('')+'</div></section>';
  }).join('');
  const sets = atlasTaxonomy.roots.flatMap(root=>quizRewards.setFor(root));
  const missing = sets.filter(s=>!(S.stickers[s.key]>0)).length;
  quizScreen.innerHTML = '<div class="qz-dust-bar"><span aria-label="'+S.dust+' sparkle dust"><span aria-hidden="true">✨</span> <b>'+S.dust+'</b></span>'+
    '<button type="button" class="qz-round" data-buy aria-label="Buy a mystery sticker with 50 sparkle dust" title="Buy a mystery sticker"'+(S.dust>=L.DUST_PRICE && missing ? '' : ' disabled')+'><span aria-hidden="true">🛍️</span></button></div>'+
    (pages || '<div class="qz-empty"><span aria-hidden="true">📖</span></div>');
  quizSpeak([quizClip('qz-stickers')]);
}
async function quizBuySticker() {
  const roots = atlasTaxonomy.roots.filter(root=>quizRewards.setFor(root).some(s=>!(S.stickers[s.key]>0)));
  if (!roots.length || S.dust<L.DUST_PRICE) return;
  const root = quizPick(roots);
  const result = L.buyMystery(S,quizRewards.setFor(root),Math.random);
  if (!result) return;
  quizStore.save(); quizSfx.play('reveal'); quizRewards.burst(1);
  await quizRewards.whenDone('<div class="qz-found">'+quizRewards.stickerHtml(result.sticker,1).replace('qz-sticker ','qz-sticker qz-big-sticker ')+'</div>','qz-found-view');
  quizStickerBook();
}

// ----- Showdown -----
let quizSd = null;
function quizShowdownPick() {
  quizStop(); quizRound = null; quizSd = null;
  quizScreenIs('showdown'); quizShowRound(false);
  for (const id of ['qz-path','qz-combo','qz-timer']) get(id).hidden = true;
  get('quiz-question').textContent = 'Pick your fighter!';
  renderQuizHeader();
  const fighters = quizFighters();
  if (fighters.length<4) { quizScreen.innerHTML = '<div class="qz-empty"><span aria-hidden="true">🥊🦉</span></div>'; return; }
  const offered = shuffled(fighters).slice(0,3);
  quizScreen.innerHTML = '<div class="qz-fighters">'+offered.map(id=>'<button type="button" class="qz-tile qz-fighter" data-fighter="'+esc(id)+'" aria-label="'+esc(quizCard(id).name)+'">'+
    picture(photo(quizCard(id)),'','qz-art')+'<span class="qz-name qz-words">'+esc(quizCard(id).name)+'</span></button>').join('')+
    '<button type="button" class="qz-tile qz-fighter qz-dice" data-fighter="" aria-label="Random fighter"><span class="qz-thumb" aria-hidden="true">🎲</span></button></div>';
  quizSpeak([quizUi('showdown')]);
}
function quizShowdownStart(id) {
  const fighters = quizFighters();
  id = id || quizPick(fighters);
  const mine = quizRootOfCard(id);
  const others = shuffled(fighters.filter(other=>other!==id));
  const near = others.filter(other=>quizRootOfCard(other)===mine);
  for (const opp of [...near,...others]) {
    const stats = L.showdownStats(quizStats[id],quizStats[opp],Math.random);
    if (stats) { quizSd = {a:id,b:opp,stats,i:0,right:0,wins:0,stars:0,picked:null,done:false}; S.fighters[id] = S.fighters[id] ?? {picked:0,wins:0}; S.fighters[id].picked++; quizShowdownRound(); return; }
  }
  quizShowdownPick();
}
const quizStatIcon = {size:'📏',length:'📏',height:'📏',weight:'⚖️',speed:'💨',lifespan:'⏳',jump:'🦘'};
function quizShowdownRound() {
  const sd = quizSd, stat = sd.stats[sd.i];
  sd.picked = null; sd.done = false;
  get('quiz-question').textContent = (bank.versus[stat] ?? bank.versus.size)[0];
  const side = (id,which)=>'<button type="button" class="qz-tile qz-fighter" data-pick="'+which+'" aria-pressed="false" aria-label="'+esc(quizCard(id).name)+'">'+picture(photo(quizCard(id)),'','qz-art')+
    '<span class="qz-name qz-words">'+esc(quizCard(id).name)+'</span><span class="qz-badge" aria-hidden="true"></span></button>';
  quizScreen.innerHTML = '<div class="qz-sd-head"><span class="qz-stat-icon" aria-hidden="true">'+quizStatIcon[stat]+'</span><span class="qz-sd-dots" aria-hidden="true">'+
    sd.stats.map((_,i)=>'<i class="'+(i<sd.i?'done':i===sd.i?'now':'')+'"></i>').join('')+'</span></div>'+
    '<div class="qz-fighters qz-two">'+side(sd.a,'a')+'<span class="qz-vs" aria-hidden="true">VS</span>'+side(sd.b,'b')+'</div>'+
    '<div class="qz-actions"><button type="button" class="qz-round qz-check" data-sd-check aria-label="Check my answer" hidden><span aria-hidden="true">✓</span></button>'+
    '<button type="button" class="qz-round qz-next" data-sd-next aria-label="Next" hidden><span aria-hidden="true">➜</span></button></div><div class="qz-sd-bars"></div>';
  quizSpeak([quizLine(get('quiz-question').textContent)]);
}
function quizShowdownAnswer() {
  const sd = quizSd, stat = sd.stats[sd.i], sa = quizStats[sd.a], sb = quizStats[sd.b];
  if (sd.done || !sd.picked) return;
  sd.done = true;
  const winner = L.showdownWinner(sa,sb,stat);
  if (winner==='a') sd.wins++;
  const right = sd.picked===winner;
  if (right) { sd.right++; sd.stars++; S.stars++; S.xp += 10; quizSfx.play('right'); } else quizSfx.play('wrong');
  const va = L.statValue(sa,stat), vb = L.statValue(sb,stat), top = Math.max(va,vb);
  for (const tile of quizScreen.querySelectorAll('[data-pick]')) {
    tile.disabled = true;
    tile.classList.toggle('qz-right',tile.dataset.pick===winner);
    tile.classList.toggle('qz-faded',tile.dataset.pick!==winner);
  }
  quizScreen.querySelector('.qz-sd-bars').innerHTML = [['a',va],['b',vb]].map(([w,v])=>'<div class="qz-bar-row'+(w===winner?' win':'')+'"><span class="qz-bar"><i style="width:'+Math.max(3,Math.round(100*v/top))+'%"></i></span><b class="qz-words">'+esc(L.formatStat(stat,v))+'</b></div>').join('');
  quizScreen.querySelector('[data-sd-check]').hidden = true;
  quizScreen.querySelector('[data-sd-next]').hidden = false;
  quizStore.save(); renderQuizHeader();
  quizMascot.pose(right ? 'cheer' : 'oops');
}
async function quizShowdownEnd() {
  const sd = quizSd, won = L.showdownResult(quizStats[sd.a],quizStats[sd.b],sd.stats).fighterWins;
  const before = L.levelFor(S.xp);
  S.xp += won ? 40 : 20; S.rounds++;
  if (won) S.fighters[sd.a].wins++;
  quizStore.save(); renderQuizHeader();
  get('quiz-question').textContent = won ? 'Your fighter won!' : 'So close!';
  quizScreen.innerHTML = '<div class="qz-end"><div class="qz-fighters qz-two"><div class="qz-tile qz-fighter'+(won?' qz-right':' qz-faded')+'">'+picture(photo(quizCard(sd.a)),'','qz-art')+'</div>'+
    '<span class="qz-vs" aria-hidden="true">'+(won?'🏆':'🤝')+'</span><div class="qz-tile qz-fighter'+(won?' qz-faded':' qz-right')+'">'+picture(photo(quizCard(sd.b)),'','qz-art')+'</div></div>'+
    '<p class="qz-end-stars" aria-label="'+sd.stars+' stars"><span aria-hidden="true">⭐</span> '+sd.stars+'</p>'+
    '<div class="qz-end-actions"><button type="button" class="qz-round qz-again" data-sd-again aria-label="Fight again" title="Fight again"><span aria-hidden="true">↻</span></button>'+
    '<a class="qz-round qz-small qz-home" href="#quiz" aria-label="Quiz home"><span aria-hidden="true">🏠</span></a></div></div>';
  quizSfx.play(won ? 'win' : 'wrong'); if (won) quizRewards.burst(1.5);
  quizSpeak([quizUi(won ? 'showdownWin' : 'showdownLose')]);
  const after = L.levelFor(S.xp);
  if (after>before) await quizRewards.levelUp(after);
  if (won && !quiz.hidden && quizMode==='showdown') await quizRewards.chest(quizRootOfCard(sd.a),null);
}

// ----- Starting rounds -----
function quizStart(mode,filter='') {
  quizStop();
  quizScreenIs('round');
  quizRound = quizBuild(mode,filter);
  const round = quizRound;
  round.startLevel = L.levelFor(S.xp);
  if (mode==='lightning') {
    round.scored = 0; renderQuizQuestion(false);
    const timer = get('qz-timer');
    let left = round.seconds; timer.hidden = false; timer.dataset.score = 0; timer.querySelector('b').textContent = left;
    quizSpeak([quizUi('lightning')],()=>playQuizQuestion());
    quizTimer = setInterval(()=>{
      left--; timer.querySelector('b').textContent = left; if (left<=10) quizSfx.play('tick');
      if (left<=0) { clearInterval(quizTimer); round.over = true; quizSpeak([quizUi('timesup')]); setTimeout(()=>{ round.over = false; renderQuizEnd(); },900); }
    },1000);
    return;
  }
  get('qz-timer').hidden = true;
  if ((round.list && !round.list.length) || (!round.list && !round.pool.length)) { renderQuizEmpty(); return; }
  // Each game says what it is before its first question: the daily challenge, the mystery mix, a
  // second try, or the name of the place being quizzed.
  const lead = mode==='daily' ? quizUi('daily') : mode==='mix' ? quizClip('qz-mix') : mode==='review' ? quizClip('qz-review') :
    mode==='section' ? quizSection(filter) : null;
  if (lead) quizSpeak([lead],()=>playQuizQuestion());
  renderQuizQuestion(!lead);
}
// ----- Type fight: eight picture questions from the type chart (dist/type-core.js). No reading needed:
// every question and answer is spoken, and the answers are big pictures. -----
let quizTf = null;
const quizTfBadge = (id,extra='') => {
  const kind = TypeCore.kind(id);
  return '<span class="types-badge is-big'+extra+'" data-kind="'+kind.id+'" data-tf-say="types-'+kind.id+'"><span class="types-symbol" aria-hidden="true">'+kind.symbol+'</span><span class="types-name">'+esc(kind.name)+'</span></span>';
};
const quizTfAnswers = [['double','💥','Stronger'],['normal','🙂','Normal'],['half','😐','Weaker'],['none','🚫','No hit']];
// The Type fight tile shows two creatures of different types squaring up (from the numbered cards that have
// a picture), with the swords between them; it keeps the plain swords icon when there are none.
function quizTypeFightTile() {
  const fighters = catalog.map(entry=>entry.item).filter(item=>item.dex?.types?.length && photo(item));
  let icon = '⚔️';
  if (fighters.length>=2) {
    const first = quizPick(fighters), firstKind = first.dex.types[0];
    const second = quizPick(fighters.filter(item=>item.dex.types[0]!==firstKind)) ?? quizPick(fighters.filter(item=>item!==first));
    icon = '<span class="qz-fight-art" aria-hidden="true">'+picture(photo(first),'','qz-fight-pic')+'<span class="qz-fight-swords">⚔️</span>'+picture(photo(second),'','qz-fight-pic')+'</span>';
  }
  return '<a class="qz-mode qz-mode-fight" href="#quiz/typefight" aria-label="Type fight"><span class="qz-mode-icon" aria-hidden="true">'+icon+'</span></a>';
}
function quizTypeFight() {
  quizStop(); quizRound = null;
  quizTf = {rounds:TypeCore.makeGame(8),i:0,stars:0,done:false};
  quizScreenIs('typefight'); quizShowRound(false);
  for (const id of ['qz-path','qz-combo','qz-timer']) get(id).hidden = true;
  get('quiz-question').textContent = 'Type fight';
  renderQuizHeader();
  quizTfRound(true);
  const tf = quizTf;
  quizSpeak(['types-says-fight'],()=>{ if (quizTf===tf && quizMode==='typefight' && !tf.done) quizSpeak(TypeCore.questionClips(tf.rounds[tf.i])); });
}
function quizTfRound(silent=false) {
  const tf = quizTf, r = tf.rounds[tf.i];
  tf.done = false;
  const dots = '<span class="qz-sd-dots" aria-hidden="true">'+tf.rounds.map((_,i)=>'<i class="'+(i<tf.i?'done':i===tf.i?'now':'')+'"></i>').join('')+'</span>';
  const stage = r.type==='best' ?
    '<div class="types-fight-stage">'+quizTfBadge(r.defender)+'<span class="types-fight-icon" aria-hidden="true">🛡️</span></div>'+
    '<div class="types-fight-choices">'+r.choices.map(id=>'<button type="button" class="types-choice" data-tf-choice="'+id+'" aria-label="'+esc(TypeCore.nameOf(id))+'">'+quizTfBadge(id)+'</button>').join('')+'</div>' :
    '<div class="types-fight-stage">'+quizTfBadge(r.attacker)+'<span class="types-fight-icon" aria-hidden="true">⚔️</span>'+quizTfBadge(r.defender)+'</div>'+
    '<div class="types-fight-choices">'+quizTfAnswers.map(([key,icon,label])=>'<button type="button" class="types-choice types-answer is-'+key+'" data-tf-answer="'+key+'" aria-label="'+label+'"><span aria-hidden="true">'+icon+'</span></button>').join('')+'</div>';
  quizScreen.innerHTML = '<div class="qz-sd-head"><span class="qz-stat-icon" aria-hidden="true">⚔️</span>'+dots+'</div><div class="types-fight">'+stage+'</div>'+
    '<div class="qz-actions"><button type="button" class="qz-round qz-listen" data-tf-hear aria-label="Hear the question again"><span aria-hidden="true">🔊</span></button>'+
    '<button type="button" class="qz-round qz-next" data-tf-next aria-label="Next" hidden><span aria-hidden="true">➜</span></button></div>';
  quizMascot.pose('idle');
  if (!silent) quizSpeak(TypeCore.questionClips(r,tf.i>0));
}
function quizTfAnswer(button) {
  const tf = quizTf, r = tf.rounds[tf.i];
  if (tf.done) return;
  tf.done = true;
  const given = button.dataset.tfChoice ?? button.dataset.tfAnswer;
  const right = given===r.answer;
  if (right) { tf.stars++; S.stars++; S.xp += 10; quizSfx.play('right'); quizRewards.burst(.5); } else quizSfx.play('wrong');
  for (const b of quizScreen.querySelectorAll('[data-tf-choice],[data-tf-answer]')) {
    const value = b.dataset.tfChoice ?? b.dataset.tfAnswer;
    b.disabled = true;
    b.classList.toggle('qz-right',value===r.answer);
    b.classList.toggle('qz-faded',value!==r.answer && value!==given);
    if (value===given && !right) b.classList.add('qz-wrong');
  }
  quizScreen.querySelector('[data-tf-next]').hidden = false;
  quizStore.save(); renderQuizHeader();
  quizMascot.pose(right ? 'cheer' : 'oops');
  quizSpeak([right ? 'types-says-yes' : 'types-says-no',...TypeCore.answerClips(r)]);
}
async function quizTfEnd() {
  const tf = quizTf, before = L.levelFor(S.xp);
  S.xp += 20; S.rounds++;
  quizStore.save(); renderQuizHeader();
  get('quiz-question').textContent = 'Type fight done!';
  quizScreen.innerHTML = '<div class="qz-end"><p class="qz-end-stars" aria-label="'+tf.stars+' stars out of '+tf.rounds.length+'"><span aria-hidden="true">⭐</span> '+tf.stars+' / '+tf.rounds.length+'</p>'+
    '<div class="qz-end-actions"><button type="button" class="qz-round qz-again" data-tf-again aria-label="Fight again" title="Fight again"><span aria-hidden="true">↻</span></button>'+
    '<a class="qz-round qz-small qz-home" href="#quiz" aria-label="Quiz home"><span aria-hidden="true">🏠</span></a></div></div>';
  quizSfx.play('win'); quizRewards.burst(1.5);
  quizSpeak(['types-says-end']);
  const after = L.levelFor(S.xp);
  if (after>before) await quizRewards.levelUp(after);
}
quizScreen.addEventListener('click',event=>{
  if (quizMode!=='typefight' || !quizTf) return;
  const t = event.target;
  const answer = t.closest('[data-tf-choice],[data-tf-answer]');
  if (answer) { quizTfAnswer(answer); return; }
  if (t.closest('[data-tf-hear]')) { quizSpeak(quizTf.done ? TypeCore.answerClips(quizTf.rounds[quizTf.i]) : TypeCore.questionClips(quizTf.rounds[quizTf.i],quizTf.i>0)); return; }
  if (t.closest('[data-tf-next]')) { if (++quizTf.i>=quizTf.rounds.length) quizTfEnd(); else quizTfRound(); return; }
  if (t.closest('[data-tf-again]')) { quizTypeFight(); return; }
  const say = t.closest('[data-tf-say]');
  if (say) quizSpeak([say.dataset.tfSay]);
});
function openQuizRoute(part) {
  quizStop();
  if (!part) { quizHome(); quizSpeak([quizUi('pipWelcome'),quizClip('qz-home')]); return; }
  if (part==='stickers') { quizStickerBook(); return; }
  if (part==='showdown') { quizShowdownPick(); return; }
  if (part==='typefight' && window.TypeCore) { quizTypeFight(); return; }
  if (part==='lightning' && L.levelFor(S.xp)<L.LIGHTNING_LEVEL) { quizHome(); return; }
  if (part==='review' && !quizDueCount()) { quizHome(); return; }
  quizStart(['mix','daily','review','lightning'].includes(part) ? part : 'section',['mix','daily','review','lightning'].includes(part) ? '' : part);
}

// ----- Controls -----
quizBoard.addEventListener('click',event=>{
  const basket = event.target.closest('.qz-basket');
  const unplace = event.target.closest('[data-unplace]');
  if (unplace) { quizUnplace(unplace.dataset.unplace); return; }
  if (basket) { quizBasketTap(Number(basket.dataset.basket)); return; }
  const tile = event.target.closest('.qz-tile');
  if (tile && quizRound) quizTap(tile);
});
quizBoard.addEventListener('keydown',event=>{
  const basket = event.target.closest?.('.qz-basket');
  if (basket && (event.key==='Enter' || event.key===' ')) { event.preventDefault(); quizBasketTap(Number(basket.dataset.basket)); }
});
quizScreen.addEventListener('click',event=>{
  if (!event.target.closest('[data-quiz-reset]')) return;
  if (!confirm('Reset all quiz progress? Stars, stickers, levels and streaks will be erased.')) return;
  quizStore.reset();
  location.reload();
});
get('qz-subject').addEventListener('click',event=>{ if (event.target.closest('[data-quiz-clip]')) playQuizClip(); });
quizScreen.addEventListener('click',event=>{
  if (event.target.closest('.qz-mode.locked')) { quizSfx.play('tap'); quizSpeak([quizClip('qz-locked')]); return; }
  const again = event.target.closest('[data-quiz-again]');
  if (again && quizRound) { quizStart(quizRound.mode,quizRound.filter); return; }
  if (event.target.closest('[data-buy]')) { quizBuySticker(); return; }
  const slot = event.target.closest('[data-sticker]');
  if (slot) { quizSfx.play('tap'); quizSpeak([quizLine(quizCard(slot.dataset.sticker).name)]); return; }
  if (event.target.closest('[data-sd-again]')) { quizShowdownPick(); return; }
  if (event.target.closest('[data-sd-next]')) { quizSd.i++; if (quizSd.i>=quizSd.stats.length) quizShowdownEnd(); else quizShowdownRound(); return; }
  if (event.target.closest('[data-sd-check]')) { quizShowdownAnswer(); return; }
  const fighter = event.target.closest('[data-fighter]');
  if (fighter) { quizShowdownStart(fighter.dataset.fighter); return; }
  const pick = event.target.closest('[data-pick]');
  if (pick && quizSd && !quizSd.done) {
    quizSd.picked = pick.dataset.pick; quizSfx.play('tap');
    for (const tile of quizScreen.querySelectorAll('[data-pick]')) tile.setAttribute('aria-pressed',String(tile===pick));
    quizScreen.querySelector('[data-sd-check]').hidden = false;
    quizSpeak([quizLine(quizCard(pick.dataset.pick==='a' ? quizSd.a : quizSd.b).name)]);
  }
});
get('qz-check').addEventListener('click',checkQuizAnswer);
get('qz-hint').addEventListener('click',()=>{ if (quizRound && !quizRound.done && quizRound.q) quizHintStep(false); });
get('quiz-replay').addEventListener('click',()=>{ if (quizRound?.q && !quizRound.over) playQuizQuestion(); else if (quizMode==='showdown' && quizSd) quizSpeak([quizLine(get('quiz-question').textContent)]); });
get('quiz-next').addEventListener('click',nextQuizQuestion);
get('qz-explain').addEventListener('click',event=>{
  const see = event.target.closest('[data-quiz-see]');
  if (see) openQuizCard(see.dataset.quizSee);
  else if (event.target.closest('[data-quiz-why]')) quizSpeak([quizLine(quizRound.q.why)]);
});
quiz.classList.add('qz-grownup');
quizMascot.mount(get('qz-pip'));
quiz.addEventListener('pointerdown',()=>quizMascot.wake());
quizMascot.hooks.sleepy = ()=>quizSpeak([quizUi('sleepy')]);
// "Go see it": the card opens in the picture reader over the quiz; closing it returns here.
function openQuizCard(id) {
  const entry = quizCards.get(id);
  const items = catalog.filter(other=>other.location===entry.location && other.topic===entry.topic).map(other=>other.item);
  const anchor = get('qz-reader-anchor');
  anchor.innerHTML = '<button type="button" data-shelf-item="'+entry.item.track+'"></button>';
  quizSpeak([]);
  openShelfReader(anchor.firstChild,items);
}

const specialExhibits = {
  '#galaxy': ['galaxy','Galaxy map'],
  '#earth-cutaway': ['earth','Layers'],
  '#gem-lamp': ['gems','Specimens'],
  '#astro-compendium': ['bots','Worlds']
};

let quizIntroTrack = '';

function sectionIntroTrack(hash = location.hash) {
  const route = hash.slice(1);
  return Object.prototype.hasOwnProperty.call(atlasSectionNarration,route) ? 'section:'+route : '';
}

audioPlayer.addEventListener('ended',()=>{
  if (quizIntroTrack && quizIntroTrack===activeTrack && !quiz.hidden) playQuizQuestion();
});

function openQuizAudio(intro) {
  if (!intro) {
    playQuizQuestion();
    return;
  }
  quizIntroTrack = intro;
  playTrack(intro,true,true).then(played=>{
    if (!played && quizIntroTrack===intro && activeTrack===intro && !quiz.hidden) playQuizQuestion();
  });
}

function showAtlasView() {
  let route = location.hash;
  if (route==='#learn-to-read' || route.startsWith('#learn-to-read/')) {
    route = '#top';
    history.replaceState(null,'',route);
  }
  const canonical = atlasTaxonomy.aliases[route.slice(1)];
  if (canonical) {
    route = '#'+canonical;
    history.replaceState(null,'',route);
  }
  if (route==='#immune-quiz') {
    route = '#quiz';
    history.replaceState(null,'',route);
  }
  // #quiz plays from every section; #quiz/<section or destination> only from that one.
  const quizOpen = route==='#quiz' || route.indexOf('#quiz/')===0;
  const shelfWorld = shelfWorlds.get(route.slice(1));
  const special = specialExhibits[route];
  const exhibitOpen = Boolean(special) || route==='#exhibit';
  const storyOpen = route==='#stories' || route.indexOf('#story/')===0;
  const scaleOpen = route==='#scale-explorer';
  const cutawayOpen = route==='#cutaways' || route.indexOf('#cutaways/')===0;
  const passportOpen = route==='#passport' || route.indexOf('#passport/')===0;
  const voyageOpen = route==='#voyage' || route.indexOf('#voyage/')===0;
  const typesOpen = route==='#types' || route.indexOf('#types/')===0;
  const home = !quizOpen && !shelfWorld && !exhibitOpen && !storyOpen && !scaleOpen && !cutawayOpen && !typesOpen && !voyageOpen && !passportOpen;
  if (pictureReader.open) pictureReader.close();
  quizIntroTrack = '';
  audioPlayer.pause();
  quiz.hidden = !quizOpen;
  pictureShelves.hidden = !shelfWorld;
  atlasHero.hidden = !home;
  get('worlds').hidden = !home;
  exhibit.hidden = !exhibitOpen;
  get('exhibit-provenance').hidden = !exhibitOpen;
  window.WonderStories.route();
  window.WonderScale?.route(scaleOpen);
  window.WonderCutaways?.route(route);
  window.WonderPassportPage?.route?.(route);
  window.WonderVoyage?.route?.(route);
  window.WonderTypes?.route?.(route);
  const active = passportOpen ? '#passport' : typesOpen ? '#types' : voyageOpen ? '#voyage' : scaleOpen ? '#scale-explorer' : cutawayOpen ? '#cutaways' : storyOpen ? '#stories' : quizOpen ? '#quiz' : special ? '#'+shelfRoute(special[0]) : route;
  const root = routeTrail(active.slice(1))[0];
  markAtlasDestination(root ? '#'+root : active);
  quizStop();
  if (quizOpen) {
    openQuizRoute(route.indexOf('#quiz/')===0 ? route.slice('#quiz/'.length) : '');
    window.scrollTo(0,0);
    get('quiz-title').focus({preventScroll:true});
  } else if (shelfWorld) {
    renderPictureShelves(shelfWorld);
    window.scrollTo(0,0);
    get('shelves-title').focus({preventScroll:true});
  } else if (special) {
    showWorld(...special,0,false);
  } else if (exhibitOpen) {
    exhibit.focus({preventScroll:true});
  } else if (route==='#worlds') {
    get('worlds').scrollIntoView();
  }
  const intro = sectionIntroTrack(route);
  if (intro && (shelfWorld || special)) playTrack(intro,true,true);
}
// Starting playback in the link's tap handler preserves the gesture on iPad Safari.
document.addEventListener('click',event=>{
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const route = link.getAttribute('href');
  if (!sectionIntroTrack(route)) return;
  event.preventDefault();
  if (location.hash===route) return;
  history.pushState(null,'',route);
  showAtlasView();
});
window.addEventListener('hashchange',showAtlasView);
showAtlasView();

