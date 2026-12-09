/* Registers the service worker, applies updates between activities, and keeps pictures and
   narration filling into the offline cache in the background (see sw.js). Nothing to press:
   whatever has been downloaded plays without internet. Safari 15 compatible (no newer syntax). */
(function(){
'use strict';
var supported='serviceWorker' in navigator&&'caches' in window&&typeof MessageChannel==='function';
var ready=null;
if(supported){
 // Register after load so the shell precache never competes with the first page's pictures.
 window.addEventListener('load',function(){
  navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(function(registration){
   watchUpdates(registration);
   autoFill();
  }).catch(function(){});
 });
 ready=navigator.serviceWorker.ready;
}

function watchUpdates(registration){
 var workers=navigator.serviceWorker;
 var stamp=document.getElementById('site-build');
 var build=stamp&&stamp.getAttribute('datetime');
 if(!build)return;
 var quietTime=4000;
 var lastInput=Date.now();
 var pending=null;
 var timer;
 var checking=false;

 function foreground(){
  return !document.hidden&&navigator.onLine!==false;
 }
 function safeToReload(){
  // These views keep progress in memory, including when a story is paused or being scrubbed.
  if(location.hash.indexOf('#story/')===0||
   document.querySelector('#quiz:not([hidden]), #learn-to-read.reading-active:not([hidden]), #exhibit:not([hidden]), dialog[open]'))return false;
  return !Array.prototype.some.call(document.querySelectorAll('audio, video'),function(media){
   return !media.paused&&!media.ended;
  });
 }
 function queueReload(){
  clearTimeout(timer);
  if(pending&&foreground()&&!checking)timer=setTimeout(applyUpdate,quietTime);
 }
 function applyUpdate(){
  if(!pending||!foreground()||pending.worker!==workers.controller)return;
  if(Date.now()-lastInput<quietTime||!safeToReload()){queueReload();return;}
  var update=pending;
  checking=true;
  var abort=new AbortController();
  var timeout=setTimeout(function(){abort.abort();},5000);
  // The controller can lag behind a fresh page, or a deploy can be superseded.
  // Confirm the same build is still live before disturbing the open page.
  fetch('/index.html',{cache:'no-store',signal:abort.signal}).then(function(response){
   if(!response.ok)throw new Error('Could not check the live build');
   return response.text();
  }).then(function(html){
   if(pending!==update||workers.controller!==update.worker)return;
   var live=/<time id="site-build" datetime="([^"]+)"/.exec(html);
   if(!live||live[1]!==update.build){pending=null;return;}
   if(!foreground()||Date.now()-lastInput<quietTime||!safeToReload())return;
   pending=null;
   // Rate-limit a repeat if a reload was served stale HTML.
   try{
    var key='atlas-auto-refresh:'+build+':'+update.build;
    if(Date.now()-Number(sessionStorage.getItem(key))<60000)return;
    sessionStorage.setItem(key,String(Date.now()));
   }catch(_){}
   location.reload();
  }).catch(function(){
   if(pending===update)pending=null;
  }).then(function(){
   clearTimeout(timeout);
   checking=false;
   queueReload();
  });
 }
 function readController(){
  var worker=workers.controller;
  if(!worker)return;
  var channel=new MessageChannel();
  var timeout=setTimeout(function(){channel.port1.close();},5000);
  channel.port1.onmessage=function(event){
   clearTimeout(timeout);
   channel.port1.close();
   if(worker!==workers.controller)return;
   var next=event.data&&event.data.build;
   if(typeof next!=='string')return;
   if(pending&&pending.worker===worker&&pending.build===next)return;
   pending=next===build?null:{worker:worker,build:next};
   queueReload();
  };
  worker.postMessage({type:'atlas-build'},[channel.port2]);
 }
 function checkForUpdate(){
  if(!foreground())return;
  readController();
  registration.update().catch(function(){});
 }
 function wake(){
  lastInput=Date.now();
  queueReload();
  checkForUpdate();
 }
 function noteInput(){lastInput=Date.now();}
 ['pointerdown','pointerup','keydown','click','scroll'].forEach(function(type){
  document.addEventListener(type,noteInput,{capture:true,passive:true});
 });
 window.addEventListener('hashchange',noteInput);
 workers.addEventListener('controllerchange',readController);
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('pageshow',wake);
 window.addEventListener('online',wake);
 setInterval(checkForUpdate,60000);
 checkForUpdate();
}

