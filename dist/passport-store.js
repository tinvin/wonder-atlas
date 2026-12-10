/* Wonder Passport progress store: one versioned localStorage entry, 'wonder-atlas-passport',
   holding {version:1, heardCards:[card ids], quizDone:{<sectionId>:[levels]}, storiesDone:[story ids],
   stamps:{<stampId>:<ISO date>}}. Progress only ever grows: nothing expires, counts down or is revoked.
   Every storage call is guarded, so private mode or a full disk never breaks the Atlas; a corrupt or
   unknown-version value resets only this key. The journal ('wonder-atlas-journal') and story resume
   positions ('atlas-story:<id>') belong to other code and are only ever read here.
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

var api={KEY:KEY,VERSION:VERSION,fresh:fresh,normalize:normalize,merge:merge,createStore:createStore};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else{
 var storage=null;
 try{storage=global.localStorage;}catch(e){}
 api.store=createStore(storage);
 global.WonderPassport=api;
}
})(typeof window!=='undefined'?window:globalThis);
