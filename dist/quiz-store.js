// Saved quiz progress (QUIZ.md, Saved progress): one localStorage entry, safe when storage is blocked.
const quizStore = (()=>{
  const key = 'wonder-atlas-quiz';
  let state = QuizLogic.freshState();
  try { state = QuizLogic.normalizeState(JSON.parse(localStorage.getItem(key))); } catch {}
  return {
    get state() { return state; },
    save() { try { localStorage.setItem(key,JSON.stringify(state)); } catch {} },
    reset() { state = QuizLogic.freshState(); this.save(); }
  };
})();
