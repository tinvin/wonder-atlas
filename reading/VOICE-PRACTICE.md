# Oral reading recognition: feasibility (milestone `reading-voice-practice`)

**Recommendation: defer.** Learn to Read keeps the parent check ("grown-up observed", evidence mode `parent`)
as the only way spoken reading counts. No microphone code ships. This page explains why, and lists the conditions
that would let the work go ahead.

Researched December 2026 from public sources (listed at the end). Nothing here was tested on a physical iPad Air 2.
The device facts come from Apple and WebKit documentation, developer reports and published research.

## What the milestone requires

- The child (through a grown-up) opts in explicitly, and a microphone indicator is visible while listening.
- By default, no child voice is uploaded or kept. Core lessons never need the microphone.
- Unreliable recognition never counts as a failure or as mastery evidence. Accent and child-pronunciation variation are evaluated.
- If privacy, accuracy or device compatibility cannot be met, the feature stays deferred and parent assessment stays.

## Option 1: Web Speech API (`webkitSpeechRecognition`) in Safari 15 on iPadOS 15

- **Availability.** Safari 14.1 / iOS 14.5 added prefixed speech recognition, "powered by the same speech engine as
  Siri", and it works only when Siri is enabled in Settings (WebKit blog). Can I use rates iOS Safari 14.5–17.x as
  *partial* support. Grammars (`SpeechGrammarList`) are not supported, so the recognizer cannot be limited to the
  expected words.
- **Home Screen web app.** Reports say the API is not available in web apps added to the Home Screen or in
  SFSafariViewController/WKWebView embedders (WebKit bug 225298; secondary compatibility notes). The Atlas is
  installed as a Home Screen PWA on the family iPad, so the feature might not appear at all where it is used.
- **Reliability on iOS 15.** Developers report that on iPhone and iPad with iOS 15 the microphone does not stop and no
  result arrives (Apple Developer Forums 699881), along with other Web Speech bugs in iOS 15.1 (thread 694847).
- **Where the audio goes.** Apple's Siri and Dictation privacy notice says Settings shows whether speech is handled
  on the device. If it is not, Apple's servers process it. In iOS 15, on-device Siri speech recognition needs an
  A12 Bionic or newer chip (MacRumors iOS 15 Siri guide). The iPad Air 2 has an A8X, so **recognition on the target
  device sends the child's voice to Apple**. Apple does not keep the audio by default, but it is still uploaded.
  This breaks the "no uploading of child voice by default" criterion. The web page also cannot check or force
  on-device processing: native apps have `requiresOnDeviceRecognition`, the Web API has nothing similar.
- **Permission prompts.** Safari asks for microphone and speech recognition permission per site. The text is set by
  the system, and the page cannot explain to a child what happens to the audio.
- **Accuracy for children.** General-purpose recognizers are built and tuned on adult speech. Published studies find
  word error rates around 40% on children's read speech (CSLU Kids), and up to 84% for off-the-shelf systems in a
  classroom. Errors are worst for kindergarten-age children and improve steeply until about 4th grade. That is the
  opposite of what this section needs: our readers are 4–8. A recognizer with a language model also "corrects" a
  misread decodable word into a real word ("sip" becomes "ship"), which hides exactly the errors a phonics check
  needs to see. Accent variation adds more errors, and none of this is published for Apple's engine specifically.

**Verdict:** not acceptable. The audio is uploaded on the target device, availability in the installed PWA is
doubtful, it is unreliable on iOS 15, and accuracy is unproven for 4–8 year olds.

## Option 2: on-device recognition in WebAssembly

| Engine | Download | Notes for an A8X iPad Air 2 (2 GB RAM, Safari 15) |
|---|---|---|
| whisper.cpp `tiny.en` (WASM) | 75 MB (31 MB quantized Q5_1) | Needs WASM SIMD. Safari 15 has no WASM threads without cross-origin isolation headers. The project quotes 2–3× real time on a *modern desktop* CPU, so an A8X running single-threaded would likely be slower than real time (estimate, not measured). Whisper also tends to output fluent real words, which hides decoding errors. |
| Vosk `small-en-us` (vosk-browser) | about 40 MB model + about 6 MB library | Kaldi-based. It can be limited to a word list (grammar), which suits "did the child say *sat*?". It is trained on adult speech, with no published child accuracy. Memory and CPU on an A8X are untested. |

