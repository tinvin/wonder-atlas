const pictureShelves = get('picture-shelves');
const pictureReader = get('picture-reader');
const shelfReaderImage = get('shelf-reader-image');
const shelfZoom = get('shelf-zoom');
const shelfPageStrip = get('shelf-page-strip');
const shelfRows = get('picture-shelf-rows');
const worldList = get('world-list');
const shelfShortcuts = getShelfShortcuts();
let displayedShelfWorld;
let shelfGroups = [];

function groupsForWorld(location) {
  let groups = location.id==='galaxy' ? Object.keys(mapFavorites).map(name=>[name,location.groups[name]]) : Object.entries(location.groups);
  if (location.id==='galaxy') {
    const moved = (location.groups['Creatures & gear'] ?? []).filter(item=>mapCharacters.has(item.name));
    groups = groups.map(([name,entries])=>[name,name==='Characters' ? [...entries,...moved] :
      name==='Creatures & gear' ? entries.filter(item=>!mapCharacters.has(item.name)) : entries]);
  }
  const original = groups.map(([name,entries])=>{
    const favorites = location.id==='galaxy' ? mapFavorites[name] : [];
    const featured = favorites.map(title=>entries.find(item=>item.name===title)).filter(Boolean);
    const items = [...featured,...entries.filter(item=>!featured.includes(item))];
    return {label:location.id==='galaxy' && name==='Galaxy map' ? 'Planets & moons' : name,source:name,items};
  });
  if (location.section) return original;
  const layout = atlasTaxonomy.shelves[shelfRoute(location.id)] ?? [];
  const used = new Set(layout.flatMap(shelf=>shelf.from));
  const arranged = layout.map(({title,from})=>({label:title,
    items:from.flatMap(name=>original.find(shelf=>shelf.source===name)?.items ?? [])}));
  return [...arranged,...original.filter(shelf=>!used.has(shelf.source))].filter(shelf=>shelf.items.length);
}

function renderPictureShelves(location) {
  if (displayedShelfWorld===location) return;
  displayedShelfWorld = location;
  shelfGroups = groupsForWorld(location);
  const route = shelfRoute(location.id);
  const title = get('shelves-title');
  title.dataset.headingRoute = route;
  setHeadingText(title,location.name);
  renderShelfBreadcrumbs(route);
  const shortcut = shelfShortcuts[location.id];
  get('shelf-shortcuts').innerHTML = shortcut ?
    '<a class="shelf-shortcut" href="#'+shortcut[0]+'">'+picture(shortcut[2])+esc(shortcut[1])+'</a>' : '';
  const quizCount = typeof atlasQuizBank==='undefined' ? 0 : atlasQuizBank.items.filter(q=>q.root===route || q.section===location.id || q.section===route).length;
  if (quizCount>=5) get('shelf-shortcuts').innerHTML += '<a class="shelf-shortcut quiz-me" href="#quiz/'+route+'" aria-label="Quiz me"><span aria-hidden="true">🧩 🦉</span> Quiz me</a>';
  const feature = get('shelf-feature');
  const children = atlasTaxonomy.children[route] ?? [];
  const hasMap = location.id==='galaxy';
  const intro = location.section?.intro;
  feature.hidden = !hasMap && !children.length && !intro;
  const description = intro ? '<p class="collection-roster-note">'+esc(intro)+'</p>' : '';
  const mapEntrance = hasMap ? collectionEntrance('galaxy','Star Map',[mapCover]) : '';
  const entranceCards = children.map(child=>{
    const world = shelfWorlds.get(child);
    const art = world.section ? featuredCards(world).map(photo) : [shelfDirectory.get(child).cover];
    return collectionEntrance(child,world.name,art);
  }).join('');
  const links = mapEntrance || entranceCards ?
    '<div class="collection-entrances'+(hasMap?' map-entrances':'')+'">'+mapEntrance+entranceCards+'</div>' : '';
  feature.innerHTML = description+links;
  get('shelf-story-showcase').innerHTML = storyShowcase(route,'#'+route);
  shelfResize.disconnect();
  shelfRows.innerHTML = shelfGroups.map((shelf,i)=>{
    const id = 'shelf-row-'+i;
    const label = esc(shelf.label);
    const cards = shelf.items.map(item=>shelfCard(item,' data-shelf-group="'+i+'"')).join('');
    return '<section class="picture-shelf" aria-labelledby="shelf-label-'+i+'"><div class="shelf-row-heading">'+
      '<h3 id="shelf-label-'+i+'">'+label+'</h3>'+
      '<div class="shelf-scroll-controls" hidden>'+
      '<button class="shelf-scroll" type="button" data-shelf-scroll="-1" aria-label="Previous '+label+' pictures" aria-controls="'+id+'"><span aria-hidden="true">‹</span></button>'+
      '<button class="shelf-scroll" type="button" data-shelf-scroll="1" aria-label="Next '+label+' pictures" aria-controls="'+id+'"><span aria-hidden="true">›</span></button>'+
      '</div></div><div class="shelf-strip" id="'+id+'">'+cards+'</div></section>';
  }).join('');
  for (const strip of shelfRows.querySelectorAll('.shelf-strip')) {
    strip.addEventListener('scroll',()=>updateShelfControls(strip),{passive:true});
    shelfResize.observe(strip);
    updateShelfControls(strip);
  }
}

