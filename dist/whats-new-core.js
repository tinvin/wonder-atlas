/* What's new: pure helpers shared by the browser (whats-new.js) and tests.
   Entries are {group, at, ...}; `at` is when the content was first written (an ISO time).
   Entries without a valid time are left out, so undated original content never shows. */
(function(global){
'use strict';

function addedTime(value){
 var time=typeof value==='string'?Date.parse(value):NaN;
 return isFinite(time)?time:null;
}

// Groups dated entries into batches by `group`, newest batch first. Each batch keeps its newest
// `perBatch` entries (newest first) and the full count. Ties keep the input order, so a stable
// source order gives a stable page.
function recentAdditions(entries,options){
 options=options||{};
 var limit=options.limit||6,perBatch=options.perBatch||12;
 var since=typeof options.since==='number'?options.since:-Infinity;
 var batches=new Map();
 entries.forEach(function(entry,order){
  var time=addedTime(entry.at);
  if(time===null||time<since||!entry.group)return;
  var batch=batches.get(entry.group);
  if(!batch){batch={group:entry.group,time:time,entries:[]};batches.set(entry.group,batch);}
  if(time>batch.time)batch.time=time;
  batch.entries.push({entry:entry,time:time,order:order});
 });
 return Array.from(batches.values()).sort(function(a,b){
  return b.time-a.time||a.entries[0].order-b.entries[0].order;
 }).slice(0,limit).map(function(batch){
  var sorted=batch.entries.sort(function(a,b){return b.time-a.time||a.order-b.order;});
  return {group:batch.group,at:new Date(batch.time).toISOString(),count:sorted.length,
   entries:sorted.slice(0,perBatch).map(function(x){return x.entry;})};
 });
}

// "3 new pictures", "1 new story".
function countLabel(count,singular,plural){
 return count+' new '+(count===1?singular:plural);
}

// Short date in the atlas's time zone; the year only when it differs from `now`'s.
function dateLabel(iso,now,timeZone){
 var date=new Date(iso),zone=timeZone||'America/New_York';
 var year=function(d){return d.toLocaleDateString('en-US',{year:'numeric',timeZone:zone});};
 var options={month:'short',day:'numeric',timeZone:zone};
 if(year(date)!==year(now||new Date()))options.year='numeric';
 return date.toLocaleDateString('en-US',options);
}

// Calendar day (YYYY-MM-DD) in the atlas's time zone.
function dayKey(iso,timeZone){
 var parts={};
 new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:timeZone||'America/New_York'})
  .formatToParts(new Date(iso)).forEach(function(p){parts[p.type]=p.value;});
 return parts.year+'-'+parts.month+'-'+parts.day;
}

// The full log: every dated entry, newest day first, then each day's groups (an entry's
// `action` and `group` together) newest first, each with all of its names in time order.
function changeLog(entries,timeZone){
 var days=new Map();
 entries.forEach(function(entry,order){
  var time=addedTime(entry.at);
  if(time===null||!entry.group)return;
  var key=dayKey(entry.at,timeZone),day=days.get(key);
  if(!day){day={day:key,time:time,groups:new Map()};days.set(key,day);}
  if(time>day.time)day.time=time;
  var groupKey=(entry.action||'')+'|'+entry.group,group=day.groups.get(groupKey);
  if(!group){group={action:entry.action,group:entry.group,time:time,order:order,entries:[]};day.groups.set(groupKey,group);}
  if(time>group.time)group.time=time;
  group.entries.push({entry:entry,time:time,order:order});
 });
 var newest=function(a,b){return b.time-a.time||a.order-b.order;};
 return Array.from(days.values()).sort(function(a,b){return b.time-a.time;}).map(function(day){
  return {day:day.day,groups:Array.from(day.groups.values()).sort(newest).map(function(group){
   return {action:group.action,group:group.group,count:group.entries.length,
    entries:group.entries.sort(newest).map(function(x){return x.entry;})};
  })};
 });
}

var api={addedTime:addedTime,recentAdditions:recentAdditions,countLabel:countLabel,dateLabel:dateLabel,dayKey:dayKey,changeLog:changeLog};
global.WhatsNewCore=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
