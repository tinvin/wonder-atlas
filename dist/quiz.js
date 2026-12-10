const quiz = get('quiz');
const atlasHero = document.querySelector('.hero');
const quizIcons = {
  'Two suns':'☀️☀️','Forest':'🌲🌲','Bulldog':'🐶','Monkey':'🐒','Chicken':'🐔','Horse':'🐎','Bow':'🏹',
  'Water':'💧','Bucket':'🪣','Cup':'🥛','Wheels':'🛞','Beam':'🪵','Gorilla':'🦍','Cobra':'🐍','Octopus':'🐙'
};
const quizColors = {Purple:'#a76afb',Red:'#df3752',Green:'#30bb68',Blue:'#1753ae',Pink:'#df8da8',Orange:'#f1a553',Yellow:'#f7d44b'};
const quizLayers = ['Crust','Mantle','Outer core','Inner core'];
// Round IDs match the existing recorded narration. The tiers control play order only.
const quizTierNames = ['Warm-up','Explorer','Challenge'];
const quizTierIds = {
  choose: [
    [7,1,2,9,10,5,22,24,23,38,39,55,25,57,52,11,16,28],
    [0,3,4,6,12,13,14,15,17,18,19,20,21,26,27,29,30,31,32,33,34,36,37,40,43,44,49,51,54,56,58,59],
    [8,35,41,42,45,46,47,48,50,53]
  ],
  match: [[2,3,4,6,11,13],[5,7,8,9,10,12,15,17],[0,1,14,16]],
  order: [[5,7,3],[4,6,1],[0,2]]
};
const immuneTierIds = [[immuneQuizStart,immuneQuizStart+1],[immuneQuizStart+2],[immuneQuizStart+3]];
const earnedQuizStars = new Set();
let mode = 'choose';
let roundIndex = 0;
let chosenSource = null;
let solved = new Map();
let finished = false;

