const pictureShelves = get('picture-shelves');
const pictureReader = get('picture-reader');
const shelfReaderImage = get('shelf-reader-image');
const shelfZoom = get('shelf-zoom');
const shelfPageStrip = get('shelf-page-strip');
const shelfRows = get('picture-shelf-rows');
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
  feature.hidden = !hasMap && !children.length;
  const description = '';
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
  const dexItems = dexCards(location);
  if (dexItems.length) return renderDex(dexItems);
  shelfRows.innerHTML = shelfGroups.map((shelf,i)=>{
    const id = 'shelf-row-'+i;
    const label = esc(shelf.label);
    const cards = shelf.items.map(item=>shelfCard(item,' data-shelf-group="'+i+'"')).join('');
    return '<section class="picture-shelf" aria-labelledby="shelf-label-'+i+'"><div class="shelf-row-heading">'+
      '<h3 id="shelf-label-'+i+'">'+label+'</h3>'+shelfMedal(shelf)+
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

// Numbered-collection layout: a section whose cards all carry a dex block lists them in number
// order. A dex block is {number, types[], category, height, weight, stage}; a section with any
// unnumbered card keeps its ordinary shelves.
const dexCards = location => {
  const items = Object.values(location.groups).flat();
  return items.length && items.every(item=>Number.isInteger(item.dex?.number)) ?
    items.sort((a,b)=>a.dex.number-b.dex.number) : [];
};
const dexNumber = n => '#'+String(n).padStart(4,'0');
const dexKind = name => String(name).toLowerCase().replace(/[^a-z]/g,'');
// A type that is in the type chart is a button that says its name and what it beats; any other is plain text.
const typeChip = (type,extra='') => {
  const kind = dexKind(type), listed = window.TypeCore?.known(kind);
  return listed ? '<button type="button" class="dex-type'+extra+'" data-kind="'+kind+'" data-type-say="'+kind+'" aria-label="'+esc(type)+' type. Hear it">'+
      '<span aria-hidden="true">'+window.TypeCore.kind(kind).symbol+'</span> '+esc(type)+'</button>' :
    '<span class="dex-type'+extra+'" data-kind="'+kind+'">'+esc(type)+'</span>';
};
const dexTypes = dex => (dex.types ?? []).map(type=>typeChip(type)).join('');
function sayType(kind) {
  window.FeatureVoice?.play(['types-'+kind+'-attack']);
}

// A numbered card is a frame, not one big button: the picture and name open the detail page, each
// type badge says that type aloud, and the speaker at the bottom plays the card's own narration.
function dexCard(item) {
  const {dex} = item;
  const foil = item.id && typeof quizStore!=='undefined' && QuizLogic.isFoil(quizStore.state,item.id) ? ' foil' : '';
  const kinds = (dex.types ?? []).map(dexKind);
  const facts = [dex.category,dex.height,dex.weight].filter(Boolean).map(esc).join(' · ');
  return '<div class="dex-card'+foil+'" data-kind="'+(kinds[0] ?? '')+'"'+(kinds[1] ? ' data-kind2="'+kinds[1]+'"' : '')+'>'+
    '<button type="button" class="dex-open" data-shelf-item="'+item.track+'" data-shelf-group="0" aria-label="Open '+esc(item.name)+'">'+
    '<span class="dex-head"><span class="dex-name">'+esc(item.name)+'</span><span class="dex-stage">'+esc(dex.stage ?? '')+'</span></span>'+
    '<span class="dex-art">'+shelfPicture(item)+'</span></button>'+
    '<span class="dex-types">'+dexTypes(dex)+'</span>'+
    (facts ? '<span class="dex-facts">'+facts+'</span>' : '')+
    '<span class="dex-foot"><span class="dex-number">'+dexNumber(dex.number)+'</span><button type="button" class="dex-listen" data-shelf-item="'+item.track+'" data-shelf-group="0" aria-label="Hear about '+esc(item.name)+'"><span class="shelf-speaker" aria-hidden="true">▶</span></button></span></div>';
}

function renderDex(items) {
  shelfGroups = [{label:'All entries',items}];
  shelfRows.innerHTML = '<section class="picture-shelf dex-shelf" aria-label="Entries in number order"><p class="dex-count">'+
    items.length+' entries, in number order</p><div class="dex-grid">'+items.map(dexCard).join('')+'</div></section>';
  // The shortcut wears a picture of one of this section's own entries (the first by number), with the sword beside the label.
  const art = shelfPicture(items.find(item=>photo(item)) ?? items[0]);
  get('shelf-shortcuts').innerHTML += '<a class="shelf-shortcut type-chart-shortcut" href="#types">'+art+'<span aria-hidden="true">⚔️</span> Type Chart</a>';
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

// Medals: how often a card was heard (corner badge) and how much of a shelf is done (heading medal).
function cardBadge(item) {
  const medals = window.WonderMedals, passport = window.WonderPassport;
  if (!medals || !passport?.store || !(item.id ?? discovery(item))) return '';
  return medals.playBadgeHtml(passport.store.playCount(passportCardId(item)));
}
function shelfMedal(shelf) {
  const medals = window.WonderMedals, passport = window.WonderPassport;
  if (!medals || !passport?.store) return '';
  const progress = passport.shelfProgress(shelf.items.map(passportCardId),passport.store.state.heardCards);
  return medals.doneMedalHtml(progress.heard,progress.total);
}

function shelfCard(item,attributes='') {
  const foil = item.id && typeof quizStore!=='undefined' && QuizLogic.isFoil(quizStore.state,item.id) ? ' foil' : '';
  return '<button type="button" class="shelf-card'+foil+'" data-shelf-item="'+item.track+'"'+attributes+'>'+cardBadge(item)+shelfPicture(item)+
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
destinations.push(['scale-explorer','Scale Explorer','<span class="nav-quiz-symbol" aria-hidden="true">🔭</span>']);
destinations.push(['quiz','Quiz Arcade','<span class="nav-quiz-symbol" aria-hidden="true">🧩</span>']);
destinations.push(['passport','My Passport','<span class="nav-quiz-symbol" aria-hidden="true">📔</span>']);
destinations.push(['types','Type Chart','<span class="nav-quiz-symbol" aria-hidden="true">⚔️</span>']);
destinations.push(['voyage','Voyage','<span class="nav-quiz-symbol" aria-hidden="true">✈️</span>']);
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
  pictureReader.scrollTop = 0;
  get('shelf-reader-description').textContent = (item.dex ? dexNumber(item.dex.number)+' · '+(item.dex.types ?? []).join(' / ')+'. ' : '')+item.description;
  get('shelf-reader-fact').textContent = item.fact;
  const typeRow = get('shelf-reader-types');
  typeRow.innerHTML = (item.dex?.types ?? []).map(type=>typeChip(type,' is-large')).join('');
  typeRow.hidden = !typeRow.innerHTML;
  get('shelf-reader-provenance').textContent = itemProvenanceLabel(item);
  const source = get('shelf-reader-source');
  source.hidden = !item.link;
  if (item.link) source.href = item.link;
  updateBookmark(item);
  window.AtlasReport.refresh();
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
  const type = event.target.closest('[data-type-say]');
  if (type) { sayType(type.dataset.typeSay); return; }
  const card = event.target.closest('[data-shelf-item]');
  if (card) openShelfReader(card,shelfGroups[Number(card.dataset.shelfGroup)].items);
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
// A quiet report control for the picture on screen (see feedback.js).
const shelfReport = window.AtlasReport.button(()=>{
  const item = readerItems?.[readerIndex];
  if (!item) return null;
  const art = photo(item);
  return {kind:'card', id:item.id || discovery(item), title:item.name,
    text:[item.description,item.fact].filter(Boolean).join(' '),
    image:art?.file, alt:art?.alt, audio:'audio/'+((typeof atlasSupplementalNarration==='undefined' ? undefined : atlasSupplementalNarration[readerTrack()]) ?? item.narrationFile ?? readerTrack()+'.mp3')};
},{noun:'picture'});
document.querySelector('#picture-reader .shelf-reader-tools').appendChild(shelfReport);

get('shelf-reader-types').addEventListener('click',event=>{
  const type = event.target.closest('[data-type-say]');
  if (type) sayType(type.dataset.typeSay);
});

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
  if ((event.target===shelfReaderImage && pictureZoom.zoomed) || (event.key!=='ArrowLeft' && event.key!=='ArrowRight')) return;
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



// Swipe down anywhere on an open picture to close it, like dragging a sheet away. Only a mostly vertical
// downward drag counts, only when the picture is not zoomed (a zoomed picture pans instead) and the page is
// scrolled to the top (otherwise the drag scrolls it). The sheet follows the finger and springs back when
// the drag is short or reverses.
const swipeClose = {id:null,x:0,y:0,dy:0,active:false,at:0,last:0,speed:0};
const swipeBlocked = target => Boolean(target.closest('#shelf-page-strip,.shelf-reader-transcript[open] p,input,textarea'));
function swipeSheet(dy,animated) {
  const page = pictureReader.firstElementChild;
  page.style.transition = animated ? 'transform .2s ease-out' : 'none';
  page.style.transform = dy ? 'translateY('+dy+'px)' : '';
}
pictureReader.addEventListener('touchstart',event=>{
  if (swipeClose.id!==null || event.touches.length!==1 || pictureZoom.zoomed || pictureReader.scrollTop>0 || swipeBlocked(event.target)) return;
  const touch = event.changedTouches[0];
  Object.assign(swipeClose,{id:touch.identifier,x:touch.clientX,y:touch.clientY,dy:0,active:false,at:event.timeStamp,last:event.timeStamp,speed:0});
},{passive:true});
pictureReader.addEventListener('touchmove',event=>{
  if (swipeClose.id===null) return;
  if (event.touches.length>1 || pictureZoom.zoomed) { swipeClose.id = null; swipeSheet(0,true); return; }
  const touch = Array.from(event.changedTouches).find(t=>t.identifier===swipeClose.id);
  if (!touch) return;
  const dx = touch.clientX-swipeClose.x, dy = touch.clientY-swipeClose.y;
  if (!swipeClose.active) {
    if (Math.abs(dx)>10 && Math.abs(dx)>Math.abs(dy)) { swipeClose.id = null; return; }
    if (dy<-10 || pictureReader.scrollTop>0) { swipeClose.id = null; return; }
    if (dy<=10) return;
    swipeClose.active = true;
  }
  if (event.cancelable) event.preventDefault();
  const elapsed = Math.max(1,event.timeStamp-swipeClose.last);
  swipeClose.speed = (dy-swipeClose.dy)/elapsed;
  swipeClose.last = event.timeStamp;
  swipeClose.dy = Math.max(0,dy);
  swipeSheet(swipeClose.dy,false);
},{passive:false});
function endSwipe(event) {
  if (swipeClose.id===null) return;
  const touch = Array.from(event.changedTouches).find(t=>t.identifier===swipeClose.id);
  if (!touch) return;
  const {active,dy,speed} = swipeClose;
  swipeClose.id = null;
  if (!active) return;
  const far = dy>Math.min(160,window.innerHeight*.22) || (dy>50 && speed>.6);
  if (event.type==='touchend' && far) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finish = ()=>{ pictureReader.close(); swipeSheet(0,false); };
    if (reduce) finish();
    else {
      swipeSheet(window.innerHeight,true);
      setTimeout(finish,200);
    }
  } else swipeSheet(0,!matchMedia('(prefers-reduced-motion: reduce)').matches);
}
pictureReader.addEventListener('touchend',endSwipe,{passive:true});
pictureReader.addEventListener('touchcancel',endSwipe,{passive:true});
