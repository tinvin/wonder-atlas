/* Wonder Passport medals: small badges that show how well a card, shelf, quiz, story or passport
   page is known. Two families, both pure and both only ever shown kindly (nothing is "missing"):
   - play badges, from how many times something was heard or played: never / once / a few / many / lots.
   - completion medals, from finished / total: none / started / halfway / complete.
   badgeHtml() draws one as a tiny inline SVG with a plain-text equivalent for screen readers.
   Plain ES5 for iPadOS 15 Safari; shared by the browser (window.WonderMedals) and node tests. */
(function(global){
'use strict';

var PLAY_TIERS=['never','once','few','many','lots'];
var PLAY_LABEL={never:'Not heard yet',once:'Heard once',few:'Heard a few times',many:'Heard many times',lots:'Heard a lot'};
var DONE_TIERS=['none','started','half','complete'];
var DONE_LABEL={none:'Not started',started:'Just started',half:'Halfway there',complete:'All done'};

// 0 never, 1 once, 2-4 a few, 5-9 many, 10+ a lot. Anything that is not a count is 'never'.
function playTier(count){
 var n=typeof count==='number'&&isFinite(count)?Math.floor(count):0;
 return n>=10?'lots':n>=5?'many':n>=2?'few':n>=1?'once':'never';
}
// finished of total: nothing yet, some, at least half, or all (a total of 0 offers nothing).
function completionTier(done,total){
 var d=typeof done==='number'&&isFinite(done)?done:0,t=typeof total==='number'&&isFinite(total)?total:0;
 if(t<=0||d<=0)return 'none';
 return d>=t?'complete':d*2>=t?'half':'started';
}
function playLabel(tier,count){
 var base=PLAY_LABEL[tier]||PLAY_LABEL.never;
 return count>1&&tier!=='never'&&tier!=='once'?base+' ('+Math.floor(count)+')':base;
}
function doneLabel(tier,done,total){
 var base=DONE_LABEL[tier]||DONE_LABEL.none;
 return total>0&&tier!=='none'?base+' ('+done+' of '+total+')':base;
}

// Shapes: play badges are round (ring, dot, one star ... up to a burst); completion medals hang from a ribbon.
var STAR='M12 5.4l1.9 3.9 4.3.6-3.1 3 .7 4.3L12 15.2l-3.8 2 .7-4.3-3.1-3 4.3-.6z';
var PLAY_ART={
 never:'<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>',
 once:'<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="M7.8 12.4l3 3 5.4-6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
 few:'<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="'+STAR+'" fill="#fff"/>',
 many:'<circle cx="12" cy="12" r="9" fill="currentColor"/><path d="'+STAR+'" fill="#fff"/><circle cx="12" cy="12" r="10.4" fill="none" stroke="currentColor" stroke-width="1.2"/>',
 lots:'<path d="M12 1.5l2.2 3 3.7-.6.7 3.7 3.3 1.8-1.6 3.4 1.6 3.4-3.3 1.8-.7 3.7-3.7-.6-2.2 3-2.2-3-3.7.6-.7-3.7-3.3-1.8 1.6-3.4-1.6-3.4 3.3-1.8.7-3.7 3.7.6z" fill="currentColor"/><path d="'+STAR+'" fill="#fff"/>'
};
var DONE_ART={
 none:'<circle cx="12" cy="10" r="6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>',
 started:'<path d="M8 15.5L6.5 22l5.5-2.5 5.5 2.5-1.5-6.5" fill="currentColor" opacity=".7"/><circle cx="12" cy="10" r="7" fill="currentColor"/><circle cx="12" cy="10" r="3" fill="#fff"/>',
 half:'<path d="M8 15.5L6.5 22l5.5-2.5 5.5 2.5-1.5-6.5" fill="currentColor" opacity=".7"/><circle cx="12" cy="10" r="7" fill="currentColor"/><path d="M12 5.2v9.6a4.8 4.8 0 0 0 0-9.6z" fill="#fff"/>',
 complete:'<path d="M8 15.5L6.5 22l5.5-2.5 5.5 2.5-1.5-6.5" fill="currentColor" opacity=".7"/><circle cx="12" cy="10" r="7.5" fill="currentColor"/><path transform="translate(0 -2)" d="'+STAR+'" fill="#fff"/>'
};

function esc(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function svg(art){return '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" focusable="false">'+art+'</svg>';}

// A play badge: {count} times heard or played. opts.text shows the label beside the badge.
function playBadgeHtml(count,opts){
 var tier=playTier(count),label=playLabel(tier,count);
 return '<span class="medal medal-play medal-'+tier+(opts&&opts.text?' medal-labelled':'')+'" data-medal="'+tier+'" title="'+esc(label)+'">'+svg(PLAY_ART[tier])+
  '<span class="'+(opts&&opts.text?'medal-text':'sr')+'">'+esc(label)+'</span></span>';
}
// A completion medal for done of total.
function doneMedalHtml(done,total,opts){
 var tier=completionTier(done,total),label=doneLabel(tier,done,total);
 return '<span class="medal medal-done medal-'+tier+(opts&&opts.text?' medal-labelled':'')+'" data-medal="'+tier+'" title="'+esc(label)+'">'+svg(DONE_ART[tier])+
  '<span class="'+(opts&&opts.text?'medal-text':'sr')+'">'+esc(label)+'</span></span>';
}

var api={PLAY_TIERS:PLAY_TIERS,DONE_TIERS:DONE_TIERS,playTier:playTier,completionTier:completionTier,playLabel:playLabel,
 doneLabel:doneLabel,playBadgeHtml:playBadgeHtml,doneMedalHtml:doneMedalHtml};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else global.WonderMedals=api;
})(typeof window!=='undefined'?window:globalThis);
