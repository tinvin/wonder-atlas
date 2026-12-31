const headingSelector = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
const headingReaderSelector = '.heading-read';
const swipeGuardSelector = headingReaderSelector+',.atlas-destination,.collection-entrance,.shelf-shortcut';
const headingIcon = '<span class="heading-audio-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></svg></span>';
let recordedHeadingButton = null;
let pressToRead = null;
let pendingHeadingPlayback = null;
const warmTitleAudio = new Map();

// Title recordings wait in line, two at a time, so they never hold up a picture or a story's narration.
const titleQueue = [];
let titlesLoading = 0;
function preloadTitleAudio(file,later) {
  if (!file) return;
  const waiting = titleQueue.indexOf(file);
  if (waiting>=0 && !later) titleQueue.unshift(...titleQueue.splice(waiting,1));
  if (warmTitleAudio.has(file)) return;
  warmTitleAudio.set(file,null);
  if (later) titleQueue.push(file); else titleQueue.unshift(file);
  loadNextTitle();
}
function loadNextTitle() {
  if (titlesLoading>=2 || !titleQueue.length) return;
  const file = titleQueue.shift();
  titlesLoading++;
  fetch('audio/'+file,{priority:'low'})
    .then(response=>{
      if (!response.ok) throw new Error('Title audio unavailable');
      return response.blob();
    })
    .then(blob=>warmTitleAudio.set(file,URL.createObjectURL(blob.slice(0,blob.size,'audio/mpeg'))))
    .catch(()=>warmTitleAudio.delete(file))
    .then(()=>{ titlesLoading--; loadNextTitle(); });
}

function titleAudioSource(file) {
  return warmTitleAudio.get(file) || 'audio/'+file;
}

function discardPreloadedTitle(file) {
  const url = warmTitleAudio.get(file);
  if (url) URL.revokeObjectURL(url);
  warmTitleAudio.delete(file);
}

function headingRecording(button,text) {
  const route = button.parentElement.dataset.headingRoute;
  if (route && Object.prototype.hasOwnProperty.call(atlasSectionNarration,route)) {
    return {clip:'section:'+route,file:atlasSectionNarration[route]};
  }
  if (Object.prototype.hasOwnProperty.call(atlasHeadingNarration,text)) {
    return {clip:'heading:'+text,file:atlasHeadingNarration[text]};
  }
  return null;
}

const preloadHeading = typeof IntersectionObserver==='function' ? new IntersectionObserver(entries=>{
  for (const {target,isIntersecting} of entries) {
    if (!isIntersecting) continue;
    const text = target.querySelector('.heading-text').textContent.trim();
    preloadTitleAudio(headingRecording(target,text)?.file);
    preloadHeading.unobserve(target);
  }
},{rootMargin:'100px'}) : null;

function enhanceHeading(heading) {
  if (heading.firstElementChild?.matches(headingReaderSelector) ||
      heading.closest('a,button,.story-player,[data-heading-audio="off"]') || heading.querySelector('a,button') ||
      !heading.textContent.trim()) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'heading-read';
  const label = document.createElement('span');
  label.className = 'heading-text';
  label.append(...heading.childNodes);
  button.append(label);
  button.insertAdjacentHTML('beforeend',headingIcon);
  heading.append(button);
  // Holding the sound icon reports a problem with the title's recording.
  window.AtlasReport?.hold(button,()=>titleReport(button),{
    hotspot:button.querySelector('.heading-audio-icon'),
    onDone:opened=>{ if (!opened) get('notice').textContent = 'This title is already reported. Thank you!'; }
  });
  preloadHeading?.observe(button);
  markRecording(button);
}

// A title with nothing to play shows a faint, dashed sound icon, so a missing recording is visible.
function markRecording(button) {
  const text = button.querySelector('.heading-text').textContent.trim();
  const missing = !headingRecording(button,text) && !button.parentElement.dataset.headingFallback;
  if (button.classList.contains('no-recording')===missing && button.title) return;
  button.classList.toggle('no-recording',missing);
  button.title = missing ? 'No recording for this title yet' : 'Read this heading aloud';
}

