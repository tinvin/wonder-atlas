/* Photo zoom shared by the story player and the picture reader (Safari 15 compatible).
   Pinch, double-tap or double-click, the mouse wheel or trackpad pinch, and +/-/0 keys zoom;
   one finger or the mouse pans a zoomed photo. At normal size a horizontal drag is a swipe
   (the photo follows the finger) and a single tap is reported to the owner.
   The surface takes every touch itself (touch-action:none), so the browser never cancels a
   swipe for a scroll or page zoom; a vertical drag is handed to `scroller` when one is given. */
(function(){
'use strict';
var MAX=5,STEP=2,DOUBLE=2.5;
function reduceMotion(){return matchMedia('(prefers-reduced-motion: reduce)').matches;}
function clamp(v,lo,hi){return Math.max(lo,Math.min(hi,v));}
function fraction(value){return value&&/%$/.test(value)?parseFloat(value)/100:.5;}

function attach(surface,options){
 var o=options||{};
 var scale=1,x=0,y=0,points=new Map(),pan=null,pinch=null,lastTap=null,tapTimer=0,zoomedBefore=false;
 surface.classList.add('zoom-surface');

 function local(e){var r=surface.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
 // Where the picture sits inside the surface at normal size (object-fit: contain).
 function picture(){
  var w=surface.clientWidth,h=surface.clientHeight,img=o.image&&o.image();
  if(!img||!img.naturalWidth)return {x:0,y:0,w:w,h:h,fx:.5,fy:.5};
  var fit=Math.min(w/img.naturalWidth,h/img.naturalHeight),iw=img.naturalWidth*fit,ih=img.naturalHeight*fit;
  var position=getComputedStyle(img).objectPosition.split(' '),fx=fraction(position[0]),fy=fraction(position[1]);
  return {x:(w-iw)*fx,y:(h-ih)*fy,w:iw,h:ih,fx:fx,fy:fy};
 }
 // Translation limits so the picture never leaves a gap it could fill.
 function limits(s){
  var p=picture();
  function axis(length,start,size,f){
   var scaled=size*s;
   if(scaled<=length){var keep=(length-scaled)*f-start*s;return [keep,keep];}
   return [length-(start+size)*s,-start*s];
  }
  var ax=axis(surface.clientWidth,p.x,p.w,p.fx),ay=axis(surface.clientHeight,p.y,p.h,p.fy);
  return {x0:ax[0],x1:ax[1],y0:ay[0],y1:ay[1]};
 }
 function render(animate){
  var stage=o.stage();if(!stage)return;
  stage.style.transition=animate&&!reduceMotion()?'transform .28s cubic-bezier(.2,.8,.2,1)':'none';
  stage.style.transform=scale===1&&!x&&!y?'':'translate3d('+x+'px,'+y+'px,0) scale('+scale+')';
  var zoomed=scale>1.01;
  surface.classList.toggle('is-zoomed',zoomed);
  if(zoomed!==zoomedBefore){zoomedBefore=zoomed;if(o.onZoom)o.onZoom(zoomed,scale);}
  else if(o.onScale)o.onScale(scale);
 }
 function settle(s,nx,ny,animate){
  scale=clamp(s,1,MAX);
  var l=limits(scale);
  x=clamp(nx,l.x0,l.x1);y=clamp(ny,l.y0,l.y1);
  if(scale<1.01){scale=1;x=0;y=0;}
  render(animate);
 }
 function zoomAt(s,cx,cy,animate){
  s=clamp(s,1,MAX);
  var lx=(cx-x)/scale,ly=(cy-y)/scale;
  settle(s,cx-lx*s,cy-ly*s,animate);
 }
 // Past the limits a drag moves a third as far, then springs back.
 function rubber(v,lo,hi){return v<lo?lo+(v-lo)/3:v>hi?hi+(v-hi)/3:v;}
 function middle(){return {x:surface.clientWidth/2,y:surface.clientHeight/2};}

 function startPinch(){
  var pair=Array.from(points.values()),a=pair[0],b=pair[1];
  var mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
  pinch={distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),scale:scale,lx:(mx-x)/scale,ly:(my-y)/scale};
  pan=null;
 }
 function startPan(id,p){
  pan={id:id,sx:p.x,sy:p.y,x:x,y:y,time:performance.now(),moved:false,axis:null,
   top:o.scroller?o.scroller.scrollTop:0};
 }

 surface.addEventListener('pointerdown',function(e){
  if(e.pointerType==='mouse'&&e.button!==0)return;
  if(e.target.closest('button,a,input,select,[data-zoom-ignore]'))return;
  points.set(e.pointerId,local(e));
  try{surface.setPointerCapture(e.pointerId);}catch(_){}
  if(points.size===1){startPan(e.pointerId,points.get(e.pointerId));if(o.stage())o.stage().style.transition='none';}
  else if(points.size===2)startPinch();
 });
 surface.addEventListener('pointermove',function(e){
  if(!points.has(e.pointerId))return;
  var p=local(e);points.set(e.pointerId,p);
  if(pinch&&points.size>=2){
   var pair=Array.from(points.values()),a=pair[0],b=pair[1];
   var s=clamp(pinch.scale*Math.hypot(a.x-b.x,a.y-b.y)/pinch.distance,.8,MAX*1.15);
   scale=s;x=(a.x+b.x)/2-pinch.lx*s;y=(a.y+b.y)/2-pinch.ly*s;
   render(false);return;
  }
  if(!pan||pan.id!==e.pointerId)return;
  var dx=p.x-pan.sx,dy=p.y-pan.sy;
  if(!pan.moved&&Math.hypot(dx,dy)<8)return;
  pan.moved=true;
  if(scale>1.01){
   var l=limits(scale);
   x=rubber(pan.x+dx,l.x0,l.x1);y=rubber(pan.y+dy,l.y0,l.y1);render(false);return;
  }
  if(!pan.axis)pan.axis=Math.abs(dx)>=Math.abs(dy)?'x':'y';
  if(pan.axis==='x'&&o.onSwipe){x=dx*.55;render(false);}
  else if(pan.axis==='y'&&o.scroller)o.scroller.scrollTop=pan.top-dy;
 });
 function release(e){
  if(!points.has(e.pointerId))return;
  var p=local(e);points.delete(e.pointerId);
  if(pinch){
   if(points.size<2){
    pinch=null;settle(scale,x,y,true);
    // A finger left on the glass keeps panning, but never counts as a tap.
    points.forEach(function(q,id){startPan(id,q);pan.moved=true;});
   }
   return;
  }
  if(!pan||pan.id!==e.pointerId)return;
  var drag=pan;pan=null;
  var dx=p.x-drag.sx,dt=Math.max(1,performance.now()-drag.time);
  if(e.type==='pointercancel'){settle(scale,x,y,true);return;}
  if(!drag.moved){if(dt<400)tap(p);return;}
  if(scale<=1.01&&drag.axis==='x'&&o.onSwipe){
   var distance=Math.abs(dx),fast=distance>24&&distance/dt>.35;
   if(distance>=Math.min(60,surface.clientWidth*.12)||fast){
    if(o.onSwipe(dx<0?1:-1)!==false){x=0;render(false);return;}
   }
  }
  settle(scale,x,y,true);
 }
 surface.addEventListener('pointerup',release);
 surface.addEventListener('pointercancel',release);

 function tap(p){
  var now=performance.now();
  if(lastTap&&now-lastTap.time<320&&Math.hypot(p.x-lastTap.x,p.y-lastTap.y)<40){
   clearTimeout(tapTimer);lastTap=null;
   if(scale>1.01)settle(1,0,0,true);else zoomAt(DOUBLE,p.x,p.y,true);
   return;
  }
  lastTap={time:now,x:p.x,y:p.y};
  clearTimeout(tapTimer);
  // Wait out a possible second tap before treating this one as a single tap.
  tapTimer=setTimeout(function(){lastTap=null;if(o.onTap)o.onTap();},280);
 }

 surface.addEventListener('wheel',function(e){
  if(e.target.closest('[data-zoom-ignore]'))return;
  var dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?surface.clientHeight:1);
  // At normal size, scrolling down belongs to the page.
  if(!e.ctrlKey&&scale<=1.01&&dy>=0)return;
  e.preventDefault();
  var p=local(e);
  zoomAt(scale*Math.exp(-dy*(e.ctrlKey?.01:.0022)),p.x,p.y,false);
 },{passive:false});

 surface.addEventListener('keydown',function(e){
  if(e.altKey||e.ctrlKey||e.metaKey||e.target!==surface)return;
  var c=middle(),move=surface.clientWidth*.12;
  if(e.key==='+'||e.key==='=')zoomAt(scale*STEP,c.x,c.y,true);
  else if(e.key==='-'||e.key==='_')zoomAt(scale/STEP,c.x,c.y,true);
  else if(e.key==='0'&&scale>1.01)settle(1,0,0,true);
  else if(scale>1.01&&/^Arrow/.test(e.key)){
   settle(scale,x+(e.key==='ArrowLeft'?move:e.key==='ArrowRight'?-move:0),
    y+(e.key==='ArrowUp'?move:e.key==='ArrowDown'?-move:0),true);
  }else return;
  e.preventDefault();e.stopPropagation();
 });

 if(typeof ResizeObserver==='function')new ResizeObserver(function(){if(scale>1.01)settle(scale,x,y,false);if(o.onResize)o.onResize();}).observe(surface);

 return {
  zoomIn:function(){var c=middle();zoomAt(scale*STEP,c.x,c.y,true);},
  zoomOut:function(){var c=middle();zoomAt(scale/STEP,c.x,c.y,true);},
  toggle:function(){var c=middle();if(scale>1.01)settle(1,0,0,true);else zoomAt(DOUBLE,c.x,c.y,true);},
  reset:function(animate){clearTimeout(tapTimer);lastTap=null;pan=null;pinch=null;points.clear();settle(1,0,0,animate);},
  // Where the picture sits at normal size, in surface pixels.
  box:function(){var p=picture();return {x:p.x,y:p.y,width:p.w,height:p.h};},
  get scale(){return scale;},
  get zoomed(){return scale>1.01;},
  max:MAX
 };
}
window.WonderZoom={attach:attach};
})();
