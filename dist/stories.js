/* Illustrated Stories: a single HTMLAudioElement is the clock, never a slideshow timer.
   Safari 15 compatible. Only two image layers and one look-ahead image are retained. */
(function(){
'use strict';
const data=window.WonderStoryData||[];
const root=document.createElement('section');root.id='stories';root.hidden=true;
root.setAttribute('aria-label','Illustrated stories');document.querySelector('main').appendChild(root);
const audio=document.createElement('audio');audio.id='story-narrator';audio.preload='metadata';audio.setAttribute('playsinline','');root.appendChild(audio);
const view=document.createElement('div');root.appendChild(view);
let story=null,scene=-1,layer=0,request=0,pendingTime=null,lookahead=null,saveAt=0,scrubbing=false,wasPlaying=false,seekTarget=null,zoom=null,hideTimer=0;
const h=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el=id=>document.getElementById(id);
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const routeFor=s=>'#story/'+s.id;
const svg=(body,fill=true)=>'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" '+(fill?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"')+'>'+body+'</svg>';
const icons={
 play:svg('<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>'),
 pause:svg('<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>'),
 replay:svg('<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',false),
 previous:svg('<rect x="5" y="5" width="2.5" height="14" rx="1"/><path d="M19 6.2v11.6a1 1 0 0 1-1.55.83L9.6 13.2a1.4 1.4 0 0 1 0-2.4l7.85-5.43A1 1 0 0 1 19 6.2z"/>'),
 next:svg('<rect x="16.5" y="5" width="2.5" height="14" rx="1"/><path d="M5 6.2v11.6a1 1 0 0 0 1.55.83l7.85-5.43a1.4 1.4 0 0 0 0-2.4L6.55 5.37A1 1 0 0 0 5 6.2z"/>'),
 back:svg('<path d="M15 5l-7 7 7 7"/>',false),
 captions:svg('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M10.5 10.2a2.3 2.3 0 1 0 0 3.6M17 10.2a2.3 2.3 0 1 0 0 3.6"/>',false),
 zoomIn:svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.5-4.5M10.5 7.5v6M7.5 10.5h6"/>',false),
 zoomOut:svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.5-4.5M7.5 10.5h6"/>',false),
 fullscreen:svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',false),
 exitFullscreen:svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',false)
};
const captionsKey='atlas-story-captions';
function captionsOn(){try{return localStorage.getItem(captionsKey)!=='off';}catch(_){return true;}}
const fullscreenElement=()=>document.fullscreenElement||document.webkitFullscreenElement||null;
const fullscreenAvailable=()=>!!(document.fullscreenEnabled||document.webkitFullscreenEnabled);
function readProgress(s){try{return JSON.parse(localStorage.getItem('atlas-story:'+s.id))||{};}catch(_){return {};}}
function save(){const time=pendingTime??audio.currentTime;if(!story||!Number.isFinite(time))return;try{localStorage.setItem('atlas-story:'+story.id,JSON.stringify({time,version:story.audio,rate:audio.playbackRate}));}catch(_){} }
function pause(){audio.pause();save();}
function status(message){const node=el('story-status');if(node)node.textContent=message;}
function play(){
 if(!story)return;
 const old=document.getElementById('narrator');if(old)old.pause();
 if(audio.ended)audio.currentTime=0;
 const result=audio.play();if(result)result.catch(()=>status('Tap Play to start or resume the story.'));
}
function jump(time){if(!story)return;const t=Math.max(0,Math.min(story.duration-.01,time));
 seekTarget=t;
 if(audio.readyState>=1){audio.currentTime=t;pendingTime=null;}else pendingTime=t;
 scrubbing=false;sync(t,true);save();updatePlayButton();
}
function seekPicture(index){
 const cue=story&&story.scenes[index];
 if(!cue)return false;
 status('');
 jump(cue.start);
 announce('Picture '+(index+1)+' of '+story.scenes.length+': '+cue.title);
 return true;
}
// Screen readers hear a scene change the reader asked for; playback itself stays quiet.
function announce(message){const node=el('story-announcer');if(node)node.textContent=message;}
function markerMarkup(s){
 return s.scenes.map((cue,index)=>{
  const start=cue.start;
  const left=index?(s.scenes[index-1].start+start)/2:0;
  const right=index+1<s.scenes.length?(start+s.scenes[index+1].start)/2:s.duration;
  const label='Picture '+(index+1)+': '+cue.title+' ('+clock(start)+')';
  return '<button type="button" class="story-marker" tabindex="-1" data-picture="'+index+
   '" style="left:'+100*left/s.duration+'%;width:'+100*(right-left)/s.duration+'%;--cue-offset:'+100*(start-left)/(right-left)+
   '%" aria-label="'+h(label)+'" title="'+h(label)+'"></button>';
 }).join('');
}
function pictureControls(){
 const markers=el('story-markers');
 markers.onclick=e=>{
  const marker=e.target.closest('.story-marker');
  if(marker)seekPicture(Number(marker.dataset.picture));
 };
 markers.onkeydown=e=>{
  const marker=e.target.closest('.story-marker');
  if(!marker)return;
  const index=Number(marker.dataset.picture);
  const direction=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
  if(!direction)return;
  e.preventDefault();
  const next=markers.children[index+direction];
  if(!next)return;
  seekPicture(index+direction);
  next.focus();
 };
 const frame=view.querySelector('.story-frame');
 zoom=window.WonderZoom.attach(frame,{
  stage:()=>frame.querySelector('.story-stage'),
  image:()=>frame.querySelector('img.visible')||frame.querySelector('img'),
  onSwipe:direction=>seekPicture(scene+direction),
  onTap:()=>player().classList.contains('chrome-hidden')?showChrome():hideChrome(),
  onZoom:zoomed=>{player().classList.toggle('is-zoomed',zoomed);updateZoomButtons();if(zoomed)hideChrome();else showChrome();},
  onScale:updateZoomButtons,
  onResize:placeCenterControls
 });
 frame.addEventListener('keydown',e=>{
  if(e.target!==frame||zoom.zoomed||e.altKey||e.ctrlKey||e.metaKey)return;
  const direction=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
  if(direction){e.preventDefault();seekPicture(scene+direction);}
 });
}
const player=()=>el('story-player');
// Centre the play controls on the picture itself, which sits high on an upright phone.
function placeCenterControls(){
 const p=player();if(!p||!zoom)return;
 const box=zoom.box();p.style.setProperty('--picture-middle',Math.round(box.y+box.height/2)+'px');
}
function updateZoomButtons(){
 const zoomIn=el('story-zoom-in'),zoomOut=el('story-zoom-out');
 if(!zoomIn||!zoom)return;
 zoomOut.hidden=!zoom.zoomed;
 zoomIn.disabled=zoom.scale>=zoom.max-.01;
}
// Movie-player chrome: shown while paused or after any interaction, hidden after a few
// quiet seconds of playback so the picture gets the whole screen. A tap toggles it.
function showChrome(){
 const p=player();if(!p)return;
 p.classList.remove('chrome-hidden');scheduleHide();
}
function hideChrome(){
 const p=player();if(!p)return;
 clearTimeout(hideTimer);p.classList.add('chrome-hidden');
}
function scheduleHide(){
 clearTimeout(hideTimer);
 if(!story||audio.paused||scrubbing)return;
 hideTimer=setTimeout(()=>{
  const active=document.activeElement,p=player();
  // Never hide controls out from under someone using the keyboard.
  if(p&&p.contains(active)&&!active.matches('.story-frame')&&active.matches(':focus-visible'))return;
  if(!scrubbing&&!audio.paused)hideChrome();
 },3500);
}
function chooseImage(index,instant){
 if(!story||index===scene)return;
 const markers=el('story-markers').children;
 if(scene>=0){
  markers[scene].removeAttribute('aria-current');
  markers[scene].tabIndex=-1;
 }
 scene=index;const cue=story.scenes[index];const token=++request;
 markers[index].setAttribute('aria-current','true');
 markers[index].tabIndex=0;
 el('story-scene-title').textContent=cue.title;
 el('story-caption').textContent=cue.text;
 el('story-caption').parentElement.scrollTop=0;
 if(zoom&&zoom.zoomed)zoom.reset(false);
 el('story-dots').textContent=(index+1)+' / '+story.scenes.length;
 el('story-prev').disabled=index===0;el('story-next').disabled=index===story.scenes.length-1;
 view.querySelectorAll('[data-chapter]').forEach(b=>{
  const active=b.dataset.chapter===cue.chapter;b.setAttribute('aria-current',active?'true':'false');
 });
 // Load into a detached image first. A late decode may not replace a newer seek.
 const stage=view.querySelector('.story-stage');if(stage)stage.classList.add('img-host-loading');
 const loading=new Image();loading.onload=function(){
  if(stage)stage.classList.remove('img-host-loading');
  if(token!==request||!story)return;
  const pictures=view.querySelectorAll('.story-stage img');
  const next=pictures[1-layer],previous=pictures[layer];
  next.style.transition=previous.style.transition=instant?'none':'';
  next.src=cue.image.file;next.alt=cue.image.alt;next.dataset.scene=index;
  next.style.animation='none';void next.offsetWidth;next.style.animation='';
  next.classList.add('visible');previous.classList.remove('visible');layer=1-layer;
  el('story-image-error').hidden=true;
  placeCenterControls();
  lookahead=new Image();if(story.scenes[index+1])lookahead.src=story.scenes[index+1].image.file;
 };loading.onerror=function(){if(stage)stage.classList.remove('img-host-loading');if(token===request){el('story-image-error').hidden=false;status('This picture could not load. Narration and chapters still work.');}};
 loading.src=cue.image.file;
}
function sync(time,instant){
 if(!story||!el('story-seek'))return;
 const index=window.WonderStoryTimeline.sceneAt(story.scenes,time);
 chooseImage(index,instant);
 const position=Math.min(time,story.duration);
 if(!scrubbing)el('story-seek').value=position;
 el('story-seek').style.setProperty('--story-progress',100*position/story.duration+'%');
 el('story-time').textContent=clock(time)+' / '+clock(story.duration);
 el('story-seek').setAttribute('aria-valuetext',clock(time)+' of '+clock(story.duration));
 if(!scrubbing&&(time-saveAt>5||time<saveAt)){saveAt=time;save();}
}
function levelNote(s){
 const first=(s.prerequisites||[]).map(id=>data.find(t=>t.id===id)).filter(Boolean);
 return (s.readingAge?'<span class="story-level">Reading age '+s.readingAge+'+</span>':'')+
  (first.length?'<span class="story-prereq">Helpful first: '+first.map(t=>h(t.title)).join(', ')+'</span>':'');
}
function listing(){
 root.classList.remove('story-cinema');document.body.classList.remove('story-cinema-open');document.documentElement.classList.remove('story-cinema-open');
 leaveFullscreen();clearTimeout(hideTimer);zoom=null;
 story=null;scene=-1;request++;pendingTime=null;scrubbing=false;audio.removeAttribute('src');audio.load();lookahead=null;
 view.innerHTML='<div class="story-intro"><span class="kicker">Watch · Listen · Discover</span><h2 tabindex="-1" id="stories-title" data-heading-route="stories" data-heading-fallback="stories-title">Illustrated Stories</h2><p>Settle into a story. Follow the pictures, listen, and explore at your own pace.</p></div><div class="story-library">'+data.map(s=>'<a class="story-card" href="'+routeFor(s)+'"><img src="'+h(s.scenes[0].image.file)+'" alt="'+h(s.scenes[0].image.alt)+'"><div><span class="kicker">'+h(s.kind)+' · '+Math.round(s.duration/60)+' min · '+s.scenes.length+' pictures</span><h3>'+h(s.title)+'</h3><p>'+h(s.subtitle)+'</p>'+levelNote(s)+'<span class="btn primary">▶ Play story</span></div></a>').join('')+'</div>';
 el('stories-title').focus({preventScroll:true});
}
function open(s,returnTo='#stories'){
 story=s;scene=-1;layer=0;request++;lookahead=null;scrubbing=false;clearTimeout(hideTimer);
 const saved=readProgress(s);const resume=saved.version===s.audio&&saved.time>2&&saved.time<s.duration-3?saved.time:0;
 saveAt=resume;pendingTime=resume;
 const backLabel=returnTo==='#stories'?'Back to stories':'Back';
 view.innerHTML='<div class="story-player'+(captionsOn()?'':' captions-off')+'" id="story-player" role="region" aria-labelledby="story-player-title">'+
 '<figure class="story-frame" tabindex="0" aria-label="Story picture. Pinch, double-tap or use plus and minus to zoom.">'+
  '<div class="story-stage"><img alt="" draggable="false"><img alt="" draggable="false"></div>'+
  '<p id="story-image-error" hidden>Picture unavailable</p></figure>'+
 '<div class="story-top story-chrome">'+
  '<a class="story-icon-button story-close" href="'+h(returnTo)+'" aria-label="'+backLabel+'" title="'+backLabel+'">'+icons.back+'</a>'+
  '<div class="story-heading-block"><h2 class="story-title" id="story-player-title" tabindex="-1">'+h(s.title)+'</h2>'+
   '<p class="story-scene-line"><span class="story-dots" id="story-dots">1 / '+s.scenes.length+'</span><span class="story-scene-heading" id="story-scene-title"></span></p></div>'+
  '</div>'+
 '<div class="story-center story-chrome">'+
  '<button type="button" class="story-icon-button story-step" id="story-prev" aria-label="Previous scene" title="Previous scene">'+icons.previous+'</button>'+
  '<button type="button" class="story-icon-button story-play" id="story-play" aria-label="Play story" title="Play">'+icons.play+'</button>'+
  '<button type="button" class="story-icon-button story-step" id="story-next" aria-label="Next scene" title="Next scene">'+icons.next+'</button></div>'+
 '<div class="story-bottom">'+
  '<div class="story-caption-area" data-zoom-ignore><p id="story-caption"></p></div>'+
  '<div class="story-controls story-chrome">'+
   '<div class="story-timeline"><div class="story-track"><div class="story-markers" id="story-markers" role="group" aria-label="Jump to a picture">'+markerMarkup(s)+'</div>'+
   '<input type="range" id="story-seek" min="0" max="'+s.duration+'" step="0.1" value="0" aria-label="Story position"></div><span id="story-time"></span></div>'+
   '<div class="story-toolbar">'+
    '<button type="button" class="story-icon-button" id="story-captions" aria-pressed="'+captionsOn()+'" aria-label="Captions" title="Captions">'+icons.captions+'</button>'+
    '<p class="item-provenance story-provenance" title="'+h(s.provenance&&s.provenance.generatedAt?'Written by '+s.provenance.model+' at '+s.provenance.generatedAt:'Authoring model not recorded')+'">'+h(itemProvenanceLabel(s))+'</p>'+
    '<div class="story-tools-end">'+
     '<button type="button" class="story-icon-button" id="story-zoom-out" aria-label="Zoom out" title="Zoom out" hidden>'+icons.zoomOut+'</button>'+
     '<button type="button" class="story-icon-button" id="story-zoom-in" aria-label="Zoom in" title="Zoom in">'+icons.zoomIn+'</button>'+
     (fullscreenAvailable()?'<button type="button" class="story-icon-button" id="story-fullscreen" aria-label="Full screen" title="Full screen">'+icons.fullscreen+'</button>':'')+
    '</div></div></div></div>'+
 '<p id="story-status" role="status">'+(resume?'Your place is saved.':'')+'</p>'+
 '<p class="sr" id="story-announcer" aria-live="polite"></p></div>';
 audio.src=s.audio;audio.playbackRate=1;
 pictureControls();sync(resume,true);
 root.classList.toggle('story-no-motion',matchMedia('(prefers-reduced-motion: reduce)').matches);
 root.classList.add('story-cinema');document.body.classList.add('story-cinema-open');document.documentElement.classList.add('story-cinema-open');root.classList.remove('is-playing');
 el('story-play').onclick=()=>audio.paused?play():pause();
 el('story-prev').onclick=()=>seekPicture(scene-1);
 el('story-next').onclick=()=>seekPicture(scene+1);
 el('story-seek').oninput=e=>{scrubbing=true;clearTimeout(hideTimer);sync(Number(e.target.value),true);};
 el('story-seek').onchange=e=>{status('');jump(Number(e.target.value));scheduleHide();};
 el('story-captions').onclick=e=>{
  const on=player().classList.toggle('captions-off');
  e.currentTarget.setAttribute('aria-pressed',String(!on));
  try{localStorage.setItem(captionsKey,on?'off':'on');}catch(_){}
 };
 el('story-zoom-in').onclick=()=>zoom.zoomIn();
 el('story-zoom-out').onclick=()=>zoom.zoomOut();
 // A quiet report control for the scene on screen (see feedback.js).
 el('story-zoom-in').parentElement.prepend(window.AtlasReport.button(()=>{
  const visible=view.querySelector('.story-stage img.visible');
  const index=visible&&el('story-image-error').hidden?Number(visible.dataset.scene):scene;
  const cue=s.scenes[index];
  if(!cue)return null;
  return {kind:'story',id:s.id,position:'Scene '+(index+1),title:s.title+(cue.title?' \u2014 '+cue.title:''),
   text:cue.text,image:cue.image.file,alt:cue.image.alt,audio:s.audio};
 },{noun:'scene',className:'story-report'}));
 const full=el('story-fullscreen');
 if(full)full.onclick=()=>fullscreenElement()?leaveFullscreen():enterFullscreen();
 const p=player();
 p.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&(Math.abs(e.movementX)+Math.abs(e.movementY)>1||p.classList.contains('chrome-hidden')))showChrome();});
 p.addEventListener('focusin',e=>{if(!e.target.matches('.story-frame'))showChrome();});
 p.addEventListener('click',e=>{if(e.target.closest('button,a,input'))showChrome();});
 const controls=p.querySelector('.story-controls');
 const measure=()=>p.style.setProperty('--controls-height',controls.offsetHeight+'px');
 if(typeof ResizeObserver==='function')new ResizeObserver(measure).observe(controls);else measure();
 updateZoomButtons();
 el('story-play').focus({preventScroll:true});
}
function enterFullscreen(){
 const p=player(),request=p&&(p.requestFullscreen||p.webkitRequestFullscreen);
 if(request){const result=request.call(p);if(result&&result.catch)result.catch(()=>{});}
}
function leaveFullscreen(){
 if(!fullscreenElement())return;
 const exit=document.exitFullscreen||document.webkitExitFullscreen;
 if(exit){const result=exit.call(document);if(result&&result.catch)result.catch(()=>{});}
}
function updateFullscreenButton(){
 const button=el('story-fullscreen');if(!button)return;
 const on=!!fullscreenElement();
 button.innerHTML=on?icons.exitFullscreen:icons.fullscreen;
 button.setAttribute('aria-label',on?'Exit full screen':'Full screen');button.title=on?'Exit full screen':'Full screen';
}
document.addEventListener('fullscreenchange',updateFullscreenButton);
document.addEventListener('webkitfullscreenchange',updateFullscreenButton);
function route(){
 const hash=location.hash;const active=hash==='#stories'||hash.indexOf('#story/')===0;
 if(!active){if(!root.hidden)pause();leaveFullscreen();clearTimeout(hideTimer);root.hidden=true;root.classList.remove('story-cinema');document.body.classList.remove('story-cinema-open');document.documentElement.classList.remove('story-cinema-open');return false;}
 if(!root.hidden&&story&&hash===routeFor(story))return true;
 pause();root.hidden=false;window.scrollTo(0,0);
 const found=data.find(s=>routeFor(s)===hash);if(found)open(found);else listing();
 return true;
}
function storyBadge(s){
 const medals=window.WonderMedals,store=window.WonderPassport&&window.WonderPassport.store;
 return medals&&store?medals.playBadgeHtml(store.playCount('story:'+s.id)):'';
}
function showcase(matchesRoute,returnTo){
 const related=data.filter(s=>s.relatedWorlds?.some(matchesRoute));
 if(!related.length)return '';
 return '<section class="picture-shelf story-showcase" aria-label="Illustrated stories"><div class="shelf-row-heading"><h3>Illustrated Stories</h3></div>'+
  '<div class="shelf-strip">'+related.map(s=>
   '<a class="shelf-card story-shelf-card" href="'+routeFor(s)+'" data-story-return="'+h(returnTo)+'">'+
   storyBadge(s)+'<span class="story-thumb"><img src="'+h(s.scenes[0].image.file)+'" alt="" loading="lazy" decoding="async" draggable="false"></span>'+
   '<span class="shelf-card-label">'+h(s.title)+'<span class="shelf-speaker" aria-hidden="true">▶ '+Math.max(1,Math.round(s.duration/60))+' min</span></span></a>'
  ).join('')+'</div></section>';
}
function updatePlayButton(){
 const button=el('story-play');
 if(!button)return;
 const playing=!audio.paused&&!audio.ended;
 root.classList.toggle('is-playing',playing);
 button.innerHTML=playing?icons.pause:audio.ended?icons.replay:icons.play;
 button.setAttribute('aria-label',playing?'Pause story':audio.ended?'Play again':'Play story');
 button.title=playing?'Pause':audio.ended?'Play again':'Play';
 if(playing)scheduleHide();else showChrome();
}
for(const name of ['timeupdate','seeking','seeked'])audio.addEventListener(name,()=>{
 if(scrubbing||pendingTime!==null)return;
 // While a seek is in flight the element may still report the old time: trust our target, not the stale clock.
 if(seekTarget!==null){
  if(name==='seeked'||(!audio.seeking&&Math.abs(audio.currentTime-seekTarget)<.75))seekTarget=null;
  else return;
 }
 sync(audio.currentTime,name!=='timeupdate');
});
audio.addEventListener('loadedmetadata',()=>{
 if(pendingTime!==null){audio.currentTime=pendingTime;pendingTime=null;}
 if(!scrubbing)sync(audio.currentTime,true);
});
audio.addEventListener('play',()=>{updatePlayButton();status('');});
audio.addEventListener('pause',()=>{updatePlayButton();save();});
audio.addEventListener('ended',()=>{updatePlayButton();status('The end.');save();});
// Wonder Passport: a story is finished on 'ended' after really playing up to it, never by jumping
// to the end. Saved on the device only; resume positions are untouched.
const passport=window.WonderPassport,ending=passport&&passport.createEndingGuard?passport.createEndingGuard():null;
if(ending){
 audio.addEventListener('timeupdate',()=>ending.update(audio.currentTime,!audio.paused));
 audio.addEventListener('seeking',()=>ending.skip());
 audio.addEventListener('emptied',()=>ending.skip());
 audio.addEventListener('ended',()=>{
  const duration=Number.isFinite(audio.duration)?audio.duration:story&&story.duration;
  if(!story||!ending.ended(duration)||!passport.store.markStoryDone(story.id))return;
  window.dispatchEvent(new CustomEvent('wonder-passport:story',{detail:{storyId:story.id}}));
 });
}
audio.addEventListener('waiting',()=>status('Loading narration…'));
audio.addEventListener('playing',()=>status(''));
audio.addEventListener('error',()=>{if(story)status('Narration could not load. Check your connection and tap Play to retry.');});
document.addEventListener('visibilitychange',()=>{if(document.hidden){wasPlaying=!audio.paused;pause();}else if(wasPlaying){wasPlaying=false;status('Tap Play to continue your story.');}});
window.addEventListener('pagehide',pause);
document.getElementById('narrator').addEventListener('play',()=>{if(!audio.paused)pause();});
document.addEventListener('keydown',e=>{
 if(root.hidden||!story||window.AtlasReport.isOpen())return;
 if(e.key==='Escape'&&zoom&&zoom.zoomed){zoom.reset(true);return;}
 if(e.key==='Escape'&&root.classList.contains('story-cinema'))location.hash=view.querySelector('.story-close').hash;
 showChrome();
 if(e.key===' '&&!e.target.closest('input,select,button,summary,a')){e.preventDefault();audio.paused?play():pause();}
 if(e.target.closest('input,textarea')||e.altKey||e.ctrlKey||e.metaKey)return;
 if((e.key==='f'||e.key==='F')&&el('story-fullscreen'))el('story-fullscreen').click();
 if(e.key==='c'||e.key==='C')el('story-captions').click();
});
document.addEventListener('click',e=>{
 const link=e.target.closest('a[href^="#story/"]');
 if(!link||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
 const selected=data.find(s=>routeFor(s)===link.getAttribute('href'));if(!selected)return;
 e.preventDefault();pause();root.hidden=false;open(selected,link.dataset.storyReturn);play();location.hash=routeFor(selected);
});
window.WonderStories={route,showcase};
})();
