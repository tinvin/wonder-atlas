/* Wonder Passport progress store: one versioned localStorage entry, 'wonder-atlas-passport',
   holding {version:1, heardCards:[card ids], quizDone:{<sectionId>:[levels]}, storiesDone:[story ids],
   stamps:{<stampId>:<ISO date>}}. Progress only ever grows: nothing expires, counts down or is revoked.
   Every storage call is guarded, so private mode or a full disk never breaks the Atlas; a corrupt or
   unknown-version value resets only this key. The journal ('wonder-atlas-journal') and story resume
   positions ('atlas-story:<id>') belong to other code and are only ever read here.
   It also holds the pure rules for 'heard' (a listen meter), shelf progress, quiz levels per section and
   story endings, so they can be tested.
   Plain ES5 for iPadOS 15 Safari; shared by the browser (window.WonderPassport) and node tests. */
(function(global){
'use strict';

var KEY='wonder-atlas-passport';
var VERSION=1;
var JOURNAL_KEY='wonder-atlas-journal';
var STORY_PREFIX='atlas-story:';
var PLAYS_KEY='wonder-atlas-plays';

function fresh(){return {version:VERSION,heardCards:[],quizDone:{},storiesDone:[],stamps:{}};}

function isId(x){return typeof x==='string'&&x.length>0;}
function isLevel(x){return (typeof x==='number'&&isFinite(x))||isId(x);}
function isDate(x){return typeof x==='string'&&!isNaN(Date.parse(x));}
function own(obj,key){return Object.prototype.hasOwnProperty.call(obj,key);}
function isPlain(x){return !!x&&typeof x==='object'&&!Array.isArray(x);}

// Unique valid entries in first-seen order.
function uniq(list,valid){
 var seen=Object.create(null),out=[];
 if(!Array.isArray(list))return out;
 for(var i=0;i<list.length;i++){
  var v=list[i],k=typeof v+':'+v;
  if(valid(v)&&!seen[k]){seen[k]=true;out.push(v);}
 }
 return out;
}

// A clean state from a parsed value, or null when it is not a version 1 passport.
function normalize(raw){
 if(!isPlain(raw)||raw.version!==VERSION)return null;
 var state=fresh(),key;
 state.heardCards=uniq(raw.heardCards,isId);
 state.storiesDone=uniq(raw.storiesDone,isId);
 if(isPlain(raw.quizDone))for(key in raw.quizDone)if(own(raw.quizDone,key)&&key){
  var levels=uniq(raw.quizDone[key],isLevel);
  if(levels.length)state.quizDone[key]=levels;
 }
 if(isPlain(raw.stamps))for(key in raw.stamps)if(own(raw.stamps,key)&&key&&isDate(raw.stamps[key]))state.stamps[key]=raw.stamps[key];
 return state;
}

// Union of two states (another tab may have saved meanwhile). A stamp keeps its earliest date.
function merge(a,b){
 var out=fresh(),key;
 out.heardCards=uniq(a.heardCards.concat(b.heardCards),isId);
 out.storiesDone=uniq(a.storiesDone.concat(b.storiesDone),isId);
 [a.quizDone,b.quizDone].forEach(function(quiz){
  for(var id in quiz)if(own(quiz,id))out.quizDone[id]=uniq((out.quizDone[id]||[]).concat(quiz[id]),isLevel);
 });
 [a.stamps,b.stamps].forEach(function(stamps){
  for(key in stamps)if(own(stamps,key)&&(!own(out.stamps,key)||Date.parse(stamps[key])<Date.parse(out.stamps[key])))out.stamps[key]=stamps[key];
 });
 return out;
}

// A card counts as heard once its narration has really played through this share of the clip.
var HEARD_FRACTION=0.8;
// Position jumps larger than this between two time updates are seeks, not listening.
var MAX_STEP=1.5;

// Tracks which stretches of one narration clip have actually played. update() is fed the
// player's track id, current time, duration and whether it is playing (timeupdate and ended);
// it returns true once per track when the played time reaches HEARD_FRACTION of the clip.
// Seeking, skipping ahead or a paused scrub never count; replaying a part never counts twice.
function createListenMeter(fraction){
 fraction=fraction>0&&fraction<=1?fraction:HEARD_FRACTION;
 var track=null,last=null,spans=[],reported=false;
 function reset(id){track=id===undefined?null:id;last=null;spans=[];reported=false;}
 // Adds [from,to] to the sorted, non-overlapping list of played spans.
 function cover(from,to){
  var out=[],i;
  for(i=0;i<spans.length;i++){
   var span=spans[i];
   if(span[1]<from||span[0]>to)out.push(span);
   else{from=Math.min(from,span[0]);to=Math.max(to,span[1]);}
  }
  out.push([from,to]);
  out.sort(function(a,b){return a[0]-b[0];});
  spans=out;
 }
 function played(duration){
  var total=0;
  for(var i=0;i<spans.length;i++)total+=Math.max(0,Math.min(spans[i][1],duration)-spans[i][0]);
  return total;
 }
 function update(id,time,duration,playing){
  if(id!==track)reset(id);
  if(typeof time!=='number'||!isFinite(time)||time<0){last=null;return false;}
  if(playing&&last!==null&&time>last&&time-last<=MAX_STEP)cover(last,time);
  last=time;
  if(reported||typeof duration!=='number'||!isFinite(duration)||duration<=0)return false;
  if(played(duration)<duration*fraction-1e-6)return false;
  reported=true;
  return true;
 }
 return {
  update:update,
  // Forget the last position (on seeking) so the jump is not counted as listening.
  skip:function(){last=null;},
  reset:reset,
  get track(){return track;}
 };
}

// Shelf identity: the route of the section plus its compiled shelf title.
function shelfId(route,title){return String(route)+'/'+String(title);}

// Progress of one shelf from its live card list. New cards simply reopen a finished shelf;
// heard ids for cards no longer on the shelf are ignored, never removed.
function shelfProgress(cardIds,heardCards){
 var heard=Object.create(null),i;
 if(Array.isArray(heardCards))for(i=0;i<heardCards.length;i++)if(isId(heardCards[i]))heard[heardCards[i]]=true;
 var cards=uniq(cardIds,isId),remaining=[];
 for(i=0;i<cards.length;i++)if(!heard[cards[i]])remaining.push(cards[i]);
 return {total:cards.length,heard:cards.length-remaining.length,remaining:remaining,finished:cards.length>0&&!remaining.length};
}

// Quiz levels. Every question in the compiled bank has a section route and a level (1-3).
function isQuestion(q){return isPlain(q)&&!q.gen&&isId(q.section)&&isLevel(q.level);}

// Levels each section offers, from the live question list: {<sectionId>:[sorted levels]}.
// Generated questions (head-to-head, line-ups) are not part of a section's levels.
function quizLevelsOffered(items){
 var out={};
 if(!Array.isArray(items))return out;
 for(var i=0;i<items.length;i++){
  var q=items[i];
  if(!isQuestion(q))continue;
  if(!own(out,q.section))out[q.section]=[];
  if(out[q.section].indexOf(q.level)<0)out[q.section].push(q.level);
 }
 for(var id in out)if(own(out,id))out[id].sort(function(a,b){return a<b?-1:a>b?1:0;});
 return out;
}

// The section levels a finished round played, one {section, level} per pair in first-seen order.
// Any answer counts (right, helped or shown): finishing is what matters, not the score.
function quizRoundLevels(answered){
 var seen=Object.create(null),out=[];
 if(!Array.isArray(answered))return out;
 for(var i=0;i<answered.length;i++){
  var q=answered[i];
  if(!isQuestion(q))continue;
  var key=q.section+'\u0000'+q.level;
  if(!seen[key]){seen[key]=true;out.push({section:q.section,level:q.level});}
 }
 return out;
}

// A section quiz is complete when every level it offers now has been played. Levels added later
// simply reopen it; played levels that are no longer offered are ignored, never removed.
function quizProgress(offered,done){
 var levels=uniq(offered,isLevel),remaining=[];
 var played=Array.isArray(done)?done:[];
 for(var i=0;i<levels.length;i++)if(played.indexOf(levels[i])<0)remaining.push(levels[i]);
 return {total:levels.length,done:levels.length-remaining.length,remaining:remaining,finished:levels.length>0&&!remaining.length};
}

// Stories. A story is finished when its audio fires 'ended' after really playing up to it:
// a jump to the very end does not count. update() is fed the media time on each time update,
// skip() on seeking; ended(duration) says whether this ending counts.
var STORY_TAIL=10;
function createEndingGuard(tail){
 tail=tail>0?tail:STORY_TAIL;
 var last=null,played=0;
 function skip(){last=null;played=0;}
 function update(time,playing){
  if(typeof time!=='number'||!isFinite(time)||time<0){last=null;return;}
  if(playing&&last!==null&&time>last&&time-last<=MAX_STEP)played+=time-last;
  else if(last!==null&&time<last)played=0;
  last=time;
 }
 function ended(duration){
  var need=typeof duration==='number'&&isFinite(duration)&&duration>0?Math.min(tail,duration/2):tail;
  var counts=played>=need-1e-6;
  skip();
  return counts;
 }
 return {update:update,skip:skip,ended:ended,get played(){return played;}};
}

function parse(text){try{return JSON.parse(text);}catch(e){return undefined;}}

// storage: a localStorage-like object (may be null or throw). now: () => Date, for tests.
function createStore(storage,now){
 now=now||function(){return new Date();};
 var state=fresh();

 function read(key){try{return storage?storage.getItem(key):null;}catch(e){return null;}}
 function write(key,text){try{if(storage){storage.setItem(key,text);return true;}}catch(e){}return false;}

 // The saved passport, or null; a corrupt or unknown-version value is replaced by a fresh one.
 function readSaved(){
  var text=read(KEY);
  if(text===null||text===undefined)return null;
  var saved=normalize(parse(text));
  if(!saved)write(KEY,JSON.stringify(fresh()));
  return saved;
 }

 function load(){state=readSaved()||fresh();return state;}

 function save(){
  var saved=readSaved();
  if(saved)state=merge(saved,state);
  return write(KEY,JSON.stringify(state));
 }

 function addTo(list,value,valid){
  if(!valid(value)||list.indexOf(value)>=0)return false;
  list.push(value);save();return true;
 }

 // How many times each card, story or quiz section was heard or played: {<id>:count}, kept under its own
 // key so the passport above stays as it is. 'story:<id>' and 'quiz:<section>' prefix the non-cards.
 // Counts only ever grow; another tab's higher count wins.
 var plays={};
 function loadPlays(){
  var raw=parse(read(PLAYS_KEY)),out={};
  if(isPlain(raw))for(var k in raw)if(own(raw,k)&&k&&typeof raw[k]==='number'&&isFinite(raw[k])&&raw[k]>0)out[k]=Math.floor(raw[k]);
  return out;
 }
 function bump(id){
  if(!isId(id))return 0;
  var saved=loadPlays();
  for(var k in saved)if(own(saved,k)&&(!own(plays,k)||saved[k]>plays[k]))plays[k]=saved[k];
  plays[id]=(plays[id]||0)+1;
  write(PLAYS_KEY,JSON.stringify(plays));
  return plays[id];
 }
 plays=loadPlays();

 function markHeard(cardId){if(isId(cardId))bump(cardId);return addTo(state.heardCards,cardId,isId);}
 function markStoryDone(storyId){if(isId(storyId))bump('story:'+storyId);return addTo(state.storiesDone,storyId,isId);}
 function markQuizLevel(sectionId,level){
  if(!isId(sectionId)||!isLevel(level))return false;
  bump('quiz:'+sectionId);
  if(!own(state.quizDone,sectionId))state.quizDone[sectionId]=[];
  return addTo(state.quizDone[sectionId],level,isLevel);
 }

 // Idempotent: an earned stamp keeps its first date; returns true only when newly earned.
 function award(stampId,date){
  if(!isId(stampId)||own(state.stamps,stampId))return false;
  var when=date||now();
  state.stamps[stampId]=typeof when==='string'?when:when.toISOString();
  save();return true;
 }

 // Read-only views of keys owned by other code.
 function journal(){
  var list=parse(read(JOURNAL_KEY));
  return uniq(list,isId);
 }
 function storyPosition(storyId){
  var value=isId(storyId)?parse(read(STORY_PREFIX+storyId)):null;
  return isPlain(value)?value:null;
 }

 load();
 return {
  key:KEY,
  get state(){return state;},
  load:load,
  save:save,
  markHeard:markHeard,
  playCount:function(id){return own(plays,id)?plays[id]:0;},
  playCounts:function(){var o={};for(var k in plays)if(own(plays,k))o[k]=plays[k];return o;},
  hasHeard:function(cardId){return state.heardCards.indexOf(cardId)>=0;},
  markQuizLevel:markQuizLevel,
  quizLevels:function(sectionId){return own(state.quizDone,sectionId)?state.quizDone[sectionId].slice():[];},
  markStoryDone:markStoryDone,
  isStoryDone:function(storyId){return state.storiesDone.indexOf(storyId)>=0;},
  award:award,
  hasStamp:function(stampId){return own(state.stamps,stampId);},
  stampDate:function(stampId){return own(state.stamps,stampId)?state.stamps[stampId]:null;},
  journal:journal,
  storyPosition:storyPosition
 };
}

// ----- Stamps -----
// Stamps are data, derived from the live catalog: one per shelf (every card heard), one per section
// quiz (every offered level played) and one per story (played to its end). Each belongs to exactly one
// hub, the top of its route's parent chain in the compiled taxonomy; stories without a known related
// route belong to the 'stories' hub. Awarding is a pure function of the passport state and the
// catalog. Earned stamps are never revoked, never expire and never count down: new cards, levels or
// renamed shelves leave them earned. There are no streaks, daily goals or reminders.
var STAMP_KINDS=['shelf','quiz','story'];
var STORIES_HUB='stories';
var STAMP_TEXT={
 shelf:{line:'You listened to every card on this shelf!',todo:function(t){return 'Listen to every card on '+t;}},
 quiz:{line:'You played every quiz level here!',todo:function(t){return 'Play every quiz level for '+t;}},
 story:{line:'You listened to a whole story!',todo:function(t){return 'Listen to '+t+' all the way to the end';}}
};

function stampId(kind,key){return kind+':'+key;}
function stampKind(id){
 var kind=isId(id)?id.slice(0,id.indexOf(':')):'';
 return STAMP_KINDS.indexOf(kind)>=0?kind:null;
}

// taxonomy: {roots, parents, aliases, titles, hubs} as compiled into atlas-content.js (all optional).
function taxonomyParts(taxonomy){
 var t=isPlain(taxonomy)?taxonomy:{};
 return {roots:Array.isArray(t.roots)?t.roots:[],parents:isPlain(t.parents)?t.parents:{},
  aliases:isPlain(t.aliases)?t.aliases:{},titles:isPlain(t.titles)?t.titles:{},hubs:Array.isArray(t.hubs)?t.hubs:[]};
}
function canonicalRoute(t,route){return isId(route)&&own(t.aliases,route)&&isId(t.aliases[route])?t.aliases[route]:route;}
function knownRoute(t,route){return own(t.parents,route)||t.roots.indexOf(route)>=0;}

// The hub (top-level route) a route belongs to; an unknown route is its own hub.
function hubOf(taxonomy,route){
 var t=taxonomyParts(taxonomy),current=canonicalRoute(t,route),seen=Object.create(null);
 while(isId(current)&&own(t.parents,current)&&isId(t.parents[current])&&!seen[current]){
  seen[current]=true;current=t.parents[current];
 }
 return current;
}
function routeTitle(t,route){
 if(own(t.titles,route)&&isId(t.titles[route]))return t.titles[route];
 for(var i=0;i<t.hubs.length;i++)if(isPlain(t.hubs[i])&&t.hubs[i].id===route&&isId(t.hubs[i].title))return t.hubs[i].title;
 return route;
}
// The hub a story belongs to: that of its first related route the taxonomy knows.
function storyHub(taxonomy,story){
 var t=taxonomyParts(taxonomy),related=isPlain(story)&&Array.isArray(story.relatedWorlds)?story.relatedWorlds:[];
 for(var i=0;i<related.length;i++){
  var route=canonicalRoute(t,related[i]);
  if(isId(route)&&knownRoute(t,route))return hubOf(t,route);
 }
 return STORIES_HUB;
}

// Hub order: the taxonomy roots, then hubs met only in stamps (first seen), then 'stories'.
function hubOrder(taxonomy,hubs){
 var t=taxonomyParts(taxonomy),out=uniq(t.roots,isId),extra=uniq(hubs,isId);
 for(var i=0;i<extra.length;i++)if(extra[i]!==STORIES_HUB&&out.indexOf(extra[i])<0)out.push(extra[i]);
 if(extra.indexOf(STORIES_HUB)>=0&&out.indexOf(STORIES_HUB)<0)out.push(STORIES_HUB);
 return out;
}

function stampDef(kind,key,hub,title,place,route,href,subject,requirement){
 var text=STAMP_TEXT[kind];
 return {id:stampId(kind,key),kind:kind,hub:hub,title:title,place:place,route:route,href:href,
  line:text.line,todo:text.todo(title),
  narration:{clip:'passport-'+kind,hubClip:'passport-'+kind+'-'+hub,text:text.line},
  art:{frame:'stamp-'+kind,subject:subject},
  requirement:requirement};
}

// Every stamp the live catalog offers, ordered by hub (taxonomy order), then kind (shelf, quiz,
// story), then catalog order. catalog: {taxonomy, shelves:[{route,title,cardIds}],
// quizzes:[{id (section route),levels}], stories:[{id,title,relatedWorlds}]}.
// Empty shelves, sections without levels and duplicate ids are skipped.
function stampDefinitions(catalog){
 var c=isPlain(catalog)?catalog:{},t=taxonomyParts(c.taxonomy),defs=[],seen=Object.create(null),i;
 function add(def){if(!seen[def.id]){seen[def.id]=true;defs.push(def);}}
 var shelves=Array.isArray(c.shelves)?c.shelves:[];
 for(i=0;i<shelves.length;i++){
  var shelf=shelves[i];
  if(!isPlain(shelf)||!isId(shelf.route)||!isId(shelf.title))continue;
  var cards=uniq(shelf.cardIds,isId);
  if(!cards.length)continue;
  var route=canonicalRoute(t,shelf.route);
  add(stampDef('shelf',shelfId(route,shelf.title),hubOf(t,route),shelf.title,routeTitle(t,route),route,'#'+route,
   'card:'+cards[0],{cardIds:cards}));
 }
 var quizzes=Array.isArray(c.quizzes)?c.quizzes:[];
 for(i=0;i<quizzes.length;i++){
  var quiz=quizzes[i];
  if(!isPlain(quiz)||!isId(quiz.id))continue;
  var levels=uniq(quiz.levels,isLevel);
  if(!levels.length)continue;
  var section=canonicalRoute(t,quiz.id),name=routeTitle(t,section);
  add(stampDef('quiz',section,hubOf(t,section),name,name,section,'#quiz/'+section,'section:'+section,{section:quiz.id,levels:levels}));
 }
 var stories=Array.isArray(c.stories)?c.stories:[];
 for(i=0;i<stories.length;i++){
  var story=stories[i];
  if(!isPlain(story)||!isId(story.id))continue;
  var hub=storyHub(t,story),title=isId(story.title)?story.title:story.id;
  add(stampDef('story',story.id,hub,title,routeTitle(t,hub),null,'#story/'+story.id,'story:'+story.id,{storyId:story.id}));
 }
 var order=hubOrder(t,defs.map(function(d){return d.hub;}));
 return defs.map(function(def,index){return {def:def,index:index};}).sort(function(a,b){
  return order.indexOf(a.def.hub)-order.indexOf(b.def.hub)||
   STAMP_KINDS.indexOf(a.def.kind)-STAMP_KINDS.indexOf(b.def.kind)||a.index-b.index;
 }).map(function(entry){return entry.def;});
}

// Whether the passport state meets a stamp's requirement now.
function stampMet(def,state){
 var s=normalize(state)||fresh(),r=isPlain(def)&&isPlain(def.requirement)?def.requirement:{};
 if(!isPlain(def))return false;
 if(def.kind==='shelf')return shelfProgress(r.cardIds,s.heardCards).finished;
 if(def.kind==='quiz')return isId(r.section)&&quizProgress(r.levels,own(s.quizDone,r.section)?s.quizDone[r.section]:[]).finished;
 if(def.kind==='story')return s.storiesDone.indexOf(r.storyId)>=0;
 return false;
}

// The stamps newly earned by this state, in definition order. Already-earned stamps never repeat.
function stampsDue(defs,state){
 var s=normalize(state)||fresh(),out=[];
 if(!Array.isArray(defs))return out;
 for(var i=0;i<defs.length;i++)if(isPlain(defs[i])&&!own(s.stamps,defs[i].id)&&stampMet(defs[i],s))out.push(defs[i]);
 return out;
}

// Awards every due stamp through the store (idempotent); returns the newly earned definitions.
function awardStamps(store,defs){
 var due=stampsDue(defs,store.state),out=[];
 for(var i=0;i<due.length;i++)if(store.award(due[i].id))out.push(due[i]);
 return out;
}

// The passport grouped by hub for display: [{hub, title, stamps:[def + {earned, date}]}].
// Earned stamps the catalog no longer offers (a renamed shelf, a retired story) stay in the
// passport as {id, kind, hub, earned:true, retired:true}, in their hub when it can be told.
function passportBook(defs,state,taxonomy){
 var s=normalize(state)||fresh(),t=taxonomyParts(taxonomy),groups=Object.create(null),known=Object.create(null),hubs=[],i,id;
 function put(hub,entry){if(!groups[hub]){groups[hub]=[];hubs.push(hub);}groups[hub].push(entry);}
 var list=Array.isArray(defs)?defs:[];
 for(i=0;i<list.length;i++){
  var def=list[i];
  if(!isPlain(def)||!isId(def.id)||known[def.id])continue;
  known[def.id]=true;
  var entry={},key;
  for(key in def)if(own(def,key))entry[key]=def[key];
  entry.earned=own(s.stamps,def.id);
  entry.date=entry.earned?s.stamps[def.id]:null;
  put(def.hub,entry);
 }
 var retired=Object.keys(s.stamps).filter(function(k){return !known[k];}).sort();
 for(i=0;i<retired.length;i++){
  id=retired[i];
  var kind=stampKind(id),rest=kind?id.slice(kind.length+1):'';
  var route=kind==='shelf'?rest.slice(0,rest.indexOf('/')>0?rest.indexOf('/'):rest.length):kind==='quiz'?rest:null;
  var hub=route&&knownRoute(t,canonicalRoute(t,route))?hubOf(t,route):STORIES_HUB;
  put(hub,{id:id,kind:kind,hub:hub,earned:true,retired:true,date:s.stamps[id]});
 }
 return hubOrder(t,hubs).filter(function(hub){return groups[hub];}).map(function(hub){
  return {hub:hub,title:hubTitle(t,hub),stamps:groups[hub]};
 });
}

// ----- Stamp narration -----
// The spoken line for a new stamp. Each line is recorded ahead of time by the narration build
// (scripts/supplemental-narration.mjs -> content:narrate, Kokoro voice, narration lock) under a clip
// id: one per stamp kind ('passport-shelf'), one per kind and hub ('passport-shelf-<hub>') and one
// for several stamps at once ('passport-many'). The browser plays only those recordings; there is
// no live speech synthesis. The same text is shown on screen as the line's text equivalent.
var MANY_CLIP='passport-many';
var MANY_LINE='New stamps for your passport! Open My Passport to see them all.';
function speakable(title){return String(title).replace(/&/g,' and ').replace(/\s+/g,' ').replace(/^\s+|\s+$/g,'');}
function hubTitle(taxonomy,hub){
 var t=taxonomyParts(taxonomy);
 return hub===STORIES_HUB&&!own(t.titles,hub)?'Stories':routeTitle(t,hub);
}
// 'A new stamp for your Sky page! You listened to every card on this shelf!' (or 'your passport').
function stampSpeech(kind,title){
 var text=STAMP_TEXT[kind];
 if(!text)return '';
 var name=isId(title)?speakable(title):'';
 return 'A new stamp for '+(name?'your '+name+' page':'your passport')+'! '+text.line;
}
// Every stamp clip the build should record: {clipId: text}. Hubs are the taxonomy roots plus the
// 'stories' page; story stamps can land on any hub, shelf and quiz stamps never on 'stories'.
function stampNarration(taxonomy){
 var t=taxonomyParts(taxonomy),clips={},hubs=hubOrder(t,[STORIES_HUB]),i,k;
 for(k=0;k<STAMP_KINDS.length;k++)clips['passport-'+STAMP_KINDS[k]]=stampSpeech(STAMP_KINDS[k],null);
 clips[MANY_CLIP]=MANY_LINE;
 for(i=0;i<hubs.length;i++)for(k=0;k<STAMP_KINDS.length;k++){
  if(hubs[i]===STORIES_HUB&&STAMP_KINDS[k]!=='story')continue;
  clips['passport-'+STAMP_KINDS[k]+'-'+hubs[i]]=stampSpeech(STAMP_KINDS[k],hubTitle(t,hubs[i]));
 }
 return clips;
}
// What to say for stamps earned together: {clip, text, file}. files is the recorded clip map
// (atlasSupplementalNarration: clipId -> file name). Prefers the hub's own line, then the kind's
// line (both are recorded clips from stampNarration). file is null only when the release lacks the
// clip, which the publisher's narration check and the frontend deploy gate do not allow.
function stampLine(stamps,taxonomy,files){
 var list=Array.isArray(stamps)?stamps.filter(isPlain):[],recorded=isPlain(files)?files:{};
 function pick(clip,text){return {clip:clip,text:text,file:own(recorded,clip)&&isId(recorded[clip])?'audio/'+recorded[clip]:null};}
 if(!list.length)return null;
 if(list.length>1)return pick(MANY_CLIP,MANY_LINE);
 var stamp=list[0],kind=STAMP_TEXT[stamp.kind]?stamp.kind:null;
 if(!kind)return pick(MANY_CLIP,MANY_LINE);
 var hubClip='passport-'+kind+'-'+stamp.hub,hubLine=pick(hubClip,stampSpeech(kind,hubTitle(taxonomy,stamp.hub)));
 if(hubLine.file)return hubLine;
 var kindLine=pick('passport-'+kind,stampSpeech(kind,null));
 return kindLine.file?kindLine:hubLine;
}

// What the passport page says for a stamp, as track ids (dist/feature-voice.js): its name (the shelf or
// story title clip, or the quiz section's title clip), then whether it is collected or what to do for it.
function stampTracks(stamp){
 if(!isPlain(stamp))return [];
 var kind=STAMP_TEXT[stamp.kind]?stamp.kind:null,tracks=[];
 if(!kind)return [];
 if(!stamp.retired){
  if(kind==='quiz'&&isId(stamp.route))tracks.push('section:'+stamp.route);
  else if(kind!=='quiz'&&isId(stamp.title))tracks.push('heading:'+stamp.title);
 }
 tracks.push(stamp.earned?'passport-have':'passport-todo-'+kind);
 return tracks;
}
// A passport page's name: the hub's section title clip, or the 'Stories' page line.
function hubTrack(hub){return hub===STORIES_HUB?'passport-hub-stories':isId(hub)?'section:'+hub:null;}

var api={KEY:KEY,VERSION:VERSION,HEARD_FRACTION:HEARD_FRACTION,fresh:fresh,normalize:normalize,merge:merge,createStore:createStore,
 createListenMeter:createListenMeter,shelfId:shelfId,shelfProgress:shelfProgress,
 quizLevelsOffered:quizLevelsOffered,quizRoundLevels:quizRoundLevels,quizProgress:quizProgress,
 STORY_TAIL:STORY_TAIL,createEndingGuard:createEndingGuard,
 STAMP_KINDS:STAMP_KINDS,STORIES_HUB:STORIES_HUB,stampId:stampId,hubOf:hubOf,storyHub:storyHub,
 stampDefinitions:stampDefinitions,stampMet:stampMet,stampsDue:stampsDue,awardStamps:awardStamps,passportBook:passportBook,
 hubTitle:hubTitle,stampSpeech:stampSpeech,stampNarration:stampNarration,stampLine:stampLine,MANY_CLIP:MANY_CLIP,
 stampTracks:stampTracks,hubTrack:hubTrack};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else{
 var storage=null;
 try{storage=global.localStorage;}catch(e){}
 api.store=createStore(storage);
 global.WonderPassport=api;
 // The live catalog: shelves and quiz sections come from picture-shelves.js and quiz.js (which
 // add WonderPassport.shelves/shelfRoutes/quizSections), stories from WonderStoryData and hubs
 // from the compiled atlasTaxonomy. Anything not loaded yet is simply left out.
 api.catalog=function(){
  var catalog={taxonomy:null,shelves:[],quizzes:[],stories:[]};
  try{catalog.taxonomy=typeof atlasTaxonomy!=='undefined'?atlasTaxonomy:null;}catch(e){}
  try{
   if(api.shelfRoutes&&api.shelves)api.shelfRoutes().forEach(function(route){catalog.shelves=catalog.shelves.concat(api.shelves(route));});
  }catch(e){}
  try{if(api.quizSections)catalog.quizzes=api.quizSections();}catch(e){}
  if(Array.isArray(global.WonderStoryData))catalog.stories=global.WonderStoryData;
  return catalog;
 };
 // A picture for a stamp, so children who cannot read know what it is. art.subject is
 // 'card:<id>' (shelf), 'section:<route>' (quiz) or 'story:<id>'. picture-shelves.js adds
 // cardPicture and sectionPicture; stories come straight from WonderStoryData. '' when unknown.
 api.picture=function(stamp){
  var subject=stamp&&stamp.art&&typeof stamp.art.subject==='string'?stamp.art.subject:'',cut=subject.indexOf(':');
  var kind=subject.slice(0,cut),key=subject.slice(cut+1),file='';
  try{
   if(kind==='card'&&api.cardPicture)file=api.cardPicture(key);
   else if(kind==='section'&&api.sectionPicture)file=api.sectionPicture(key);
   else if(kind==='story'&&Array.isArray(global.WonderStoryData)){
    for(var i=0;i<global.WonderStoryData.length;i++){
     var s=global.WonderStoryData[i];
     if(s&&s.id===key&&s.scenes&&s.scenes[0]&&s.scenes[0].image){file=s.scenes[0].image.file;break;}
    }
   }
  }catch(e){}
  if(!file&&stamp&&stamp.route&&api.sectionPicture){try{file=api.sectionPicture(stamp.route);}catch(e){}}
  if(!file&&stamp&&stamp.hub&&api.sectionPicture){try{file=api.sectionPicture(stamp.hub);}catch(e){}}
  return typeof file==='string'?file:'';
 };
 api.stamps=function(){return stampDefinitions(api.catalog());};
 api.book=function(){var catalog=api.catalog();return passportBook(stampDefinitions(catalog),api.store.state,catalog.taxonomy);};
 // Awards every stamp the progress so far has earned and announces each new one with a
 // 'wonder-passport:stamp' event {detail:{stamp}}. Safe to call any time; awards never repeat.
 api.awardDue=function(){
  var earned=[];
  try{earned=awardStamps(api.store,api.stamps());}catch(e){}
  earned.forEach(function(stamp){
   try{global.dispatchEvent(new CustomEvent('wonder-passport:stamp',{detail:{stamp:stamp}}));}catch(e){}
  });
  return earned;
 };
 if(global.addEventListener){
  ['wonder-passport:heard','wonder-passport:quiz','wonder-passport:story'].forEach(function(name){
   global.addEventListener(name,function(){api.awardDue();});
  });
  // Progress recorded before stamps existed (or in another tab) earns its stamps once the page is up.
  global.addEventListener('load',function(){api.awardDue();});
 }
}
})(typeof window!=='undefined'?window:globalThis);
