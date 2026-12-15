/* Feature voice: the recorded Atlas voice for every child-facing feature (Wonder Passport, Quiz,
   Cutaways and How it works, Scale Explorer, Learn to Read, Voyage). The audience cannot read yet, so every
   instruction a child needs is spoken, and only ever with clips the publisher recorded in the Kokoro
   voice (scripts/feature-narration.mjs, job kind 'narration'). There is no device voice and no
   text-only mode: a line without a clip is a release error, reported in the console.

   LINES are the features' own spoken UI lines (clip id -> words). Lines that come from data (stamp
   titles, quiz questions, cutaway parts, scale checkpoints) are listed by scripts/feature-narration.mjs
   from the release. Every line is played by its track id, the same ids playTrack() uses:
     '<clip id>'        a clip in atlasSupplementalNarration ('passport-…', 'cutaway-…', 'scale-…', 'qz-…', 'reading-…')
     'heading:<label>'  a clip in atlasHeadingNarration (card, shelf and story titles, quiz questions)
     'section:<route>'  a clip in atlasSectionNarration (section and hub titles)
   Plain ES5 for Safari 15; the line helpers are pure for the narration build and the tests. */
(function (root) {
  'use strict';

  var LINES = {
    // Wonder Passport page (dist/passport.js)
    'passport-title': 'My Passport.',
    'passport-page': 'This is your passport. Tap a speaker to hear about a stamp.',
    'passport-page-empty': 'This is your passport. Listen to cards and stories to get stamps.',
    'passport-have': 'You have this stamp!',
    'passport-todo-shelf': 'To get this stamp, listen to every card on this shelf.',
    'passport-todo-quiz': 'To get this stamp, play every quiz level here.',
    'passport-todo-story': 'To get this stamp, listen to the whole story.',
    'passport-hub-stories': 'Stories.',

    // Stories page title (dist/stories.js); the page has no section clip of its own.
    'stories-title': 'Illustrated Stories.',

    // Type Chart (dist/types.js)
    'types-title': 'Type Chart.',

    // Quiz screens the shell draws itself (dist/quiz.js). Question lines come from the quiz bank.
    'qz-title': 'Quiz.',
    'qz-home': 'Pick a game! Tap a picture to play.',
    'qz-mix': 'Mystery mix! Here we go.',
    'qz-review': 'Let us try these again.',
    'qz-stickers': 'Your sticker book! Tap a sticker to hear its name.',
    'qz-locked': 'Keep playing quizzes to open this game.',
    'qz-done': 'Tap the round arrow to play again, or the house to go home.',
    'qz-empty': 'New questions are on the way.',
    'qz-yes': 'Thumbs up. Yes!',
    'qz-no': 'Thumbs down. No!',

    // Cutaways and How it works (dist/cutaways.js)
    'cutaway-ui-hub': 'Cutaways! Tap a picture to look inside.',
    'cutaway-ui-machines': 'How it works! Tap a machine to see how it works.',
    'cutaway-ui-dots': 'Tap a number to hear about that part.',
    'cutaway-ui-steps': 'Tap the arrow button to see how it works, one step at a time.',
    'cutaway-ui-apart': 'Pulled apart! Now you can see every part.',
    'cutaway-ui-together': 'Back together again.',
    'cutaway-ui-reset': 'Back to the start.',
    'cutaway-ui-find': 'Find it! Listen, then tap the right number on the picture.',
    'cutaway-ui-find-yes': 'You found it!',
    'cutaway-ui-find-no': 'Not that one. Try again!',
    'cutaway-ui-find-hint': 'Look for the dot that is jumping.',
    'cutaway-ui-find-done': 'You found them all! Great looking.',
    'cutaway-ui-find-stop': 'Okay, no more finding for now.',

    // Scale Explorer (dist/scale.js). Checkpoint lines come from its data.
    'scale-ui-intro': 'Tap the big picture to grow. Tap the small one to shrink. Or slide along the line!',
    'scale-ui-bigger': 'Ten times bigger!',
    'scale-ui-smaller': 'Ten times smaller!',
    'scale-ui-between': 'Keep going to find the next thing.',

    // Voyage travel passport (dist/voyage.js). Place, flag and year lines come from its private data
    // (VoyageCore.narration()).
    'voyage-title': 'My travels.',
    'voyage-intro': 'This is your travel passport! Every picture is a place you have been. Tap one to see it!',
    'voyage-map': 'Here is the whole world. Drag it to move. Pinch to zoom. Tap a flag or a picture!',
    'voyage-loves': 'These are the things you love! Tap one to see pictures!',
    'voyage-home': 'These places are close to home. Some friends and family live far away!',
    'voyage-again': 'You went here more than one time!',
    'voyage-unsure': 'Did we go here? Ask a grown-up!',
    'voyage-empty': 'Your trips are on the way.',
    'voyage-tap': 'Tap a picture to hear about it!',
    'voyage-all': 'You heard every picture! Great exploring!',

    // Learn to Read instructions (reading-ui.js, reading-games.js, reading-lesson.js, reading-books.js),
    // played as 'reading-<prompt id>'. Isolated sounds, words and sentences are reading data with their
    // own audition gate (docs/learn-to-read.md), not feature lines.
    'reading-hub': 'Let’s learn to read! Tap the big play button to start.',
    'reading-on-the-way': 'Reading lessons are on the way. Check back soon!',
    'reading-replay': 'Hear it again.',
    'reading-next': 'Next.',
    'reading-skip': 'Skip this one.',
    'reading-yes-1': 'Yes, that is it!',
    'reading-yes-2': 'You got it!',
    'reading-yes-3': 'Great reading!',
    'reading-yes-4': 'Woo-hoo! You did it!',
    'reading-yes-5': 'Super star reading!',
    'reading-yes-6': 'High five! That is right!',
    'reading-yes-7': 'Amazing! You are so clever!',
    'reading-yes-8': 'Boom! You nailed it!',
    'reading-yes-9': 'Yippee! Spot on!',
    'reading-yes-10': 'Fantastic! Keep it up!',
    'reading-yes-11': 'Wow! Brilliant work!',
    'reading-yes-12': 'Hooray! You are a reading champ!',
    'reading-streak-3': 'Three in a row! You are on fire!',
    'reading-streak-5': 'Five in a row! Super reader!',
    'reading-streak-10': 'Ten in a row! You are a reading rocket!',
    'reading-yes-spell': 'Yes! You spelled it.',
    'reading-good-try': 'Good try. Here is the right one.',
    'reading-good-try-word': 'Good try. This word says',
    'reading-good-try-spell': 'Good try. Here is how to spell',
    'reading-explorer-intro': 'Meet a new sound. Listen for it in this word.',
    'reading-explorer-examples': 'Tap each word to hear it. Look for the new letters. Then tap the arrow.',
    'reading-explorer-grownup': 'Grown-ups: show how to make the sound with the mouth tip.',
    'reading-slider': 'Slide your finger along the arrow and say each sound. Or tap each letter, left to right.',
    'reading-slider-start-left': 'Start with the first sound, on the left.',
    'reading-slider-joined': 'Now say the sounds fast to read the word.',
    'reading-slider-pick': 'Which picture matches the word you read?',
    'reading-slider-read-it': 'Read the word. Then tap the tick.',
    'reading-self-check': 'Listen. Did you read it the same way?',
    'reading-self-yes': 'Well done for checking!',
    'reading-self-no': 'That is OK. Listen and look at each sound again.',
    'reading-builder': 'Listen to the word. Tap the letters to put each sound in a box.',
    'reading-builder-hint': 'Here is the next sound.',
    'reading-missing': 'Listen to the word. Which letter is missing?',
    'reading-oral-first': 'Which one starts with the same sound as',
    'reading-oral-last': 'Which one ends with the same sound as',
    'reading-oral-rhyme': 'Which one rhymes with',
    'reading-oral-same': 'Which one has the same sound as',
    'reading-oral-del-first-a': 'Say this word.',
    'reading-oral-del-first-b': 'Now take away the first sound. Which word is left?',
    'reading-oral-del-last-b': 'Now take away the last sound. Which word is left?',
    'reading-oral-count': 'Listen. Tap the drum once for each sound you hear. Then tap the tick.',
    'reading-oral-tap-choice': 'Tap each picture to listen. Pick one, then tap the tick.',
    'reading-oral-listen': 'Listen.',
    'reading-lab-this': 'This word says',
    'reading-lab-change': 'Change one sound to make',
    'reading-lab-how': 'Tap the letter to change, then tap a new letter.',
    'reading-lab-add': 'Tap a plus to add a letter, then tap the letter.',
    'reading-reveal': 'Read the sentence. Tap a word if you need help. Then tap the tick.',
    'reading-reveal-pick': 'Which picture matches the sentence?',
    'reading-reveal-answer': 'Choose the answer.',
    'reading-read-do': 'Read the sentence and do what it says.',
    'reading-tricky-intro': 'This is a heart word. Most of it sounds out, but the heart part is tricky, so we learn it by heart. It says',
    'reading-tricky-find': 'Find the word',
    'reading-tricky-build': 'Now build the word',
    'reading-alien-intro': 'Alien words! Aliens make up their own words. They are not real words, but you can still read them with your sounds.',
    'reading-alien-sort': 'Read the word. Is it a real word or an alien word?',
    'reading-alien-yes-real': 'Yes, that is a real word.',
    'reading-alien-yes-alien': 'Yes, that is a made-up alien word.',
    'reading-alien-was-real': 'That one is a real word.',
    'reading-alien-was-alien': 'That one is a made-up alien word.',
    'reading-transfer': 'Here is a brand new word. Read it. Then tap the tick.',
    'reading-transfer-hear': 'Listen and find this word.',
    'reading-meaning': 'What does it mean?',
    'reading-lesson-start': 'Here we go! Let’s read!',
    'reading-lesson-back': 'Welcome back! Let’s keep going.',
    'reading-step-review': 'First, some words you know.',
    'reading-step-warmup': 'Sound games for your ears. Listen closely.',
    'reading-step-teach': 'Time to learn something new.',
    'reading-step-blend': 'Now slide and read some words.',
    'reading-step-lab': 'Welcome to the word lab. Change one sound to make a new word.',
    'reading-step-spell': 'Now you are the speller.',
    'reading-step-text': 'Let’s read some sentences.',
    'reading-step-book': 'There is a little book that goes with this lesson.',
    'reading-step-check': 'Last part: brand new words and alien words.',
    'reading-step-retry': 'Let’s try a few of those again.',
    'reading-step-go': 'Tap Start when you are ready.',
    'reading-step-optional': 'You can skip this one if you like.',
    'reading-book-ready': 'You can read this book now, or later from My Books.',
    'reading-lesson-done': 'Hooray! You finished the lesson and won a new sticker! Tap the house to go home.',
    'reading-lesson-done-book': 'Hooray! You won a new sticker! Tap the book to read a story.',
    'reading-no-content': 'This lesson is still being made. You can play word games or read a book.',
    'reading-daily-intro': 'Here is today’s reading. It takes about five minutes.',
    'reading-daily-done': 'You are done for today! Great reading.',
    'reading-games-pick': 'Pick a word game.',
    'reading-games-done': 'Great playing! Play again or pick another game.',
    'reading-games-locked': 'Finish your first lesson to unlock word games.',
    'reading-sounds-pick': 'Tap a sound to explore it.',
    'reading-sounds-none': 'Start your first lesson to meet your first sounds.',
    'reading-books-shelf': 'Here are your books. Tap a book to read it. Books with a lock open after more lessons.',
    'reading-books-modes': 'How do you want to read? Tap the headphones and I read to you. Tap the hands and you read with me. Tap the star and you read by yourself. Tap the family and we take turns.',
    'reading-books-locked': 'This book is coming soon. Keep going with your lessons to open it.',
    'reading-books-with-me': 'You read. Tap a word if you need help. Hold a word, or use Sound it out, to see its sounds.',
    'reading-books-solo': 'You read it all by yourself. If you get stuck, tap Help.',
    'reading-books-together': 'Let\'s take turns. I read the story pages, and you read your pages.',
    'reading-books-your-turn': 'Your turn to read.',
    'reading-books-help-on': 'Tap a word to hear it.',
    'reading-books-sound-out': 'Tap a word to see its sounds.',
    'reading-books-words': 'Some words from the book.',
    'reading-books-questions': 'Let\'s think about the book.',
    'reading-books-try-again': 'Good try. Read the question again and have another go.',
    'reading-books-answer-was': 'Good try. Here is the answer.',
    'reading-books-right': 'Yes, that\'s right!',
    'reading-books-done': 'You finished the book. Great reading!'
  };

  // Titles the shell itself shows with a sound icon (dist/heading-audio.js) that no content names:
  // recorded as 'heading:<label>' clips. Scale checkpoint names are added from its data.
  var HEADINGS = [
    'What\'s new', 'Cutaways',                                   // home page, dist/whats-new.js
    'Scale Explorer', 'All the checkpoints, smallest to biggest' // dist/scale.js
  ];

  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function lines() { var out = {}; for (var k in LINES) if (own(LINES, k)) out[k] = LINES[k]; return out; }
  function headings() { return HEADINGS.slice(); }
  // {suffix: text} for the lines whose clip id starts with prefix ('reading-' -> {'hub': …}).
  function group(prefix) {
    var out = {};
    for (var k in LINES) if (own(LINES, k) && k.indexOf(prefix) === 0) out[k.slice(prefix.length)] = LINES[k];
    return out;
  }

  // Scale Explorer: one clip per checkpoint, from the checkpoints its data passes in.
  function scaleClip(c) { return 'scale-' + c.id; }
  function scaleSpeech(c) { return c.name + '. ' + c.say; }
  function scaleLines(checkpoints) {
    var out = {};
    (checkpoints || []).forEach(function (c) { out[scaleClip(c)] = scaleSpeech(c); });
    return out;
  }
  // Cutaways: the layer buttons' labels ('cutaway-<pilot>-layer-<layer>'). The intro, part and step
  // lines are CutawayCore.narration().
  function layerClip(pilot, l) { return 'cutaway-' + pilot.id + '-layer-' + l.id; }
  function cutawayLines(pilots) {
    var out = {};
    (pilots || []).forEach(function (p) {
      (p.layers || []).forEach(function (l) { out[layerClip(p, l)] = /[.!?]$/.test(l.label) ? l.label : l.label + '.'; });
    });
    return out;
  }

  // ---- playing (browser) ----
  // The recorded file for a track id, or null. indexes default to the release's narration maps.
  function maps() {
    return {
      supplemental: typeof atlasSupplementalNarration !== 'undefined' ? atlasSupplementalNarration : root.atlasSupplementalNarration,
      headings: typeof atlasHeadingNarration !== 'undefined' ? atlasHeadingNarration : root.atlasHeadingNarration,
      sections: typeof atlasSectionNarration !== 'undefined' ? atlasSectionNarration : root.atlasSectionNarration
    };
  }
  var clipName = /^[a-z0-9][a-z0-9._-]*\.mp3$/;
  function fileFor(track, indexes) {
    var m = indexes || maps(), id = String(track || ''), map = m.supplemental, key = id;
    if (id.indexOf('heading:') === 0) { map = m.headings; key = id.slice(8); }
    else if (id.indexOf('section:') === 0) { map = m.sections; key = id.slice(8); }
    var file = own(map, key) ? map[key] : null;
    return typeof file === 'string' && clipName.test(file) ? 'audio/' + file : null;
  }
  function has(track) { return !!fileFor(track); }
  function missing(track) {
    if (root.console) root.console.error('Wonder Atlas: no recorded narration for ' + track);
  }

  var queue = [], token = 0, current = '', expected = '', finish = null, bound = null;
  function player() { return root.document ? root.document.getElementById('narrator') : null; }
  function next(mine) {
    if (mine !== token) return;
    var track = queue.shift();
    if (!track) { current = ''; var then = finish; finish = null; if (then) then(); return; }
    var file = fileFor(track);
    if (!file) { missing(track); next(mine); return; }
    current = track;
    var audio = player();
    if (!audio) { next(mine); return; }
    if (bound !== audio) {
      bound = audio;
      // Only the end of our own clip moves the list on, not another feature's audio on the same player.
      audio.addEventListener('ended', function () { if (current && audio.src === expected) next(token); });
    }
    var started;
    try {
      // The atlas player (playTrack in index.html) keeps the page's own audio state in step.
      if (typeof root.playTrack === 'function') started = root.playTrack(track, true, true);
      else { audio.pause(); audio.src = file; started = audio.play(); }
    } catch (e) { started = null; }
    expected = audio.src;
    // Warm the next clip while this one plays, so a spoken line runs on without a gap.
    var upcoming = queue.length ? fileFor(queue[0]) : null;
    if (upcoming && root.Audio) { try { var warm = new root.Audio(); warm.preload = 'auto'; warm.src = upcoming; } catch (e) { /* the clip simply loads when its turn comes */ } }
    if (started && started.then) {
      started.then(function (ok) { if (ok === false && mine === token && current === track) next(mine); }, function (error) {
        var name = error && error.name;
        if (mine !== token) return;
        if (name !== 'AbortError' && name !== 'NotAllowedError' && root.console) root.console.error('Wonder Atlas: narration ' + track + ' did not play');
        // A blocked autoplay stops the list; the speaker buttons play it again with a tap.
        if (name === 'NotAllowedError') { queue = []; current = ''; finish = null; } else next(mine);
      });
    }
  }
  // Plays tracks one after another (missing ones are reported and skipped); a newer play() or stop()
  // replaces the list. then() runs after the last one ends.
  function play(tracks, then) {
    token++;
    queue = (Array.isArray(tracks) ? tracks : [tracks]).filter(Boolean);
    current = ''; finish = then || null;
    next(token);
  }
  function stop() {
    var was = current;
    token++; queue = []; current = ''; finish = null;
    var audio = player();
    if (was && audio && !audio.paused) audio.pause();
  }
  function playing() { return current; }

  // Explanation mode: each page always says its title, and explains itself on visits 1, 2, 4, 8, 16, …
  // (exponential back-off), so a new child hears how it works and a regular is not told again every time.
  var VISITS_KEY = 'wonder-atlas-explained-v1', memoryVisits = {};
  function explainDue(n) { return n >= 1 && n <= 0x40000000 && n === Math.floor(n) && (n & (n - 1)) === 0; }
  function visit(page) {
    var all = memoryVisits;
    try { all = JSON.parse(root.localStorage.getItem(VISITS_KEY)) || {}; } catch (e) { all = memoryVisits; }
    var n = (own(all, page) && all[page] > 0 ? Math.floor(all[page]) : 0) + 1;
    all[page] = n; memoryVisits = all;
    try { root.localStorage.setItem(VISITS_KEY, JSON.stringify(all)); } catch (e) {}
    return n;
  }
  // Counts one visit to page; plays its title tracks, then its explanation tracks when the visit is due.
  function opening(page, titleTracks, explainTracks) {
    var tracks = (titleTracks || []).concat(explainDue(visit(page)) ? explainTracks || [] : []).filter(Boolean);
    if (tracks.length) play(tracks);
  }

  var api = { LINES: LINES, lines: lines, headings: headings, group: group, scaleClip: scaleClip, scaleSpeech: scaleSpeech, scaleLines: scaleLines,
    layerClip: layerClip, cutawayLines: cutawayLines, fileFor: fileFor, has: has, explainDue: explainDue, opening: opening, play: play, stop: stop, playing: playing };
  root.FeatureVoice = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
