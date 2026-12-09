// Quiz rules with no page code, so scripts/quiz-logic.test.mjs can test them (QUIZ.md). Plain script, Safari 15.
(function (root) {
  'use strict';
  var L = {};

  // ----- Stars, combo, XP and explorer levels -----
  L.MAX_STARS = 3;
  // used = misses + hint presses on one question. 3 stars first try with no hint; revealed = 0.
  L.starsFor = function (used, boss) { return Math.max(0, L.MAX_STARS - used) * (boss ? 2 : 1); };
  L.comboMult = function (combo) { return combo >= 5 ? 2 : 1; };
  // XP for one right answer (not for a revealed one).
  L.answerXp = function (stars, combo) { return stars * 10 * L.comboMult(combo); };
  L.ROUND_XP = 20;
  L.BOSS_XP = 50;
  // Cumulative XP needed to reach level n: level n needs 100 * (n - 1) more than the level before.
  L.xpForLevel = function (n) { return n <= 1 ? 0 : 50 * n * (n - 1); };
  L.levelFor = function (xp) { var n = 1; while (xp >= L.xpForLevel(n + 1)) n++; return n; };
  L.RANKS = [[1, 'Rookie', '🐣'], [3, 'Scout', '🧭'], [5, 'Ranger', '🌲'], [8, 'Pathfinder', '⛰️'], [12, 'Captain', '⚓'], [16, 'Legend', '👑']];
  L.rankFor = function (level) {
    var rank = L.RANKS[0];
    for (var i = 0; i < L.RANKS.length; i++) if (level >= L.RANKS[i][0]) rank = L.RANKS[i];
    return { name: rank[1], icon: rank[2], min: rank[0] };
  };
  // Explorer level needed before a question type is offered.
  L.UNLOCK = { pick: 1, versus: 1, odd: 2, truefalse: 2, closeup: 3, listen: 3, order: 4, sort: 5 };
  L.LIGHTNING_LEVEL = 5;
  L.unlockedTypes = function (level) {
    return Object.keys(L.UNLOCK).filter(function (t) { return L.UNLOCK[t] <= level; });
  };

  // ----- Random numbers (seedable) -----
  L.hash = function (text) {
    var h = 2166136261;
    text = String(text);
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };
  L.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  L.shuffle = function (list, rnd) {
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  };

  // ----- Chests and stickers -----
  L.RARITIES = [['common', 70], ['rare', 22], ['epic', 7], ['legendary', 1]];
  L.rarityRank = function (name) { for (var i = 0; i < L.RARITIES.length; i++) if (L.RARITIES[i][0] === name) return i; return 0; };
  // min "rare" turns a common roll into a rare (the 3-star boss guarantee).
  L.rollRarity = function (rnd, min) {
    var r = rnd() * 100, acc = 0, found = 0;
    for (var i = 0; i < L.RARITIES.length; i++) { acc += L.RARITIES[i][1]; if (r < acc) { found = i; break; } found = i; }
    return L.RARITIES[Math.max(found, min ? L.rarityRank(min) : 0)][0];
  };
  L.DUST = { common: 5, rare: 10, epic: 20, legendary: 40 };
  L.DUST_PRICE = 50;
  L.SET_RARITY = ['common', 'common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic', 'legendary'];
  // 12 stickers per destination: its cards in a fixed (hashed) order, rarity by position.
  L.stickerSet = function (hub, cardKeys) {
    var sorted = cardKeys.slice().sort(function (a, b) { return L.hash(hub + ':' + a) - L.hash(hub + ':' + b) || (a < b ? -1 : 1); });
    return sorted.slice(0, 12).map(function (key, i) { return { key: key, rarity: L.SET_RARITY[i] }; });
  };
  // A chest opens to a sticker of the rolled rarity. A sticker already owned turns into sparkle dust.
  L.openChest = function (state, set, rnd, opts) {
    var rarity = L.rollRarity(rnd, opts && opts.min);
    var pool = set.filter(function (s) { return s.rarity === rarity; });
    if (!pool.length) pool = set;
    if (!pool.length) return { rarity: rarity, sticker: null, duplicate: false, dust: 0 };
    var sticker = pool[Math.floor(rnd() * pool.length)];
    var owned = state.stickers[sticker.key] > 0;
    state.stickers[sticker.key] = (state.stickers[sticker.key] || 0) + 1;
    var dust = owned ? L.DUST[sticker.rarity] : 0;
    state.dust += dust;
    return { rarity: sticker.rarity, sticker: sticker, duplicate: owned, dust: dust };
  };
  // 50 dust buys a sticker the child doesn't have yet (any rarity, rolled like a chest).
  L.buyMystery = function (state, set, rnd) {
    if (state.dust < L.DUST_PRICE) return null;
    var missing = set.filter(function (s) { return !(state.stickers[s.key] > 0); });
    if (!missing.length) return null;
    var rarity = L.rollRarity(rnd), pick = missing.filter(function (s) { return s.rarity === rarity; });
    if (!pick.length) pick = missing;
    var sticker = pick[Math.floor(rnd() * pick.length)];
    state.dust -= L.DUST_PRICE;
    state.stickers[sticker.key] = 1;
    return { rarity: sticker.rarity, sticker: sticker, duplicate: false, dust: 0 };
  };

  // ----- Journey maps -----
  L.JOURNEY_STAGES = 12;
  L.journeyStage = function (rounds) { return Math.min(L.JOURNEY_STAGES, rounds || 0); };
  L.journeyReveals = function (rounds) { return Math.floor(L.journeyStage(rounds) / 4); };

  // ----- Daily challenge and streaks (local dates, "YYYY-MM-DD") -----
  L.localDate = function (d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  };
  L.daysBetween = function (a, b) {
    var pa = a.split('-').map(Number), pb = b.split('-').map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  };
  // Streak the child sees on `today`: kept if every missed day can be covered by a freeze.
  L.streakOn = function (daily, today) {
    if (!daily || !daily.lastDate || !daily.streak) return 0;
    var missed = L.daysBetween(daily.lastDate, today) - 1;
    if (missed < 0) return daily.streak;
    return missed === 0 || (daily.freezes || 0) >= missed ? daily.streak : 0;
  };
  // Finish the daily challenge: a new daily record. One freeze is earned per 7-day streak (2 kept at most).
  L.completeDaily = function (daily, today) {
    daily = daily || {};
    if (daily.lastDate === today) return { lastDate: today, streak: daily.streak || 1, freezes: daily.freezes || 0 };
    var shown = L.streakOn(daily, today), freezes = daily.freezes || 0;
    var missed = daily.lastDate ? Math.max(0, L.daysBetween(daily.lastDate, today) - 1) : 0;
    var streak = shown > 0 ? shown + 1 : 1;
    if (shown > 0) freezes -= missed;
    if (streak % 7 === 0) freezes = Math.min(2, freezes + 1);
    return { lastDate: today, streak: streak, freezes: freezes };
  };

  // ----- Review pile (boxes 1 to 5) and difficulty -----
  L.INTERVALS = [1, 2, 4, 8, 16];
  L.reviewUpdate = function (record, firstTry, rounds) {
    var r = { box: 0, due: 0, right: 0, seen: 0 };
    for (var k in record || {}) r[k] = record[k];
    r.seen++;
    if (firstTry) {
      r.right++;
      if (r.box > 0) {
        r.box++;
        if (r.box > L.INTERVALS.length) { r.box = 0; r.due = 0; }
        else r.due = rounds + L.INTERVALS[r.box - 1];
      }
    } else { r.box = 1; r.due = rounds + 1; }
    return r;
  };
  L.isDue = function (record, rounds) { return !!record && record.box > 0 && record.due <= rounds; };
  // Up a level after 3 first-try rights in a row; down after 2 revealed answers.
  L.adjustLevel = function (level, run, reveals) {
    if (run >= 3) return { level: Math.min(3, level + 1), run: 0, reveals: 0 };
    if (reveals >= 2) return { level: Math.max(1, level - 1), run: 0, reveals: 0 };
    return { level: level, run: run, reveals: reveals };
  };
  // Pick the next question at `level` (nearest level if none), never repeating, in unlocked types.
  L.pickNext = function (pool, level, usedIds, types, rnd) {
    var open = pool.filter(function (q) { return !usedIds[q.id] && (!types || types.indexOf(q.type) >= 0); });
    if (!open.length) open = pool.filter(function (q) { return !usedIds[q.id]; });
    if (!open.length) return null;
    var best = 9, i;
    for (i = 0; i < open.length; i++) best = Math.min(best, Math.abs(open[i].level - level));
    var near = open.filter(function (q) { return Math.abs(q.level - level) === best; });
    return near[Math.floor(rnd() * near.length)];
  };
  // The boss: a hardest question, picked before the round starts.
  L.pickBoss = function (pool, types, rnd) {
    var open = pool.filter(function (q) { return !types || types.indexOf(q.type) >= 0; });
    if (!open.length) open = pool;
    var top = 0, i;
    for (i = 0; i < open.length; i++) top = Math.max(top, open[i].level);
    var hard = open.filter(function (q) { return q.level === top; });
    return hard.length ? hard[Math.floor(rnd() * hard.length)] : null;
  };

  // ----- Versus questions from card stats -----
  L.SIZE_STATS = ['length', 'height'];
  L.statValue = function (stats, stat) {
    if (!stats) return 0;
    if (stat === 'size') return Math.max(stats.length || 0, stats.height || 0);
    return stats[stat] || 0;
  };
  L.VERSUS_WEIGHT = { size: 3, weight: 2, speed: 2, lifespan: 1, jump: 1, length: 1, height: 1 };
  L.MIN_RATIO = { 1: 4, 2: 2, 3: 1.3 };
  L.levelForRatio = function (ratio) { return ratio >= 4 ? 1 : ratio >= 2 ? 2 : 3; };
  // One fair pair at `level`: both cards have the stat, and differ by at least the level's ratio.
  L.makeVersus = function (statsById, ids, level, rnd) {
    var stats = Object.keys(L.VERSUS_WEIGHT), bag = [], s, i;
    for (i = 0; i < stats.length; i++) {
      var count = ids.filter(function (id) { return L.statValue(statsById[id], stats[i]) > 0; }).length;
      if (count >= 2) for (var w = 0; w < L.VERSUS_WEIGHT[stats[i]]; w++) bag.push(stats[i]);
    }
    if (!bag.length) return null;
    for (var tries = 0; tries < 40; tries++) {
      s = bag[Math.floor(rnd() * bag.length)];
      var have = ids.filter(function (id) { return L.statValue(statsById[id], s) > 0; });
      var a = have[Math.floor(rnd() * have.length)], b = have[Math.floor(rnd() * have.length)];
      if (a === b) continue;
      var va = L.statValue(statsById[a], s), vb = L.statValue(statsById[b], s);
      var ratio = Math.max(va, vb) / Math.min(va, vb);
      if (L.levelForRatio(ratio) !== level || ratio < 1.3) continue;
      var bigger = rnd() < 0.5;
      return { stat: s, a: a, b: b, ask: bigger ? 0 : 1, answer: (va > vb) === bigger ? a : b, ratio: ratio };
    }
    return null;
  };

  // ----- Showdown: 3 stats two cards share (at least 5% apart), best of 3 -----
  L.SHOWDOWN_STATS = ['size', 'weight', 'speed', 'lifespan', 'jump', 'length', 'height'];
  L.sharedStats = function (sa, sb) {
    return L.SHOWDOWN_STATS.filter(function (s) {
      var a = L.statValue(sa, s), b = L.statValue(sb, s);
      if (!(a > 0 && b > 0) || Math.max(a, b) / Math.min(a, b) < 1.05) return false;
      return true;
    });
  };
  L.canFight = function (stats) { return !!stats && Object.keys(stats).length >= 3; };
  L.showdownStats = function (sa, sb, rnd) {
    var shared = L.sharedStats(sa, sb).filter(function (s) { return s !== 'length' && s !== 'height'; });
    if (shared.length < 3) shared = L.sharedStats(sa, sb);
    return shared.length < 3 ? null : L.shuffle(shared, rnd).slice(0, 3);
  };
  L.showdownWinner = function (sa, sb, stat) { return L.statValue(sa, stat) > L.statValue(sb, stat) ? 'a' : 'b'; };
  L.showdownResult = function (sa, sb, stats) {
    var wins = 0;
    for (var i = 0; i < stats.length; i++) if (L.showdownWinner(sa, sb, stats[i]) === 'a') wins++;
    return { wins: wins, fighterWins: wins >= 2 };
  };
  // "7 m", "6000 kg": readable numbers for the grown-up view and the bars.
  L.UNITS = { length: 'm', height: 'm', size: 'm', weight: 'kg', speed: 'km/h', lifespan: 'years', jump: 'm' };
  L.formatStat = function (stat, value) {
    var n = value >= 100 ? Math.round(value) : value >= 10 ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100;
    if ((stat === 'length' || stat === 'height' || stat === 'size' || stat === 'jump') && value < 1) return Math.round(value * 100 * 10) / 10 + ' cm';
    if (stat === 'weight' && value < 1) return Math.round(value * 1000 * 10) / 10 + ' g';
    return n + ' ' + L.UNITS[stat];
  };

  // ----- Saved progress -----
  L.freshState = function () {
    return { version: 1, questions: {}, rounds: 0, hubLevel: {}, stars: 0, xp: 0, bestCombo: 0, lightningBest: 0,
      daily: { lastDate: '', streak: 0, freezes: 0 }, stickers: {}, dust: 0, wins: {}, journey: {}, sectionsDone: {},
      fighters: {}, settings: { sfx: true, grownUp: false } };
  };
  // A missing or damaged value gives a fresh state; extra fields from newer versions are kept.
  L.normalizeState = function (raw) {
    var fresh = L.freshState();
    if (!raw || typeof raw !== 'object' || raw.version !== 1) return fresh;
    for (var k in fresh) {
      if (raw[k] === undefined || raw[k] === null) continue;
      if (typeof fresh[k] !== typeof raw[k] || Array.isArray(fresh[k]) !== Array.isArray(raw[k])) continue;
      fresh[k] = raw[k];
    }
    fresh.settings = Object.assign({ sfx: true, grownUp: false }, fresh.settings);
    fresh.daily = Object.assign({ lastDate: '', streak: 0, freezes: 0 }, fresh.daily);
    return fresh;
  };
  L.isFoil = function (state, cardId) { return (state.wins[cardId] || 0) >= 3; };
  L.addSectionLevel = function (state, section, level) {
    var list = state.sectionsDone[section] || [];
    if (list.indexOf(level) < 0) list = list.concat([level]).sort();
    state.sectionsDone[section] = list;
    return list.length >= 3;
  };

  root.QuizLogic = L;
  if (typeof module !== 'undefined' && module.exports) module.exports = L;
})(typeof window !== 'undefined' ? window : globalThis);