function quizArt(name) {
  const art = atlasQuizPictures[name] ?? window.quizArt?.[name];
  if (art) return picture(art,'','quiz-art');
  const color = quizColors[name];
  if (color) return '<span class="quiz-color" style="--swatch:'+color+'" aria-hidden="true"></span>';
  const layer = quizLayers.indexOf(name);
  if (layer >= 0) return '<span class="quiz-earth" aria-hidden="true">'+quizLayers.map((_,i)=>
    '<i class="'+(i===layer?'highlight':'')+'"></i>').join('')+'</span>';
  if (name==='Earth') return picture(images[47],'','quiz-art');
  const found = catalog.find(({item})=>item.name===name);
  if (found && photo(found.item)) return picture(photo(found.item),'','quiz-art');
  return '<span class="quiz-icon" aria-hidden="true">'+(quizIcons[name]??'')+'</span>';
}
function quizTile(name,label,kind,i) {
  return '<button class="quiz-tile" data-'+kind+'="'+i+'" aria-label="'+label+', '+esc(name)+'">'+quizArt(name)+
    '<span class="quiz-letter" aria-hidden="true">'+label+'</span><span class="quiz-check" aria-hidden="true"></span></button>';
}
function activeTiers() {
  if (mode==='choose' && location.hash==='#immune-quiz') return immuneTierIds;
  if (mode==='choose') {
    return [quizTierIds.choose[0],quizTierIds.choose[1],[...quizTierIds.choose[2],...immuneTierIds.flat()]];
  }
  return quizTierIds[mode];
}
function currentRoundId() {
  return activeTiers().flat()[roundIndex];
}
function currentRound() {
  return getQuizRound(mode,currentRoundId());
}
function quizTier() {
  const [first,second] = activeTiers();
  return roundIndex<first.length ? 0 : roundIndex<first.length+second.length ? 1 : 2;
}
const quizRoundTrack = () => 'quiz-'+mode+'-'+currentRoundId()+'-round';
function playQuizRound() {
  quizIntroTrack = '';
  const clip = quizRoundTrack();
  const replay = get('quiz-replay');
  replay.classList.remove('quiz-needs-audio');
  playTrack(clip,true).then(played=>{
    if (!played && !quiz.hidden && activeTrack===clip && audioPlayer.paused) replay.classList.add('quiz-needs-audio');
  });
}
function setQuizFeedback(key) {
  const feedback = get('quiz-feedback');
  feedback.dataset.result = key;
  feedback.textContent = quizSpeech[key];
  playTrack('quiz-'+key,true);
}
function renderQuiz() {
  const round = currentRound();
  get('quiz-mode-buttons').innerHTML = Object.entries(quizModes).map(([id,details])=>
    '<button class="quiz-mode" data-quiz-mode="'+id+'" '+pressed(mode===id)+'><span aria-hidden="true">'+details.icon+'</span>'+details.name+'</button>'
  ).join('');
  get('quiz-instructions').textContent = quizModes[mode].intro;
  const tiers = activeTiers();
  const level = quizTier();
  const firstInLevel = tiers.slice(0,level).reduce((sum,tier)=>sum+tier.length,0);
  get('quiz-progress').textContent = (roundIndex-firstInLevel+1)+' / '+tiers[level].length;
  get('quiz-levels').innerHTML = quizTierNames.map((name,i)=>
    '<button type="button" class="quiz-level" data-quiz-level="'+i+'" '+pressed(level===i)+' aria-label="'+name+'" title="'+name+'"><span aria-hidden="true">'+'◆'.repeat(i+1)+'</span></button>'
  ).join('');
  const question = get('quiz-question');
  question.dataset.headingFallback = quizRoundTrack();
  setHeadingText(question,round.prompt);
  get('quiz-feedback').textContent = '';
  delete get('quiz-feedback').dataset.result;
  get('quiz-board').classList.toggle('quiz-matching',mode==='match');
  get('quiz-board').innerHTML = (mode==='match' ? '<div class="quiz-side" aria-label="Numbered pictures">'+round.sources.map((name,i)=>
    quizTile(name,String(i+1),'source',i)).join('')+'</div>' : '')+
    '<div class="quiz-side" aria-label="Lettered pictures">'+round.options.map((name,i)=>quizTile(name,quizLetters[i],'option',i)).join('')+'</div>';
  get('quiz-next').hidden = true;
  get('quiz-restart').hidden = true;
}
function startRound(nextMode,nextIndex,narrate=true) {
  mode = nextMode;
  roundIndex = nextIndex;
  chosenSource = null;
  solved = new Map();
  finished = false;
  renderQuiz();
  if (narrate) playQuizRound();
}
function markQuizTile(tile,marker) {
  tile.disabled = true;
  tile.classList.add('quiz-solved');
  tile.querySelector('.quiz-check').textContent = marker;
}
function finishQuizRound(tile) {
  finished = true;
  const last = roundIndex === activeTiers().flat().length-1;
  get('quiz-next').hidden = last;
  get('quiz-restart').hidden = !last;
  const earned = !earnedQuizStars.has(mode+'-'+currentRoundId());
  earnedQuizStars.add(mode+'-'+currentRoundId());
  const stars = get('quiz-stars');
  stars.textContent = earnedQuizStars.size;
  stars.setAttribute('aria-label',earnedQuizStars.size+(earnedQuizStars.size===1?' star':' stars'));
  const burst = document.createElement('span');
  burst.className = 'quiz-star-burst';
  burst.setAttribute('aria-hidden','true');
  burst.textContent = '★';
  tile.append(burst);
  tile.classList.add('quiz-celebrate');
  const key = last?'done':'right';
  setQuizFeedback(key);
  const endOfTier = activeTiers().slice(0,quizTier()+1).flat().length===roundIndex+1;
  const message = last ? 'You finished the game!' : earned ? 'You got it! You earned a star.' : 'You got it!';
  get('quiz-feedback').textContent = message+
    (endOfTier && !last ? ' '+quizTierNames[quizTier()+1]+' rounds are next.' : '');
  get(last?'quiz-restart':'quiz-next').focus({preventScroll:true});
}