function featuredCards(location) {
  const cards = Object.values(location.groups).flat();
  return location.section.featured.map(id=>cards.find(card=>card.id===id));
}

function collectionEntrance(route,title,images) {
  const art = images.map(asset=>picture(asset)).join('');
  return '<a class="collection-entrance" href="#'+route+'"><div class="collection-entrance-images" aria-hidden="true" style="--cover-count:'+images.length+'">'+
    art+'</div><span class="collection-entrance-title">'+esc(title)+' <span aria-hidden="true">›</span></span></a>';
}

function updateShelfControls(strip) {
  const controls = strip.previousElementSibling.querySelector('.shelf-scroll-controls');
  const max = strip.scrollWidth-strip.clientWidth;
  controls.hidden = max<=1;
  controls.firstElementChild.setAttribute('aria-disabled',String(strip.scrollLeft<=1));
  controls.lastElementChild.setAttribute('aria-disabled',String(strip.scrollLeft>=max-1));
}

const shelfResize = new ResizeObserver(entries=>{
  for (const {target} of entries) updateShelfControls(target);
});

function shelfPicture(item) {
  const image = photo(item);
  return image ? '<img loading="lazy" decoding="async" src="'+esc(image.file)+'" alt="" draggable="false">' : '';
}

function shelfCard(item,attributes='') {
  const foil = item.id && typeof quizStore!=='undefined' && QuizLogic.isFoil(quizStore.state,item.id) ? ' foil' : '';
  return '<button type="button" class="shelf-card'+foil+'" data-shelf-item="'+item.track+'"'+attributes+'>'+shelfPicture(item)+
    '<span class="shelf-card-label">'+esc(item.name)+'<span class="shelf-speaker" aria-hidden="true">▶</span></span></button>';
}

for (const world of worlds) world.name = atlasTaxonomy.titles[shelfRoute(world.id)] ?? world.name;
const shelfWorlds = new Map(worlds.map(world=>[shelfRoute(world.id),world]));
const shelfDirectory = new Map(getLegacyDirectory().map(([id,cover,previews])=>[shelfRoute(id),{cover,previews}]));
for (const location of managedWorlds) {
  const featured = featuredCards(location);
  shelfDirectory.set(location.id,{cover:photo(featured[0]),previews:featured.map(card=>card.id)});
}
for (const {id,title,cover} of atlasTaxonomy.hubs) {
  shelfWorlds.set(id,{id,name:title,groups:{}});
  shelfDirectory.set(id,{cover:shelfDirectory.get(cover).cover,previews:[]});
}

function routeTrail(route) {
  const trail = [];
  for (let current = route; shelfWorlds.has(current); current = atlasTaxonomy.parents[current]) trail.unshift(current);
  return trail;
}

function storyShowcase(route,returnTo) {
  return window.WonderStories.showcase(relatedRoute=>{
    const canonicalRoute = atlasTaxonomy.aliases[relatedRoute] ?? relatedRoute;
    return routeTrail(canonicalRoute).includes(route);
  },returnTo);
}