function ask(message,timeout){
 return ready.then(function(registration){
  var worker=registration.active;
  if(!worker)throw new Error('No active service worker');
  return new Promise(function(resolve,reject){
   var channel=new MessageChannel();
   // iOS can stop a busy service worker mid-reply; never wait forever.
   var timer=setTimeout(function(){channel.port1.close();reject(new Error('timeout'));},timeout||10000);
   channel.port1.onmessage=function(event){
    clearTimeout(timer);
    channel.port1.close();
    var data=event.data||{};
    if(data.error)reject(new Error('offline cache error'));else resolve(data);
   };
   worker.postMessage(message,[channel.port2]);
  });
 });
}

function megabytes(bytes){
 return bytes>=1024*1024*1024?(bytes/1073741824).toFixed(1)+' GB':Math.round(bytes/1048576)+' MB';
}
function describe(state){
 if(state.complete)return 'Everything is saved for offline use ('+megabytes(state.bytes)+').';
 var text='Saved for offline: '+state.cached.toLocaleString()+' of '+state.files.toLocaleString()+
  ' pictures and recordings ('+megabytes(state.bytes)+')';
 if(state.missingBytes>state.budget-state.bytes)text+=' · offline space is full, least-used files make way';
 return text+'.';
}
function showStatus(state){
 var line=document.querySelector('.footer-line');
 if(!line||!state||typeof state.files!=='number')return;
 var span=document.getElementById('offline-cache-status');
 if(!span){
  span=document.createElement('span');
  span.id='offline-cache-status';
  span.className='offline-cache-status';
  line.appendChild(span);
 }
 span.textContent=describe(state);
}

// Fills the cache in rounds of about 20 seconds while the page is open, visible and online,
// so iOS never has to keep an idle service worker alive. Each round resumes where the last stopped.
function autoFill(){
 var running=false,timer=null,askedToPersist=false;
 function allowed(){
  return !document.hidden&&navigator.onLine!==false&&!(navigator.connection&&navigator.connection.saveData);
 }
 function schedule(delay){
  clearTimeout(timer);
  timer=setTimeout(round,delay);
 }
 function round(){
  if(running||!allowed())return;
  running=true;
  if(!askedToPersist&&navigator.storage&&navigator.storage.persist){
   askedToPersist=true;
   navigator.storage.persist().catch(function(){});
  }
  ask({type:'offline-sync'},45000).then(function(state){
   running=false;
   showStatus(state);
   if(state.more)schedule(1000);
   else if(state.stopped)schedule(60000);
  },function(){
   running=false;
   schedule(60000);
  });
 }
 function wake(){if(allowed())schedule(3000);}
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('online',wake);
 ask({type:'offline-status'}).then(showStatus).catch(function(){});
 // Let the first page's own pictures load before background downloads start.
 schedule(5000);
}

window.WonderOffline={
 status:function(){return ready?ask({type:'offline-status'}):Promise.reject(new Error('unsupported'));},
 sync:function(){return ready?ask({type:'offline-sync'},45000).then(function(state){showStatus(state);return state;}):Promise.reject(new Error('unsupported'));},
 // Offline space in bytes (default 2 GB); lowering it evicts least recently used files at once.
 setBudget:function(bytes){return ready?ask({type:'offline-budget',bytes:bytes},30000).then(function(state){showStatus(state);return state;}):Promise.reject(new Error('unsupported'));}
};
})();
