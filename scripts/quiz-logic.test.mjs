import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../dist/quiz-logic.js');

test('stars, xp and levels', () => {
  assert.equal(L.starsFor(0), 3); assert.equal(L.starsFor(2), 1); assert.equal(L.starsFor(5), 0); assert.equal(L.starsFor(0, true), 6);
  assert.equal(L.answerXp(3, 5), 60);
  assert.equal(L.levelFor(0), 1); assert.equal(L.levelFor(100), 2); assert.equal(L.levelFor(299), 2); assert.equal(L.levelFor(300), 3);
  assert.equal(L.rankFor(5).name, 'Ranger');
  assert.deepEqual(L.unlockedTypes(1).sort(), ['pick', 'versus']);
});
test('chest odds and duplicates', () => {
  const rnd = L.rng(7), counts = {};
  for (let i = 0; i < 5000; i++) { const r = L.rollRarity(rnd); counts[r] = (counts[r] || 0) + 1; }
  assert.ok(counts.common > 3300 && counts.common < 3700); assert.ok(counts.legendary > 20 && counts.legendary < 90);
  assert.notEqual(L.rollRarity(() => 0, 'rare'), 'common');
  const set = L.stickerSet('hub', Array.from({ length: 20 }, (_, i) => 'c' + i));
  assert.equal(set.length, 12);
  const st = L.freshState(); st.stickers[set[0].key] = 1;
  const only = [set[0]];
  const res = L.openChest(st, only, L.rng(1));
  assert.ok(res.duplicate); assert.equal(st.dust, L.DUST[set[0].rarity]);
  st.dust = 50;
  const buy = L.buyMystery(st, set, L.rng(2));
  assert.ok(buy && st.dust === 0 && st.stickers[buy.sticker.key] === 1);
});
test('daily streak with freezes', () => {
  let d = L.completeDaily({}, '2026-01-01');
  assert.equal(d.streak, 1);
  assert.equal(L.completeDaily(d, '2026-01-01').streak, 1);
  d = L.completeDaily(d, '2026-01-02'); assert.equal(d.streak, 2);
  assert.equal(L.streakOn(d, '2026-01-04'), 0);
  for (let i = 3; i <= 7; i++) d = L.completeDaily(d, '2026-01-0' + i);
  assert.equal(d.streak, 7); assert.equal(d.freezes, 1);
  assert.equal(L.streakOn(d, '2026-01-09'), 7);
  assert.equal(L.completeDaily(d, '2026-01-09').freezes, 0);
  assert.equal(L.localDate(new Date(2026, 0, 5)), '2026-01-05');
});
test('review boxes and difficulty', () => {
  let r = L.reviewUpdate(null, false, 0); assert.equal(r.box, 1); assert.ok(L.isDue(r, 1));
  r = L.reviewUpdate(r, true, 1); assert.equal(r.box, 2); assert.equal(r.due, 3);
  for (let i = 0; i < 5; i++) r = L.reviewUpdate(r, true, 10);
  assert.equal(r.box, 0);
  assert.equal(L.adjustLevel(1, 3, 0).level, 2); assert.equal(L.adjustLevel(2, 0, 2).level, 1); assert.equal(L.adjustLevel(1, 0, 2).level, 1);
  const pool = [{ id: 'a', level: 1, type: 'pick' }, { id: 'b', level: 3, type: 'pick' }];
  assert.equal(L.pickNext(pool, 2, { a: 1 }, null, L.rng(1)).id, 'b');
  assert.equal(L.pickBoss(pool, null, L.rng(1)).id, 'b');
});
test('versus pairs are fair', () => {
  const stats = { ant: { length: 0.01, weight: 0.000003 }, whale: { length: 25, weight: 100000 }, dog: { length: 0.9, weight: 20 }, cat: { length: 0.5, weight: 4 } };
  const ids = Object.keys(stats), rnd = L.rng(3);
  for (const level of [1, 2, 3]) for (let i = 0; i < 20; i++) {
    const v = L.makeVersus(stats, ids, level, rnd);
    if (!v) continue;
    assert.equal(L.levelForRatio(v.ratio), level);
    const big = L.statValue(stats[v.answer], v.stat), other = L.statValue(stats[v.answer === v.a ? v.b : v.a], v.stat);
    assert.equal(big > other, v.ask === 0);
  }
  assert.ok(L.makeVersus(stats, ids, 1, rnd));
});
test('showdown', () => {
  const a = { size: 5, weight: 100, speed: 40, lifespan: 10 }, b = { size: 2, weight: 300, speed: 20, lifespan: 12 };
  const st = L.showdownStats(a, b, L.rng(1));
  assert.equal(st.length, 3);
  assert.equal(L.showdownWinner(a, b, 'speed'), 'a');
  assert.ok(L.canFight(a) && !L.canFight({ size: 1 }));
  assert.equal(L.formatStat('weight', 0.5), '500 g');
});
test('state normalizing', () => {
  assert.equal(L.normalizeState(null).version, 1);
  assert.equal(L.normalizeState({ version: 1, xp: 'bad', stars: 4, extra: 1 }).xp, 0);
  assert.equal(L.normalizeState({ version: 1, stars: 4 }).stars, 4);
  const s = L.freshState(); s.wins.x = 3; assert.ok(L.isFoil(s, 'x'));
});