function renderShelfBreadcrumbs(route) {
  const items = ['<li><a href="#top">Atlas</a></li>'];
  const trail = routeTrail(route);
  const parent = trail.length>1 ? trail[trail.length-2] : 'top';
  const parentName = parent==='top' ? 'Atlas' : shelfWorlds.get(parent).name;
  for (const part of trail) {
    const label = esc(shelfWorlds.get(part).name);
    items.push(part===route ? '<li aria-current="page">'+label+'</li>' : '<li><a href="#'+part+'">'+label+'</a></li>');
  }
  get('shelf-breadcrumbs').innerHTML = items.join('');
  const back = get('shelf-up');
  back.href = '#'+parent;
  back.setAttribute('aria-label','Back to '+parentName);
}

const atlasDestinations = get('atlas-destinations');
const previousDestination = get('atlas-nav-previous');
const nextDestination = get('atlas-nav-next');
const destinations = atlasTaxonomy.roots.map(route=>{
  const {name} = shelfWorlds.get(route);
  return [route,name,picture(shelfDirectory.get(route).cover)];
});
destinations.unshift(['stories','Stories','<span class="nav-quiz-symbol" aria-hidden="true">▶</span>']);
destinations.push(['cutaways','Cutaways','<span class="nav-quiz-symbol" aria-hidden="true">🔍</span>']);
destinations.push(['learn-to-read','Learn to Read','<span class="nav-quiz-symbol" aria-hidden="true">📖</span>']);
destinations.push(['scale-explorer','Scale Explorer','<span class="nav-quiz-symbol" aria-hidden="true">🔭</span>']);
destinations.push(['quiz','Quiz Arcade','<span class="nav-quiz-symbol" aria-hidden="true">🧩</span>']);
destinations.push(['passport','My Passport','<span class="nav-quiz-symbol" aria-hidden="true">📔</span>']);
atlasDestinations.innerHTML = destinations.map(([id,label,art])=>
  '<a class="atlas-destination" href="#'+id+'">'+art+'<span>'+esc(label)+'</span></a>'
).join('');

