// node --test scripts/reading.test.mjs
// Validates the Learn to Read pilot: decodability, held-out transfer words, distractors and progress storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const sandbox = {};
sandbox.globalThis = sandbox;
runInNewContext(readFileSync(new URL('../dist/reading-data.js',import.meta.url),'utf8'),sandbox);
const core = sandbox.ReadingCore;

test('ids are unique and letters are introduced once',()=>{
  assert.equal(new Set(core.lessons.map(l=>l.id)).size,core.lessons.length);
  const letters = core.lessons.flatMap(l=>l.newLetters.map(n=>n.letter));
  assert.equal(new Set(letters).size,letters.length);
});
test('every practised word, reader page and question is decodable for its lesson',()=>{
  core.lessons.forEach((l,i)=>{
    const texts = [...l.blend,...l.spell.map(s=>s.word),...l.transfer,
      ...l.reader.pages.flatMap(core.words),...l.reader.question.options];
    // The question prompt is narrated context (spoken aloud), so it is not held to decodability.
    for (const text of texts) assert.ok(core.isDecodable(text,i),`${l.id}: "${text}" uses an untaught letter`);
  });
});
test('negative: an untaught letter is rejected',()=>{
  assert.equal(core.isDecodable('sit',0),false);
  assert.equal(core.isDecodable('dog',1),false);
  assert.equal(core.isDecodable('tin',1),true);
});
test('transfer words are held out from blend and spell targets',()=>{
  core.lessons.forEach((l,i)=>assert.ok(core.transferIsHeldOut(i),l.id));
});
test('the question answer is one of its options, and choices include the target',()=>{
  core.lessons.forEach((l,i)=>{
    assert.ok(l.reader.question.options.includes(l.reader.question.answer));
    for (const w of [...l.blend,...l.transfer]) {
      const c = core.choices(w,i,3);
      assert.ok(c.includes(w)); assert.equal(new Set(c).size,c.length);
      c.forEach(x=>assert.ok(core.isDecodable(x,i)));
    }
  });
});
test('sound boxes count sounds',()=>assert.equal(core.soundBoxes('sat').length,3));
test('progress migration survives corrupt or foreign data',()=>{
  for (const bad of ['{nope',null,'42','{"version":99}',{version:1,current:'x',step:-5,item:'zz'},{version:1,current:99,step:99}]) {
    const p = core.migrate(bad);
    assert.equal(p.version,1);
    assert.ok(p.current>=0 && p.current<core.lessons.length);
    assert.ok(p.step>=0 && p.step<core.stepsFor(p.current).length);
  }
  const good = core.migrate(JSON.stringify({version:1,current:1,step:2,item:1,completed:{l1:5,zz:1},events:[{kind:'correct'},{bad:1}]}));
  assert.equal(good.current,1); assert.deepEqual(Object.keys(good.completed),['l1']); assert.equal(good.events.length,1);
});
test('hints are counted apart from unassisted correct answers',()=>{
  const p = core.freshProgress();
  core.record(p,'correct',{}); core.record(p,'hint',{}); core.record(p,'hint',{});
  assert.deepEqual({...core.summary(p)},{unassistedCorrect:1,hints:2});
});
