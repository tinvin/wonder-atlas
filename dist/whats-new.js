/* What's new: a home-page section that lists the most recent content additions, grouped by
   collection. Picture cards open in the shelf reader; stories and cutaways link to their pages.
   Uses the shelf helpers from picture-shelves.js and the data loaded before it. */
(function(){
'use strict';
const core = window.WhatsNewCore;
const host = get('whats-new');
if (!core || !host) return;

// The section shows the newest maxEntries items the reader hasn't visited yet. Items from the last
// week come first; when fewer than that are unvisited, older dated items backfill the rest.
// Visited entries are remembered on this device only.
const maxEntries = 60, seenKey = 'wonder-atlas-whats-new-seen';
let seenKeys = [];
try { const saved = JSON.parse(localStorage.getItem(seenKey)); if (Array.isArray(saved)) seenKeys = saved.filter(key=>typeof key==='string'); } catch {}
const seen = new Set(seenKeys);
function markSeen(keys) {
  const fresh = keys.filter(key=>key && !seen.has(key));
  if (!fresh.length) return;
  for (const key of fresh) seen.add(key);
  seenKeys = seenKeys.concat(fresh).slice(-400);
  try { localStorage.setItem(seenKey,JSON.stringify(seenKeys)); } catch {}
}

const entries = [];
for (const location of managedWorlds) {
  const route = shelfRoute(location.id);
  for (const cards of Object.values(location.groups)) {
    for (const item of cards) entries.push({key:'picture:'+route+':'+(item.id ?? item.track),group:'shelf:'+route,at:item.provenance?.generatedAt,kind:'picture',item,route,title:location.name});
  }
}
// Only the newest few stories: a re-dated batch of older stories would otherwise fill the row.
const storyLimit = 3;
const datedStories = (window.WonderStoryData || []).map((story,order)=>({story,order,time:core.addedTime(story.provenance?.generatedAt)}))
  .filter(({time})=>time!==null).sort((a,b)=>b.time-a.time||a.order-b.order).slice(0,storyLimit);
for (const {story} of datedStories) {
  entries.push({key:'story:'+story.id,group:'stories',at:story.provenance.generatedAt,kind:'story',story,route:'stories',title:'Illustrated Stories'});
}
for (const pilot of window.CutawayCore?.pilots || []) {
  entries.push({key:'cutaway:'+pilot.id,group:'cutaways',at:pilot.provenance?.createdAt,kind:'cutaway',pilot,route:'cutaways',title:'Cutaways'});
}

const batches = core.recentAdditions(entries,{limit:10,perBatch:12,seen,max:maxEntries});
const batchPictures = new Map(), batchKeys = new Map();
const nouns = {picture:['picture','pictures'],story:['story','stories'],cutaway:['cutaway','cutaways']};

function tile(entry,i) {
  if (entry.kind==='picture') return shelfCard(entry.item,' data-whats-new-batch="'+i+'" data-key="'+esc(entry.key)+'"');
  const art = entry.kind==='story' ?
    '<img loading="lazy" decoding="async" src="'+esc(entry.story.scenes[0].image.file)+'" alt="" draggable="false">' :
    window.CutawayCore.svg(entry.pilot,'whats-new-thumb');
  const href = entry.kind==='story' ? '#story/'+entry.story.id : '#cutaways/'+entry.pilot.id;
  const title = entry.kind==='story' ? entry.story.title : entry.pilot.title;
  return '<a class="shelf-card" href="'+esc(href)+'" data-key="'+esc(entry.key)+'"'+(entry.kind==='story'?' data-story-return="#top"':'')+'>'+art+
    '<span class="shelf-card-label">'+esc(title)+'<span class="shelf-speaker" aria-hidden="true">›</span></span></a>';
}

host.hidden = !batches.length;
host.innerHTML = '<div class="section-head"><h2 id="whats-new-title">What\'s new</h2></div>'+batches.map((batch,i)=>{
  const first = batch.entries[0];
  if (first.kind==='picture') batchPictures.set(i,batch.entries.map(entry=>entry.item));
  const id = 'whats-new-strip-'+i;
  batchKeys.set('whats-new-batch-'+i,batch.entries.map(entry=>entry.key));
  const label = esc(first.title);
  return '<section class="picture-shelf whats-new-batch" id="whats-new-batch-'+i+'" aria-labelledby="whats-new-label-'+i+'"><div class="shelf-row-heading">'+
    '<div class="whats-new-heading"><h3 id="whats-new-label-'+i+'" data-heading-route="'+esc(first.route)+'">'+label+'</h3>'+
    '<p class="whats-new-meta">'+esc(core.countLabel(batch.count,...nouns[first.kind]))+' · '+
    '<time datetime="'+esc(batch.at)+'">'+esc(core.dateLabel(batch.at))+'</time> · '+
    '<a href="#'+esc(first.route)+'">See all<span class="sr"> '+label+'</span> ›</a></p></div>'+
    '<div class="shelf-scroll-controls" hidden>'+
    '<button class="shelf-scroll" type="button" data-shelf-scroll="-1" aria-label="Previous new '+label+'" aria-controls="'+id+'"><span aria-hidden="true">‹</span></button>'+
    '<button class="shelf-scroll" type="button" data-shelf-scroll="1" aria-label="Next new '+label+'" aria-controls="'+id+'"><span aria-hidden="true">›</span></button>'+
    '</div></div><div class="shelf-strip" id="'+id+'">'+batch.entries.map(entry=>tile(entry,i)).join('')+'</div></section>';
}).join('');

const resize = new ResizeObserver(observed=>{
  for (const {target} of observed) updateShelfControls(target);
});
for (const strip of host.querySelectorAll('.shelf-strip')) {
  strip.addEventListener('scroll',()=>updateShelfControls(strip),{passive:true});
  resize.observe(strip);
  updateShelfControls(strip);
}

// Arriving at a story or cutaway by any route counts as visiting it.
function markHashSeen() {
  const [kind,id] = location.hash.slice(1).split('/');
  if (id && (kind==='story' || kind==='cutaways')) markSeen([(kind==='story'?'story:':'cutaway:')+decodeURIComponent(id)]);
}
window.addEventListener('hashchange',markHashSeen);
markHashSeen();

host.addEventListener('click',event=>{
  const control = event.target.closest('[data-shelf-scroll]');
  if (control) {
    if (control.getAttribute('aria-disabled')==='true') return;
    const strip = get(control.getAttribute('aria-controls'));
    strip.scrollBy({left:Number(control.dataset.shelfScroll)*strip.clientWidth*.8,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    return;
  }
  const more = event.target.closest('.whats-new-meta a');
  if (more) { markSeen(batchKeys.get(more.closest('.whats-new-batch').id)||[]); return; }
  const link = event.target.closest('a.shelf-card');
  if (link) { markSeen([link.dataset.key]); return; }
  const card = event.target.closest('[data-whats-new-batch]');
  if (card) markSeen([card.dataset.key]);
  if (card) openShelfReader(card,batchPictures.get(Number(card.dataset.whatsNewBatch)));
});
})();