Both would add 40–80 MB to the offline cache. That competes with the reading audio priority, and the model files
need their own license review. Neither has published accuracy for 4–8 year olds reading decodable words. Neither
can tell /a/ from /e/ in "pat" vs "pet" reliably enough to mark a phonics error. Both would need our own pilot to
measure accuracy.

## Recommendation and the conditions to proceed

Keep the feature **deferred**. The parent check stays the only spoken-reading evidence. The child reads aloud to a
grown-up, and the grown-up marks it (`mode: 'parent'`). That needs no microphone, uploads nothing, and works offline.

Reopen the work only when all of these hold:

1. **Private by design.** Recognition runs entirely on the device. Nothing is uploaded, which can be checked with
   the network blocked. Audio is not kept after scoring. Opt-in happens through a grown-up gate, and a visible
   "listening" indicator plus a stop button are always on screen.
2. **Target device.** On a physical iPad Air 2 (iPadOS 15, Home Screen PWA), listening to one word or sentence
   takes under 2 s, does not overheat or drain the battery noticeably, adds 50 MB or less to the cache, and leaves
   lesson audio and the offline shell working.
3. **Measured accuracy.** A pilot compares recognizer verdicts with a trained adult's judgments. Each sample needs
   consent from the parent or guardian, is recorded locally, and is deleted after scoring. The pilot covers at
   least 30 children aged 4–8 with a range of accents and speech development. The bar: false "wrong" verdicts
   under 5% on correctly read words, and real decoding errors caught more than 80% of the time. Results are
   reported by age and accent group.
4. **Safe use of results.** Even then, recognition only suggests feedback ("Let's listen together"). It never
   records `correct: false`, never counts toward mastery, and the parent check stays the source of truth. Every
   task keeps a no-microphone path.

## Sources

- WebKit, New WebKit Features in Safari 14.1: https://webkit.org/blog/11648/new-webkit-features-in-safari-14-1/
- Can I use, Speech Recognition API: https://caniuse.com/speech-recognition
- Apple Developer Forums, iPad and iOS 15 webkitSpeechRecognition not working: https://developer.apple.com/forums/thread/699881
- Apple Developer Forums, Web Speech API bugs in iOS 15.1 and macOS Monterey: https://developer.apple.com/forums/thread/694847
- WebKit bug 225298, Speech recognition service is not available: https://bugs.webkit.org/show_bug.cgi?id=225298
- Apple, Ask Siri, Dictation and Privacy: https://www.apple.com/legal/privacy/data/en/ask-siri-dictation/
- MacRumors, iOS 15 Siri guide (on-device recognition needs A12 Bionic or later): https://www.macrumors.com/guide/ios-15-siri
- Engadget, Apple moves Siri's speech recognition offline: https://www.engadget.com/ios-15-siri-on-device-app-privacy-181525551.html
- End-to-End Neural Systems for Automatic Children Speech Recognition (CSLU Kids WER about 40%): https://arxiv.org/pdf/2102.09918
- Causal Analysis of ASR Errors for Children: https://arxiv.org/html/2502.08587v1
- Off-the-shelf ASR in classroom settings (84% error rate), NSF PAR: https://par.nsf.gov/biblio/10099068
- Improving Child Speech Recognition and Reading Mistake Detection by Using Prompts: https://arxiv.org/pdf/2506.11079
- whisper.cpp WASM example (model sizes, SIMD, speed): https://github.com/ggerganov/whisper.cpp/tree/master/examples/whisper.wasm
- Vosk models (small English model, 40 MB): https://alphacephei.com/vosk/models
- vosk-browser: https://github.com/ccoreilly/vosk-browser
