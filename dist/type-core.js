/* Type chart: which kinds of attack are strong, weak or useless against which kinds of target.
   Pure data and helpers, no DOM. Plain ES5 for Safari 15; also loaded by the narration build and the tests
   (scripts/types.test.mjs). The spoken lines are listed here so the publisher records a clip for each one:
   'types-<kind>' says a kind's name, 'types-<kind>-attack' and 'types-<kind>-defend' say its whole row,
   and a few phrase clips ('types-says-*') join two names into one matchup sentence. */
(function (root) {
  'use strict';

  // Display order of the chart. symbol is a picture for children who cannot read the name.
  var KINDS = [
    { id: 'normal', name: 'Normal', symbol: '⭐' }, { id: 'fire', name: 'Fire', symbol: '🔥' },
    { id: 'water', name: 'Water', symbol: '💧' }, { id: 'electric', name: 'Electric', symbol: '⚡' },
    { id: 'grass', name: 'Grass', symbol: '🍃' }, { id: 'ice', name: 'Ice', symbol: '❄️' },
    { id: 'fighting', name: 'Fighting', symbol: '👊' }, { id: 'poison', name: 'Poison', symbol: '☠️' },
    { id: 'ground', name: 'Ground', symbol: '⛰️' }, { id: 'flying', name: 'Flying', symbol: '🪽' },
    { id: 'psychic', name: 'Psychic', symbol: '🔮' }, { id: 'bug', name: 'Bug', symbol: '🐛' },
    { id: 'rock', name: 'Rock', symbol: '🪨' }, { id: 'ghost', name: 'Ghost', symbol: '👻' },
    { id: 'dragon', name: 'Dragon', symbol: '🐉' }, { id: 'dark', name: 'Dark', symbol: '🌙' },
    { id: 'steel', name: 'Steel', symbol: '⚙️' }, { id: 'fairy', name: 'Fairy', symbol: '✨' }
  ];

  // attacker -> {double: [targets hit twice as hard], half: [hit half as hard], none: [not hurt at all]}
  var CHART = {
    normal:   { double: [], half: ['rock', 'steel'], none: ['ghost'] },
    fire:     { double: ['grass', 'ice', 'bug', 'steel'], half: ['fire', 'water', 'rock', 'dragon'], none: [] },
    water:    { double: ['fire', 'ground', 'rock'], half: ['water', 'grass', 'dragon'], none: [] },
    electric: { double: ['water', 'flying'], half: ['electric', 'grass', 'dragon'], none: ['ground'] },
    grass:    { double: ['water', 'ground', 'rock'], half: ['fire', 'grass', 'poison', 'flying', 'bug', 'dragon', 'steel'], none: [] },
    ice:      { double: ['grass', 'ground', 'flying', 'dragon'], half: ['fire', 'water', 'ice', 'steel'], none: [] },
    fighting: { double: ['normal', 'ice', 'rock', 'dark', 'steel'], half: ['poison', 'flying', 'psychic', 'bug', 'fairy'], none: ['ghost'] },
    poison:   { double: ['grass', 'fairy'], half: ['poison', 'ground', 'rock', 'ghost'], none: ['steel'] },
    ground:   { double: ['fire', 'electric', 'poison', 'rock', 'steel'], half: ['grass', 'bug'], none: ['flying'] },
    flying:   { double: ['grass', 'fighting', 'bug'], half: ['electric', 'rock', 'steel'], none: [] },
    psychic:  { double: ['fighting', 'poison'], half: ['psychic', 'steel'], none: ['dark'] },
    bug:      { double: ['grass', 'psychic', 'dark'], half: ['fire', 'fighting', 'poison', 'flying', 'ghost', 'steel', 'fairy'], none: [] },
    rock:     { double: ['fire', 'ice', 'flying', 'bug'], half: ['fighting', 'ground', 'steel'], none: [] },
    ghost:    { double: ['psychic', 'ghost'], half: ['dark'], none: ['normal'] },
    dragon:   { double: ['dragon'], half: ['steel'], none: ['fairy'] },
    dark:     { double: ['psychic', 'ghost'], half: ['fighting', 'dark', 'fairy'], none: [] },
    steel:    { double: ['ice', 'rock', 'fairy'], half: ['fire', 'water', 'electric', 'steel'], none: [] },
    fairy:    { double: ['fighting', 'dragon', 'dark'], half: ['fire', 'poison', 'steel'], none: [] }
  };

  var BY_ID = {};
  KINDS.forEach(function (k) { BY_ID[k.id] = k; });

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function kindId(name) { return String(name == null ? '' : name).toLowerCase().replace(/[^a-z]/g, ''); }
  function known(id) { return own(BY_ID, id); }
  function kind(id) { return known(id) ? BY_ID[id] : null; }
  function nameOf(id) { return known(id) ? BY_ID[id].name : String(id); }

  // 2, 0.5 or 0 or 1 for one attacking kind against one defending kind.
  function multiplier(attacker, defender) {
    var row = own(CHART, attacker) ? CHART[attacker] : null;
    if (!row) return 1;
    if (row.none.indexOf(defender) >= 0) return 0;
    if (row.double.indexOf(defender) >= 0) return 2;
    if (row.half.indexOf(defender) >= 0) return 0.5;
    return 1;
  }
  // The same, against a target with one or two kinds: the numbers multiply.
  function against(attacker, defenders) {
    return (defenders || []).reduce(function (m, d) { return m * multiplier(attacker, kindId(d)); }, 1);
  }
  // What an attack of this kind does: {double: [...], half: [...], none: [...]} in chart order.
  function attacking(id) {
    var out = { double: [], half: [], none: [] };
    KINDS.forEach(function (k) {
      var m = multiplier(id, k.id);
      if (m === 2) out.double.push(k.id); else if (m === 0.5) out.half.push(k.id); else if (m === 0) out.none.push(k.id);
    });
    return out;
  }
  // What hits a target of this kind: attackers that are strong, weak or useless against it.
  function defending(id) {
    var out = { double: [], half: [], none: [] };
    KINDS.forEach(function (k) {
      var m = multiplier(k.id, id);
      if (m === 2) out.double.push(k.id); else if (m === 0.5) out.half.push(k.id); else if (m === 0) out.none.push(k.id);
    });
    return out;
  }

  // ---- spoken lines ----
  var PHRASES = {
    'types-says-attack-title': 'When it attacks',
    'types-says-defend-title': 'When it gets attacked',
    'types-says-double-group': 'Stronger against these.',
    'types-says-half-group': 'Weaker against these.',
    'types-says-none-group': 'Does nothing to these.',
    'types-says-def-double-group': 'Weaker against these.',
    'types-says-def-half-group': 'Stronger against these.',
    'types-says-def-none-group': 'Not hurt at all by these.',
    'types-says-intro': 'Tap a picture to choose a type. Then see who wins. Tap any type to hear it.',
    'types-says-grid': 'The big chart. Pick a row to attack. Tap a square to hear who wins.',
    'types-says-switch-attack': 'Tap the sword to see what this type attacks well.',
    'types-says-switch-defend': 'Tap the shield to see what hurts this type.',
    'types-says-none-here': 'Nothing here.',
    // Type fight (quiz game)
    'types-says-fight': 'Type fight! Who wins the fight?',
    'types-says-normal-group': 'A normal hit.',
    'types-says-q-attacks': 'against',
    'types-says-q-how': 'Is it stronger, weaker, or normal? Tap a picture.',
    'types-says-q-best-a': 'Who is stronger against',
    'types-says-q-best-b': 'Tap it!',
    'types-says-yes': 'Yes! That is right!',
    'types-says-no': 'Not quite. Here is the answer.',
    'types-says-end': 'You finished the type fight! Great job! Tap the round arrow to fight again.'
  };

  function list(ids) {
    var names = ids.map(nameOf);
    if (names.length < 2) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  function group(ids, say) { return ids.length ? say + ' ' + list(ids) + '. ' : ''; }
  // Whole lines, one clip each, so a tap speaks smoothly with no gaps. "Stronger against" and "weaker against"
  // always speak about the kind named first: when it attacks, and when it gets attacked.
  function attackLine(id) {
    var a = attacking(id), s = group(a.double, 'Stronger against') + group(a.half, 'Weaker against') + group(a.none, 'Does nothing to');
    return 'When ' + nameOf(id) + ' attacks. ' + (s || 'It hits everything normally. ');
  }
  function defendLine(id) {
    var d = defending(id), s = group(d.double, 'Weaker against') + group(d.half, 'Stronger against') + group(d.none, 'Not hurt at all by');
    return 'When ' + nameOf(id) + ' is attacked. ' + (s || 'Everything hits it normally. ');
  }
  // One short sentence for each attacker and target pair.
  function pairLine(a, d) {
    var m = multiplier(a, d), x = nameOf(a), y = nameOf(d);
    return m === 2 ? x + ' is stronger against ' + y + '.' : m === 0.5 ? x + ' is weaker against ' + y + '.' :
      m === 0 ? x + ' does nothing to ' + y + '.' : x + ' hits ' + y + ' normally.';
  }
  // {clip id: words} for the narration build.
  function lines() {
    var out = {};
    for (var p in PHRASES) if (own(PHRASES, p)) out[p] = PHRASES[p];
    KINDS.forEach(function (k) {
      out['types-' + k.id] = k.name + '.';
      out['types-' + k.id + '-attack'] = attackLine(k.id).trim();
      out['types-' + k.id + '-defend'] = defendLine(k.id).trim();
      KINDS.forEach(function (d) { out['types-' + k.id + '-vs-' + d.id] = pairLine(k.id, d.id); });
    });
    return out;
  }
  // The clip that says "<attacker> is stronger against <defender>" (or weaker, or nothing), as an array to play.
  function matchupClips(attacker, defender) { return ['types-' + attacker + '-vs-' + defender]; }

  // ---- the type fight game ----
  var ANSWERS = { 2: 'double', 1: 'normal', 0.5: 'half', 0: 'none' };
  function shuffle(list, rng) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pickOne(list, rng) { return list[Math.floor(rng() * list.length)]; }
  function allIds() { return KINDS.map(function (k) { return k.id; }); }
  // One question. 'how': how hard does attacker hit defender (answer double|normal|half|none). 'best': which of three
  // attackers hits the defender extra hard (exactly one does).
  function makeRound(rng, kindWanted) {
    rng = rng || Math.random;
    var ids = allIds(), type = kindWanted || (rng() < 0.5 ? 'best' : 'how');
    if (type === 'best') {
      var d = pickOne(ids, rng), strong = defending(d).double;
      if (strong.length) {
        var answer = pickOne(strong, rng);
        var others = ids.filter(function (x) { return multiplier(x, d) !== 2; });
        var weak = others.filter(function (x) { return multiplier(x, d) < 1; });
        var pool = weak.length >= 2 ? weak : others;
        var two = shuffle(pool, rng).slice(0, 2);
        return { type: 'best', defender: d, answer: answer, choices: shuffle([answer].concat(two), rng) };
      }
    }
    var a = pickOne(ids, rng), t;
    if (rng() < 0.75) {
      var odd = ids.filter(function (x) { return multiplier(a, x) !== 1; });
      t = pickOne(odd.length ? odd : ids, rng);
    } else t = pickOne(ids, rng);
    return { type: 'how', attacker: a, defender: t, answer: ANSWERS[multiplier(a, t)] };
  }
  // n different questions, never the same pair twice in a row.
  function makeGame(n, rng) {
    var out = [], seen = {}, tries = 0;
    while (out.length < n && tries++ < n * 30) {
      var r = makeRound(rng);
      var key = r.type + ':' + (r.attacker || '') + ':' + r.defender + ':' + (r.answer || '');
      if (seen[key]) continue;
      seen[key] = 1; out.push(r);
    }
    return out;
  }
  // Clips that read a round's question aloud.
  function questionClips(r, short) {
    return r.type === 'best' ? ['types-says-q-best-a', 'types-' + r.defender, 'types-says-q-best-b']
      : ['types-' + r.attacker, 'types-says-q-attacks', 'types-' + r.defender].concat(short ? [] : ['types-says-q-how']);
  }
  // Clips that say the right answer to a round.
  function answerClips(r) {
    return r.type === 'best' ? matchupClips(r.answer, r.defender) : matchupClips(r.attacker, r.defender);
  }

  var api = { makeRound: makeRound, makeGame: makeGame, questionClips: questionClips, answerClips: answerClips, KINDS: KINDS, CHART: CHART, kindId: kindId, known: known, kind: kind, nameOf: nameOf, multiplier: multiplier,
    against: against, attacking: attacking, defending: defending, lines: lines, matchupClips: matchupClips,
    attackLine: attackLine, defendLine: defendLine };
  root.TypeCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
