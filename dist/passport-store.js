/* Wonder Passport progress store: one versioned localStorage entry, 'wonder-atlas-passport',
   holding {version:1, heardCards:[card ids], quizDone:{<sectionId>:[levels]}, storiesDone:[story ids],
   stamps:{<stampId>:<ISO date>}}. Progress only ever grows: nothing expires, counts down or is revoked.
   Every storage call is guarded, so private mode or a full disk never breaks the Atlas; a corrupt or
   unknown-version value resets only this key. The journal ('wonder-atlas-journal') and story resume
   positions ('atlas-story:<id>') belong to other code and are only ever read here.
   It also holds the pure rules for 'heard' (a listen meter) and shelf progress, so they can be tested.
   Plain ES5 for iPadOS 15 Safari; shared by the browser (window.WonderPassport) and node tests. */
(function(global){
'use strict';

var KEY='wonder-atlas-passport';
var VERSION=1;
var JOURNAL_KEY='wonder-atlas-journal';
var STORY_PREFIX='atlas-story:';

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

 function markHeard(cardId){return addTo(state.heardCards,cardId,isId);}
 function markStoryDone(storyId){return addTo(state.storiesDone,storyId,isId);}
 function markQuizLevel(sectionId,level){
  if(!isId(sectionId)||!isLevel(level))return false;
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

var api={KEY:KEY,VERSION:VERSION,HEARD_FRACTION:HEARD_FRACTION,fresh:fresh,normalize:normalize,merge:merge,createStore:createStore,
 createListenMeter:createListenMeter,shelfId:shelfId,shelfProgress:shelfProgress};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else{
 var storage=null;
 try{storage=global.localStorage;}catch(e){}
 api.store=createStore(storage);
 global.WonderPassport=api;
}
})(typeof window!=='undefined'?window:globalThis);