function setHeadingText(heading,text) {
  const label = heading.querySelector('.heading-text');
  if ((label ?? heading).textContent===text) return;
  (label ?? heading).textContent = text;
  if (label) {
    preloadHeading?.observe(heading.firstElementChild);
    markRecording(heading.firstElementChild);
  }
  else enhanceHeading(heading);
}

function enhanceContainedHeadings(element) {
  if (!(element instanceof Element)) return;
  if (element.matches(headingSelector)) enhanceHeading(element);
  else element.querySelectorAll(headingSelector).forEach(enhanceHeading);
}

function headingClipInProgress(clip) {
  return activeTrack===clip && (pendingHeadingPlayback?.clip===clip || (!audioPlayer.paused && !audioPlayer.ended));
}

function playHeadingAudio(button,clip) {
  if (headingClipInProgress(clip)) return;
  quizIntroTrack = '';
  const request = {button,clip};
  pendingHeadingPlayback = request;
  playTrack(clip,true).then(played=>{
    if (pendingHeadingPlayback!==request) return;
    pendingHeadingPlayback = null;
    if (!played || activeTrack!==clip || audioPlayer.paused || !button.isConnected) return;
    clearRecordedHeading();
    recordedHeadingButton = button;
    button.classList.add('is-reading');
  });
}

function readHeading(button) {
  const text = button.querySelector('.heading-text').textContent.trim();
  const clip = headingRecording(button,text)?.clip ?? button.parentElement.dataset.headingFallback;
  if (clip) playHeadingAudio(button,clip);
  else get('notice').textContent = 'This heading has no recording yet.';
}

// What a report on a title names: its recording, by clip ID. Titles without one have nothing to report.
function titleReport(button) {
  const text = button.querySelector('.heading-text').textContent.trim();
  const recording = headingRecording(button,text);
  if (!recording) return null;
  // Nearly every report on a spoken title is a mispronunciation, so the form starts with that chosen.
  return {kind:'title',id:recording.clip,title:text,audio:'audio/'+recording.file,spoken:true,
    choices:[['sounds-wrong','It says a word wrong'],['other','Something else']],
    noteLabel:'Which word? (optional)'};
}

function clearRecordedHeading() {
  recordedHeadingButton?.classList.remove('is-reading');
  recordedHeadingButton = null;
}

for (const event of ['ended','pause','emptied']) audioPlayer.addEventListener(event,clearRecordedHeading);

enhanceContainedHeadings(document.body);
new MutationObserver(records=>{
  for (const record of records) {
    const heading = record.target instanceof Element && record.target.closest(headingSelector);
    if (heading) {
      enhanceHeading(heading);
      const reader = heading.querySelector(':scope > '+headingReaderSelector);
      if (reader) markRecording(reader);
    }
    record.addedNodes.forEach(enhanceContainedHeadings);
  }
}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-heading-route','data-heading-fallback']});

// Section recordings are small and shared across the home tiles and navigation.
window.addEventListener('load',()=>{
  for (const file of Object.values(atlasSectionNarration)) preloadTitleAudio(file,true);
},{once:true});

document.addEventListener('pointerdown',event=>{
  const control = event.target.closest(swipeGuardSelector);
  if (!event.isPrimary) return;
  if (!control || event.button!==0) {
    pressToRead = null;
    return;
  }
  pressToRead = {id:event.pointerId,x:event.clientX,y:event.clientY,blocked:false};
},{capture:true,passive:true});

function cancelSlidingTap(event) {
  if (pressToRead?.id!==event.pointerId) return;
  if (event.type==='pointercancel' || Math.hypot(event.clientX-pressToRead.x,event.clientY-pressToRead.y)>16) {
    pressToRead.blocked = true;
  }
}
for (const event of ['pointermove','pointerup','pointercancel']) {
  document.addEventListener(event,cancelSlidingTap,{capture:true,passive:true});
}

document.addEventListener('click',event=>{
  const control = event.target.closest(swipeGuardSelector);
  const blocked = event.detail>0 && control && pressToRead?.blocked;
  pressToRead = null;
  if (blocked) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (control?.matches(headingReaderSelector)) readHeading(control);
},true);

document.addEventListener('close',event=>{
  const dialog = event.target;
  if (!dialog.contains(pendingHeadingPlayback?.button ?? recordedHeadingButton)) return;
  pendingHeadingPlayback = null;
  audioPlayer.pause();
},true);
