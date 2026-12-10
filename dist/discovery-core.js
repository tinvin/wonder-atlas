/* Connected discovery: pure helpers shared by the browser (discovery.js) and tests.
   References: 'card:<id>' (managed cards), 'entry:<worldId>/<name>' (original cards),
   'story:<id>'. Links are undirected, so each one shows on both of its discoveries. */
(function(global){
'use strict';

function linksFor(ref,links){
 var out=[];
 for(var i=0;i<links.length;i++){
  var link=links[i];
  if(link.a===ref)out.push({ref:link.b,label:link.label,kind:link.kind});
  else if(link.b===ref)out.push({ref:link.a,label:link.label,kind:link.kind});
 }
 // Facts first, then analogies; the curated order is kept within each kind.
 return out.filter(function(x){return x.kind==='fact';}).concat(out.filter(function(x){return x.kind!=='fact';}));
}

function pairKey(a,b){return a<b?a+'|'+b:b+'|'+a;}

// Small, stable string hash (FNV-1a) so the daily order never depends on the browser.
function hash(text){
 var h=2166136261;
 for(var i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}
 return h>>>0;
}

// Days since 2026-01-01 for the device's local calendar date, not UTC: the pick changes at local midnight.
function localDayNumber(date){
 var start=Date.UTC(2026,0,1);
 var today=Date.UTC(date.getFullYear(),date.getMonth(),date.getDate());
 return Math.floor((today-start)/86400000);
}

// Daily pool: every discovery named in a link, plus every story, in a fixed shuffled order.
function dailyPool(links,stories){
 var seen=Object.create(null),pool=[];
 function add(ref){if(!seen[ref]){seen[ref]=true;pool.push(ref);}}
 for(var i=0;i<links.length;i++){add(links[i].a);add(links[i].b);}
 for(var j=0;j<(stories||[]).length;j++)add(stories[j]);
 return pool.sort(function(x,y){return hash('wonder:'+x)-hash('wonder:'+y)||(x<y?-1:x>y?1:0);});
}

// One pick per local day. Walking the fixed order means no repeat until the whole pool has been shown.
function wonderOfTheDay(pool,date,available){
 if(!pool.length||!date||isNaN(date.getTime()))return null;
 var day=localDayNumber(date),n=pool.length;
 for(var step=0;step<n;step++){
  var ref=pool[(((day+step)%n)+n)%n];
  if(!available||available(ref))return ref;
 }
 return null;
}

var api={linksFor:linksFor,pairKey:pairKey,hash:hash,localDayNumber:localDayNumber,dailyPool:dailyPool,wonderOfTheDay:wonderOfTheDay};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else global.WonderDiscoveryCore=api;
})(typeof window!=='undefined'?window:globalThis);
