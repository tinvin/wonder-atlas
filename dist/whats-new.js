/* What's new: a home-page section that lists the most recent content additions, grouped by
   collection. Picture cards open in the shelf reader; stories and cutaways link to their pages.
   Uses the shelf helpers from picture-shelves.js and the data loaded before it. */
(function(){
'use strict';
const core = window.WhatsNewCore;
const host = get('whats-new');
if (!core || !host) return;

const nouns = {picture:['picture','pictures'],story:['story','stories'],cutaway:['cutaway','cutaways']};
const entries = [];
for (const location of managedWorlds) {
  const route = shelfRoute(location.id);
  for (const cards of Object.values(location.groups)) {
    for (const item of cards) entries.push({group:'shelf:'+route,at:item.provenance?.generatedAt,kind:'picture',item,route,title:location.name});
  }
}
const stories = (window.WonderStoryData || []).map(story=>({group:'stories',at:story.provenance?.generatedAt,kind:'story',story,route:'stories',title:'Illustrated Stories'}));
const cutaways = (window.CutawayCore?.pilots || []).map(pilot=>({group:'cutaways',at:pilot.provenance?.createdAt,kind:'cutaway',pilot,route:'cutaways',title:'Cutaways'}));
// Only the newest few stories: a re-dated batch of older stories would otherwise fill the row.
const storyLimit = 3;
const newestStories = stories.map((entry,order)=>({entry,order,time:core.addedTime(entry.at)}))
  .filter(({time})=>time!==null).sort((a,b)=>b.time-a.time||a.order-b.order).slice(0,storyLimit);
entries.push(...newestStories.map(({entry})=>entry),...cutaways);
renderChangeLog([...entries.filter(entry=>entry.kind==='picture'),...stories,...cutaways]);

// Internal change log: every dated addition and update, in fine print at the foot of the page.
// Built on first open so the home page does not pay for the full list.
function renderChangeLog(all) {
  const log = get('change-log');
  if (!log) return;
  const name = entry => entry.kind==='picture' ? entry.item.name : entry.kind==='story' ? entry.story.title : entry.pilot.title;
  const model = entry => (entry.kind==='picture' ? entry.item.provenance?.model : entry.kind==='story' ? entry.story.provenance?.model : entry.pilot.provenance?.author) || '';
  const logged = [
    ...all.map(entry=>({...entry,action:'Added'})),
    ...all.filter(entry=>entry.kind==='picture' && entry.item.updatedAt).map(entry=>({...entry,action:'Updated',at:entry.item.updatedAt}))
  ];
  const days = core.changeLog(logged);
  if (!days.length) return;
  log.hidden = false;
  log.querySelector('summary').textContent = 'Change log ('+logged.length+' entries)';
  log.addEventListener('toggle',()=>{
    if (!log.open || log.dataset.built) return;
    log.dataset.built = '1';
    const list = document.createElement('div');
    list.className = 'change-log-days';
    list.innerHTML = days.map(day=>'<section><h3><time datetime="'+day.day+'">'+
      esc(new Date(day.day+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}))+'</time></h3><ul>'+
      day.groups.map(group=>{
        const first = group.entries[0];
        const models = [...new Set(group.entries.map(model).filter(Boolean))];
        return '<li><b>'+esc(group.action)+'</b> '+esc(core.countLabel(group.count,...nouns[first.kind]).replace(' new ',' '))+
          ' in <a href="#'+esc(first.route)+'">'+esc(first.title)+'</a>'+(models.length?' <span class="change-log-model">('+esc(models.join(', '))+')</span>':'')+
          ': '+group.entries.map(entry=>esc(name(entry))).join(', ')+'</li>';
      }).join('')+'</ul></section>').join('');
    log.appendChild(list);
  });
}

const batches = core.recentAdditions(entries,{limit:5,perBatch:12});
const batchPictures = new Map();

function tile(entry,i) {
  if (entry.kind==='picture') return shelfCard(entry.item,' data-whats-new-batch="'+i+'"');
  const art = entry.kind==='story' ?
    '<img loading="lazy" decoding="async" src="'+esc(entry.story.scenes[0].image.file)+'" alt="" draggable="false">' :
    window.CutawayCore.svg(entry.pilot,'whats-new-thumb');
  const href = entry.kind==='story' ? '#story/'+entry.story.id : '#cutaways/'+entry.pilot.id;
  const title = entry.kind==='story' ? entry.story.title : entry.pilot.title;
  return '<a class="shelf-card" href="'+esc(href)+'"'+(entry.kind==='story'?' data-story-return="#top"':'')+'>'+art+
    '<span class="shelf-card-label">'+esc(title)+'<span class="shelf-speaker" aria-hidden="true">›</span></span></a>';
}

host.hidden = !batches.length;
host.innerHTML = '<div class="section-head"><h2 id="whats-new-title">What\'s new</h2></div>'+batches.map((batch,i)=>{
  const first = batch.entries[0];
  if (first.kind==='picture') batchPictures.set(i,batch.entries.map(entry=>entry.item));
  const id = 'whats-new-strip-'+i;
  const label = esc(first.title);
  return '<section class="picture-shelf whats-new-batch" aria-labelledby="whats-new-label-'+i+'"><div class="shelf-row-heading">'+
    '<div class="whats-new-heading"><h3 id="whats-new-label-'+i+'">'+label+'</h3>'+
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

host.addEventListener('click',event=>{
  const control = event.target.closest('[data-shelf-scroll]');
  if (control) {
    if (control.getAttribute('aria-disabled')==='true') return;
    const strip = get(control.getAttribute('aria-controls'));
    strip.scrollBy({left:Number(control.dataset.shelfScroll)*strip.clientWidth*.8,
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    return;
  }
  const card = event.target.closest('[data-whats-new-batch]');
  if (card) openShelfReader(card,batchPictures.get(Number(card.dataset.whatsNewBatch)));
});
})();