function updateDestinationArrows() {
  const max = atlasDestinations.scrollWidth-atlasDestinations.clientWidth;
  previousDestination.setAttribute('aria-disabled',String(atlasDestinations.scrollLeft<=1));
  nextDestination.setAttribute('aria-disabled',String(atlasDestinations.scrollLeft>=max-1));
}
atlasDestinations.addEventListener('scroll',updateDestinationArrows,{passive:true});
new ResizeObserver(updateDestinationArrows).observe(atlasDestinations);
for (const [button,direction] of [[previousDestination,-1],[nextDestination,1]]) {
  button.addEventListener('click',()=>{
    if (button.getAttribute('aria-disabled')==='true') return;
    atlasDestinations.scrollBy({left:direction*atlasDestinations.clientWidth*.72,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  });
}

function markAtlasDestination(active) {
  for (const link of atlasDestinations.children) {
    const current = link.getAttribute('href')===active;
    link.setAttribute('aria-current',current?'location':'false');
    if (!current) continue;
    const strip = atlasDestinations.getBoundingClientRect();
    const tab = link.getBoundingClientRect();
    if (tab.left<strip.left || tab.right>strip.right) atlasDestinations.scrollLeft += tab.left-strip.left-3;
  }
}

const previewShelves = new Map();
worldList.innerHTML = atlasTaxonomy.roots.map(route=>{
  const location = shelfWorlds.get(route);
  const {id} = location;
  const {cover,previews:names} = shelfDirectory.get(route);
  const groups = groupsForWorld(location);
  const previews = names.map(name=>{
    const matches = item=>(location.section ? item.id : item.name)===name;
    const shelf = groups.find(group=>group.items.some(matches));
    const item = shelf.items.find(matches);
    previewShelves.set(item.track,shelf.items);
    return shelfCard(item);
  }).join('');
  const childLinks = (atlasTaxonomy.children[route] ?? []).map(child=>
    '<li><a href="#'+child+'">'+esc(shelfWorlds.get(child).name)+'</a></li>').join('');
  const title = esc(location.name);
  return '<section class="world-section" aria-labelledby="world-heading-'+id+'">'+
    '<div class="world-cover"><a class="world-entrance" href="#'+route+'" aria-label="Explore '+title+'">'+
    '<span class="world-entrance-art" aria-hidden="true"><img src="'+esc(cover.file)+'" alt="" loading="lazy" decoding="async"></span>'+
    '<span class="world-entrance-arrow" aria-hidden="true">›</span></a>'+
    '<h3 class="world-cover-title" id="world-heading-'+id+'" data-heading-route="'+shelfRoute(id)+'">'+title+'</h3></div>'+
    '<div class="world-contents">'+
    (childLinks ? '<ul class="world-child-links" aria-label="'+title+' sections">'+childLinks+'</ul>' : '')+
    storyShowcase(route,'#top')+
    (previews ? '<div class="world-previews">'+previews+'</div>' : '')+'</div></section>';
}).join('');


let readerItems = [];
let readerIndex = 0;
let readerOrigin = null;
let readerScroll = 0;
let readerShelfScroll = 0;
const readerItem = () => readerItems[readerIndex];
const readerTrack = () => 'entry-'+readerItem().track;

function updateReaderAudio() {
  if (!pictureReader.open) return;
  const playing = activeTrack===readerTrack() && !audioPlayer.paused && !audioPlayer.ended;
  const listen = get('shelf-listen');
  listen.textContent = playing ? '❚❚ Pause' : '▶ Listen';
  listen.setAttribute('aria-label',playing ? 'Pause narration' : 'Listen to '+readerItem().name);
}

const zoomIcon = zoomed => '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6'+(zoomed?'':'M10 7v6')+'"/></svg>';
function showZoomState(zoomed) {
  shelfZoom.setAttribute('aria-pressed',String(zoomed));
  const label = zoomed ? 'Zoom out' : 'Zoom in';
  shelfZoom.setAttribute('aria-label',label);
  shelfZoom.title = zoomed ? 'Zoom out (or double-tap)' : 'Zoom in (or pinch, double-tap)';
  shelfZoom.innerHTML = zoomIcon(zoomed)+'<span>'+label+'</span>';
  if (zoomed) shelfReaderImage.tabIndex = 0;
  else shelfReaderImage.removeAttribute('tabindex');
}
// Pinch, double-tap, wheel and drag to zoom and pan; swipe between pictures at normal size.
const pictureZoom = WonderZoom.attach(shelfReaderImage,{
  stage:()=>shelfReaderImage.querySelector('.zoom-stage'),
  image:()=>shelfReaderImage.querySelector('img'),
  scroller:pictureReader,
  onSwipe:direction=>showShelfPage(readerIndex+direction,true),
  onZoom:showZoomState
});
function setPictureZoom(zoomed) {
  if (!zoomed) pictureZoom.reset(false);
  else if (!pictureZoom.zoomed) pictureZoom.toggle();
  showZoomState(pictureZoom.zoomed);
}

function renderShelfPage() {
  const item = readerItem();
  const art = photo(item);
  const title = get('shelf-reader-title');
  title.dataset.headingFallback = readerTrack();
  setHeadingText(title,item.name);
  get('shelf-page-number').textContent = (readerIndex+1)+' / '+readerItems.length;
  setPictureZoom(false);
  shelfReaderImage.innerHTML = art ? '<div class="zoom-stage">'+picture(art,art.title ?? item.name)+'</div>' : '';
  shelfZoom.hidden = !art;
  get('shelf-flag-photo').hidden = !art;
  pictureReader.scrollTop = 0;
  get('shelf-reader-description').textContent = item.description;
  get('shelf-reader-fact').textContent = item.fact;
  get('shelf-reader-provenance').textContent = itemProvenanceLabel(item);
  const source = get('shelf-reader-source');
  source.hidden = !item.link;
  if (item.link) source.href = item.link;
  updateBookmark(item);
  closeFlagForm();
  updateReaderAudio();
}

function syncShelfThumbnails(behavior) {
  const selected = shelfPageStrip.children[readerIndex];
  shelfPageStrip.querySelector('[aria-current]')?.removeAttribute('aria-current');
  selected.setAttribute('aria-current','true');
  if (shelfPageStrip.hidden) return;
  const strip = shelfPageStrip.getBoundingClientRect();
  const thumbnail = selected.getBoundingClientRect();
  const offset = thumbnail.left-strip.left+(thumbnail.width-strip.width)/2;
  shelfPageStrip.scrollBy({left:offset,behavior});
}

shelfRows.addEventListener('click',event=>{
  const control = event.target.closest('[data-shelf-scroll]');
  if (control) {
    if (control.getAttribute('aria-disabled')==='true') return;
    const strip = get(control.getAttribute('aria-controls'));
    const gap = parseFloat(getComputedStyle(strip).columnGap);
    const stride = strip.firstElementChild.getBoundingClientRect().width+gap;
    const visible = Math.max(1,Math.floor((strip.clientWidth+gap)/stride));
    strip.scrollBy({
      left: Number(control.dataset.shelfScroll)*visible*stride,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });
    return;
  }
  const card = event.target.closest('[data-shelf-item]');
  if (card) openShelfReader(card,shelfGroups[Number(card.dataset.shelfGroup)].items);
});

worldList.addEventListener('click',event=>{
  const card = event.target.closest('[data-shelf-item]');
  if (card) openShelfReader(card,previewShelves.get(Number(card.dataset.shelfItem)));
});

function openShelfReader(card,items) {
  readerOrigin = card;
  readerScroll = window.scrollY;
  readerShelfScroll = card.parentElement.scrollLeft;
  readerItems = items;
  readerIndex = readerItems.findIndex(item=>item.track===Number(card.dataset.shelfItem));
  shelfPageStrip.hidden = readerItems.length<2;
  shelfPageStrip.innerHTML = readerItems.map((item,i)=>
    '<button type="button" class="shelf-thumbnail" data-page="'+i+'" aria-label="'+esc(item.name)+'" title="'+esc(item.name)+'">'+
    (shelfPicture(item) || '<span aria-hidden="true">'+esc(item.name)+'</span>')+'</button>'
  ).join('');
  renderShelfPage();
  pictureReader.querySelector('details').open = false;
  pictureReader.showModal();
  pictureReader.scrollTop = 0;
  syncShelfThumbnails('auto');
  playTrack(readerTrack(),true);
}

pictureReader.addEventListener('close',()=>{
  setPictureZoom(false);
  closeFlagForm();
  if (activeTrack===readerTrack()) audioPlayer.pause();
  if (readerOrigin?.isConnected && !readerOrigin.closest('[hidden]')) {
    readerOrigin.parentElement.scrollLeft = readerShelfScroll;
    readerOrigin.focus({preventScroll:true});
    window.scrollTo(0,readerScroll);
  }
  readerOrigin = null;
});
for (const event of ['play','pause','ended','error']) audioPlayer.addEventListener(event,updateReaderAudio);

// Wonder Passport: a card is heard once its narration has really played through 80 percent
// (seeking or merely opening a card never counts). Saved on the device only; no network.
const passportListen = window.WonderPassport.createListenMeter();
const passportCardId = item => item.id ?? discovery(item);
function recordPassportListening(event) {
  if (event.type==='seeking') { passportListen.skip(); return; }
  if (!activeTrack.startsWith('entry-')) return;
  const item = catalog[Number(activeTrack.slice(6))]?.item;
  const playing = !audioPlayer.paused || event.type==='ended';
  if (!item || !passportListen.update(activeTrack,audioPlayer.currentTime,audioPlayer.duration,playing)) return;
  const cardId = passportCardId(item);
  if (window.WonderPassport.store.markHeard(cardId)) {
    window.dispatchEvent(new CustomEvent('wonder-passport:heard',{detail:{cardId}}));
  }
}
for (const event of ['timeupdate','ended','seeking']) audioPlayer.addEventListener(event,recordPassportListening);

// Every shelf of a section with its live card list and heard progress. A shelf is finished
// when each card on it has been heard; newly published cards simply reopen it.
function passportShelves(route) {
  const location = shelfWorlds.get(route);
  if (!location) return [];
  const heard = window.WonderPassport.store.state.heardCards;
  return groupsForWorld(location).map(shelf=>{
    const cardIds = shelf.items.map(passportCardId);
    return {id:window.WonderPassport.shelfId(route,shelf.label),route,title:shelf.label,cardIds,
      ...window.WonderPassport.shelfProgress(cardIds,heard)};
  });
}
window.WonderPassport.shelves = passportShelves;
// Pictures for passport stamps (children who cannot read find a stamp by its picture).
let passportCardPictures = null;
window.WonderPassport.cardPicture = id => {
  if (!passportCardPictures) {
    passportCardPictures = new Map();
    for (const location of shelfWorlds.values()) for (const shelf of groupsForWorld(location)) for (const item of shelf.items) {
      const cardId = passportCardId(item);
      if (passportCardPictures.has(cardId)) continue;
      try { const art = photo(item); if (art?.file) passportCardPictures.set(cardId,art.file); } catch {}
    }
  }
  return passportCardPictures.get(id) ?? '';
};
window.WonderPassport.sectionPicture = route => shelfDirectory.get(route)?.cover?.file ?? '';
window.WonderPassport.shelfRoutes = () => [...shelfWorlds.keys()].filter(route=>passportShelves(route).length);
for (const kind of ['photo','narration']) {
  get('shelf-flag-'+kind).addEventListener('click',event=>{
    window.AtlasFeedback.card(kind,readerItem(),shelfReaderImage.querySelector('img')?.getAttribute('src'),event.currentTarget);
  });
}

get('shelf-listen').addEventListener('click',()=>{
  if (activeTrack===readerTrack() && !audioPlayer.paused) audioPlayer.pause();
  else playTrack(readerTrack());
});
get('shelf-replay').addEventListener('click',()=>playTrack(readerTrack(),true));
shelfZoom.addEventListener('click',()=>setPictureZoom(!pictureZoom.zoomed));
function showShelfPage(next,swiped=false) {
  if (next<0 || next>=readerItems.length || next===readerIndex) return false;
  const offset = next-readerIndex;
  const focusWasOnThumbnail = shelfPageStrip.contains(document.activeElement);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  readerIndex = next;
  pictureReader.querySelector('details').open = false;
  renderShelfPage();
  if (focusWasOnThumbnail) shelfPageStrip.children[readerIndex].focus({preventScroll:true});
  syncShelfThumbnails(reduceMotion ? 'auto' : 'smooth');
  if (swiped && !reduceMotion) {
    shelfReaderImage.firstElementChild?.animate([
      { transform: 'translateX('+offset*24+'px)', opacity: .65 },
      { transform: 'translateX(0)', opacity: 1 }
    ],{ duration:180, easing:'ease-out' });
  }
  playTrack(readerTrack(),true);
}
shelfPageStrip.addEventListener('click',event=>{
  const thumbnail = event.target.closest('[data-page]');
  if (thumbnail) showShelfPage(Number(thumbnail.dataset.page));
});

pictureReader.addEventListener('keydown',event=>{
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  // Arrow keys inside the report form (radio buttons, note) must not turn the page.
  if ((event.target===shelfReaderImage && pictureZoom.zoomed) || event.target.closest?.('#picture-flag') || (event.key!=='ArrowLeft' && event.key!=='ArrowRight')) return;
  event.preventDefault();
  showShelfPage(readerIndex+(event.key==='ArrowRight' ? 1 : -1));
});
get('shelf-collect').addEventListener('click',()=>{
  const item = readerItem();
  saveDiscovery(item);
  updateBookmark(item);
});


function updateBookmark(item) {
  const saved=found.has(discovery(item)), button=get('shelf-collect');
  button.textContent=saved?'★':'☆';
  button.setAttribute('aria-pressed',String(saved));
  button.setAttribute('aria-label',saved?'Remove bookmark':'Bookmark picture');
  button.title=saved?'Remove bookmark':'Bookmark picture';
}

// Reporting a picture for review. A report needs a press-and-hold on the button (or keyboard
// activation), then a chosen reason and an explicit send, so a stray tap sends nothing.
const flagBox = get('picture-flag');
const flagButton = get('picture-flag-button');
const flagForm = get('picture-flag-form');
const flagStatus = get('picture-flag-status');
const flagSend = get('picture-flag-send');
const flagHint = get('picture-flag-hint');
const FLAG_HOLD_MS = 1000;
const flagSentKey = 'wonder-atlas-flagged';
const flagDeviceKey = 'wonder-atlas-device';
const flagHoldHint = 'Press and hold for one second if this picture is wrong, unrelated or low quality.';
let flagHoldTimer = 0;
let flagHintTimer = 0;
let flagSending = false;

// Only cards with a stable ID and a picture can be reported.
const canFlag = item => Boolean(item?.id && photo(item)?.file);
const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function flaggedCards() {
  try { return new Set(JSON.parse(localStorage.getItem(flagSentKey)||'[]')); } catch { return new Set(); }
}
// One random ID per browser lets the server cap repeats. It is not tied to a person.
function flagDevice() {
  try {
    let id = localStorage.getItem(flagDeviceKey);
    if (!/^[a-f0-9]{32}$/.test(id ?? '')) {
      id = randomHex();
      localStorage.setItem(flagDeviceKey,id);
    }
    return id;
  } catch { return randomHex(); }
}

function markFlagButton(item) {
  const available = canFlag(item);
  flagBox.hidden = !available;
  if (!available) return;
  const flagged = flaggedCards().has(item.id);
  flagButton.hidden = !flagForm.hidden;
  flagButton.classList.toggle('is-flagged',flagged);
  flagButton.setAttribute('aria-disabled',String(flagged));
  get('picture-flag-text').textContent = flagged ? 'Reported for review' : 'Report this picture';
  flagHint.textContent = flagged ? 'Thanks. This picture has been sent for review.' : flagHoldHint;
}

function showFlagHint(message) {
  clearTimeout(flagHintTimer);
  flagHint.textContent = message;
  flagHintTimer = setTimeout(()=>markFlagButton(readerItem()),2500);
}

function cancelFlagHold() {
  clearTimeout(flagHoldTimer);
  flagHoldTimer = 0;
  flagButton.classList.remove('is-holding');
}

function openFlagForm() {
  const item = readerItem();
  if (!canFlag(item) || flaggedCards().has(item.id)) return;
  cancelFlagHold();
  flagForm.reset();
  flagStatus.textContent = '';
  flagForm.hidden = false;
  flagButton.hidden = true;
  flagHint.hidden = true;
  flagForm.querySelector('input[type=radio]').focus();
}

function closeFlagForm() {
  cancelFlagHold();
  const hadFocus = flagForm.contains(document.activeElement);
  flagForm.reset();
  flagForm.hidden = true;
  flagStatus.textContent = '';
  flagHint.hidden = false;
  clearTimeout(flagHintTimer);
  if (readerItems?.length) markFlagButton(readerItem());
  if (hadFocus && !flagButton.hidden) flagButton.focus({preventScroll:true});
}

flagButton.addEventListener('pointerdown',event=>{
  if (!event.isPrimary || event.button!==0 || flagButton.getAttribute('aria-disabled')==='true' || flagHoldTimer) return;
  // Stops text selection and the long-press menu on touch screens while the hold is running.
  event.preventDefault();
  flagButton.classList.add('is-holding');
  flagHoldTimer = setTimeout(()=>{
    flagHoldTimer = 0;
    flagButton.classList.remove('is-holding');
    openFlagForm();
  },FLAG_HOLD_MS);
});
for (const eventName of ['pointerup','pointerleave','pointercancel']) {
  flagButton.addEventListener(eventName,()=>{
    if (!flagHoldTimer) return;
    cancelFlagHold();
    showFlagHint('Keep holding for a second to report this picture.');
  });
}
flagButton.addEventListener('contextmenu',event=>event.preventDefault());
// Pointer presses are handled by the hold above. Keyboard and assistive-technology activation
// reports detail 0, so those open the form directly without a hold.
flagButton.addEventListener('click',event=>{
  if (event.detail===0) openFlagForm();
});
get('picture-flag-cancel').addEventListener('click',()=>{
  closeFlagForm();
  flagButton.focus({preventScroll:true});
});

function markFlagged(id) {
  const flagged = flaggedCards();
  flagged.add(id);
  try { localStorage.setItem(flagSentKey,JSON.stringify([...flagged])); } catch {}
}

flagForm.addEventListener('submit',async event=>{
  event.preventDefault();
  if (flagSending) return;
  const item = readerItem();
  const reason = new FormData(flagForm).get('flag-reason');
  if (!canFlag(item)) return;
  if (!reason) {
    flagStatus.textContent = 'Choose what is wrong first.';
    flagForm.querySelector('input[type=radio]').focus();
    return;
  }
  const art = photo(item);
  flagSending = true;
  flagSend.disabled = true;
  flagStatus.textContent = 'Sending…';
  try {
    const response = await fetch('/api/atlas-flags',{
      method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({
        cardId:item.id, clientId:flagDevice(), reason, image:art.file,
        title:item.name, description:item.description ?? '', alt:art.alt ?? '',
        note:get('picture-flag-note').value.trim()
      })
    });
    if (!response.ok) throw new Error('Report rejected: '+response.status);
    markFlagged(item.id);
    closeFlagForm();
    flagButton.focus({preventScroll:true});
  } catch {
    flagStatus.textContent = "Couldn't send the report. Check your connection and try again.";
  } finally {
    flagSending = false;
    flagSend.disabled = false;
  }
});
