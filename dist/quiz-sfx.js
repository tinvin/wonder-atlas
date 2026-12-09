// Quiz sounds made with Web Audio, no files. Silent if the browser has none or sound is off.
const quizSfx = (()=>{
  let ctx = null;
  const on = ()=>quizStore.state.settings.sfx!==false;
  function context() {
    if (!ctx) { const Audio = window.AudioContext || window.webkitAudioContext; if (Audio) try { ctx = new Audio(); } catch {} }
    if (ctx && ctx.state==='suspended') ctx.resume().catch(()=>{});
    return ctx;
  }
  function tone(freq,start,length,type='sine',volume=.12) {
    const c = context(); if (!c) return;
    const osc = c.createOscillator(), gain = c.createGain(), t = c.currentTime+start;
    osc.type = type; osc.frequency.setValueAtTime(freq,t);
    gain.gain.setValueAtTime(0.0001,t); gain.gain.exponentialRampToValueAtTime(volume,t+.02); gain.gain.exponentialRampToValueAtTime(0.0001,t+length);
    osc.connect(gain).connect(c.destination); osc.start(t); osc.stop(t+length+.05);
  }
  const notes = {c:523.25,d:587.33,e:659.25,g:783.99,a:880,c2:1046.5,e2:1318.5};
  const sounds = {
    tap: ()=>tone(660,0,.08,'triangle',.08),
    right: ()=>{ tone(notes.c,0,.14); tone(notes.e,.1,.14); tone(notes.g,.2,.26); },
    wrong: ()=>{ tone(220,0,.18,'triangle',.1); tone(185,.14,.26,'triangle',.1); },
    star: n=>tone(notes.c*(1+n*.25),0,.2,'square',.05),
    combo: ()=>[notes.c,notes.e,notes.g,notes.c2].forEach((f,i)=>tone(f,i*.07,.14,'square',.06)),
    chest: ()=>{ tone(180,0,.2,'sawtooth',.08); tone(240,.12,.2,'sawtooth',.08); },
    reveal: ()=>[notes.g,notes.a,notes.c2,notes.e2].forEach((f,i)=>tone(f,i*.09,.3,'sine',.1)),
    levelup: ()=>[notes.c,notes.e,notes.g,notes.c2,notes.e2].forEach((f,i)=>tone(f,i*.1,.3,'triangle',.1)),
    tick: ()=>tone(900,0,.05,'square',.04),
    boss: ()=>{ tone(147,0,.3,'sawtooth',.09); tone(196,.25,.4,'sawtooth',.09); },
    win: ()=>[notes.c,notes.e,notes.g,notes.e,notes.g,notes.c2].forEach((f,i)=>tone(f,i*.12,.25,'triangle',.1))
  };
  return {
    play(name,arg) { if (on() && sounds[name]) try { sounds[name](arg); } catch {} },
    unlock() { if (on()) context(); }
  };
})();