get('quiz-mode-buttons').addEventListener('click',event=>{
  const choice = event.target.closest('[data-quiz-mode]');
  if (!choice) return;
  if (choice.dataset.quizMode===mode) return;
  startRound(choice.dataset.quizMode,0);
  get('quiz-mode-buttons').querySelector('[data-quiz-mode="'+mode+'"]').focus({preventScroll:true});
});
get('quiz-levels').addEventListener('click',event=>{
  const level = event.target.closest('[data-quiz-level]')?.dataset.quizLevel;
  if (level===undefined || Number(level)===quizTier()) return;
  const start = activeTiers().slice(0,Number(level)).reduce((sum,tier)=>sum+tier.length,0);
  startRound(mode,start);
  get('quiz-levels').querySelector('[data-quiz-level="'+level+'"]').focus({preventScroll:true});
});
get('quiz-replay').addEventListener('click',playQuizRound);
get('quiz-next').addEventListener('click',()=>{
  startRound(mode,roundIndex+1);
  get('quiz-replay').focus();
});
get('quiz-restart').addEventListener('click',()=>{
  startRound(mode,0);
  get('quiz-replay').focus();
});
get('quiz-board').addEventListener('click',event=>{
  const tile = event.target.closest('.quiz-tile');
  if (!tile || tile.disabled || finished) return;
  const round = currentRound();
  if (tile.dataset.source !== undefined) {
    chosenSource = Number(tile.dataset.source);
    for (const source of get('quiz-board').querySelectorAll('[data-source]')) {
      source.setAttribute('aria-pressed',String(source===tile));
    }
    return;
  }
  const index = Number(tile.dataset.option);
  if (mode==='choose') {
    if (index!==round.answer) {
      setQuizFeedback('retry');
      return;
    }
    markQuizTile(tile,'✓');
    finishQuizRound(tile);
    return;
  }
  if (mode==='match' && chosenSource===null) {
    get('quiz-feedback').textContent = quizModes.match.intro;
    playTrack('quiz-help-match',true);
    return;
  }
  const expected = mode==='match' ? chosenSource : solved.size;
  if (round.options[index]!==round.targets[expected]) {
    setQuizFeedback('retry');
    return;
  }
  solved.set(expected,index);
  markQuizTile(tile,String(expected+1));
  if (mode==='match') {
    const source = get('quiz-board').querySelector('[data-source="'+expected+'"]');
    markQuizTile(source,'✓');
    source.setAttribute('aria-pressed','false');
    chosenSource = null;
  }
  if (solved.size===round.targets.length) finishQuizRound(tile);
  else setQuizFeedback(mode==='match'?'pair':'step');
});

const specialExhibits = {
  '#galaxy': ['galaxy','Galaxy map'],
  '#earth-cutaway': ['earth','Layers'],
  '#gem-lamp': ['gems','Specimens'],
  '#astro-compendium': ['bots','Worlds']
};

let lastQuizRoute = '';
let quizIntroTrack = '';

function sectionIntroTrack(hash = location.hash) {
  const route = hash.slice(1);
  return Object.prototype.hasOwnProperty.call(atlasSectionNarration,route) ? 'section:'+route : '';
}

audioPlayer.addEventListener('ended',()=>{
  if (quizIntroTrack && quizIntroTrack===activeTrack && !quiz.hidden) playQuizRound();
});

function openQuizAudio(intro) {
  if (!intro) {
    playQuizRound();
    return;
  }
  quizIntroTrack = intro;
  playTrack(intro,true,true).then(played=>{
    if (!played && quizIntroTrack===intro && activeTrack===intro && !quiz.hidden) playQuizRound();
  });
}

function showAtlasView() {
  let route = location.hash;
  const canonical = atlasTaxonomy.aliases[route.slice(1)];
  if (canonical) {
    route = '#'+canonical;
    history.replaceState(null,'',route);
  }
  const immuneQuizOpen = route==='#immune-quiz';
  const quizOpen = immuneQuizOpen || route==='#quiz';
  const shelfWorld = shelfWorlds.get(route.slice(1));
  const special = specialExhibits[route];
  const exhibitOpen = Boolean(special) || route==='#exhibit';
  const storyOpen = route==='#stories' || route.indexOf('#story/')===0;
  const readingOpen = route==='#learn-to-read' || route.startsWith('#learn-to-read/');
  const scaleOpen = route==='#scale-explorer';
  const cutawayOpen = route==='#cutaways' || route.indexOf('#cutaways/')===0;
  const home = !quizOpen && !shelfWorld && !exhibitOpen && !storyOpen && !readingOpen && !scaleOpen && !cutawayOpen;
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
  window.WonderReading?.route(readingOpen);
  window.WonderScale?.route(scaleOpen);
  window.WonderCutaways?.route(route);
  const active = scaleOpen ? '#scale-explorer' : cutawayOpen ? '#cutaways' : readingOpen ? '#learn-to-read' : storyOpen ? '#stories' : quizOpen ? '#quiz' : special ? '#'+shelfRoute(special[0]) : route;
  const root = routeTrail(active.slice(1))[0];
  markAtlasDestination(root ? '#'+root : active);
  if (quizOpen) {
    if (immuneQuizOpen) startRound('choose',0,false);
    else if (lastQuizRoute==='#immune-quiz') startRound('choose',0,false);
    lastQuizRoute = route;
    openQuizAudio(sectionIntroTrack(route));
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
renderQuiz();
showAtlasView();
