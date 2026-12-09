// Browsers round currentTime to microseconds (and sometimes coarser for privacy).
// A 1 ms tolerance keeps chapter jumps on their intended opening picture.
(function(){
 'use strict';
 window.WonderStoryTimeline={
  sceneAt:function(scenes,time){
   const cursor=(Number.isFinite(time)?Math.max(0,time):0)+.001;
   let low=0,high=scenes.length;
   while(low<high){const mid=(low+high)>>>1;if(scenes[mid].start<=cursor)low=mid+1;else high=mid;}
   return Math.max(0,low-1);
  }
 };
})();
