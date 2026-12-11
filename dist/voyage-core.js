/* Voyage tab: pure eligibility helpers. No DOM. Plain ES5 for Safari 15.
   A rule has optional minAgeYears, maxAgeYears (inclusive) and minHeightCm. A rule with none of
   them is "open". Rules marked unconfirmed never say yes: they say "check", because the sources
   disagree or the resort has not published a number. */
(function (global) {
  'use strict';
  var CM_PER_INCH = 2.54;

  function inchesToCm(inches) { return inches * CM_PER_INCH; }
  function cmToInches(cm) { return cm / CM_PER_INCH; }
  function fmtInches(inches) { return (Math.round(inches * 10) / 10).toString(); }

  // status: 'yes' (meets every stated rule), 'no' (misses one), 'check' (a rule is unconfirmed).
  // reasons: short plain sentences a parent can read out.
  function evaluate(rule, ageYears, heightInches) {
    var reasons = [];
    var age = Number(ageYears), inches = Number(heightInches);
    if (!isFinite(age) || age < 0 || !isFinite(inches) || inches <= 0) {
      return { status: 'check', reasons: ['Enter an age and a height to check.'] };
    }
    var cm = inchesToCm(inches);
    var no = false;
    if (rule.minAgeYears != null && age < rule.minAgeYears) {
      no = true; reasons.push('Needs age ' + rule.minAgeYears + '+ (age ' + age + ').');
    }
    if (rule.maxAgeYears != null && age > rule.maxAgeYears) {
      no = true; reasons.push('Made for ages up to ' + rule.maxAgeYears + ' (age ' + age + ').');
    }
    if (rule.minHeightCm != null && cm + 1e-9 < rule.minHeightCm) {
      no = true;
      reasons.push('Needs ' + fmtInches(cmToInches(rule.minHeightCm)) + ' in (' + rule.minHeightCm + ' cm); ' +
        fmtInches(inches) + ' in is ' + fmtInches(cmToInches(rule.minHeightCm) - inches) + ' in short.');
    }
    if (no) return { status: 'no', reasons: reasons };
    if (rule.unconfirmed) {
      return { status: 'check', reasons: [rule.unconfirmed] };
    }
    if (rule.minAgeYears != null) reasons.push('Age ' + age + ' meets the ' + rule.minAgeYears + '+ rule.');
    if (rule.minHeightCm != null) reasons.push(fmtInches(inches) + ' in meets the ' + fmtInches(cmToInches(rule.minHeightCm)) + ' in rule.');
    if (!reasons.length) reasons.push('No age or height rule listed.');
    return { status: 'yes', reasons: reasons };
  }

  // How tall a child must grow to unlock a rule, in inches (0 when no height rule).
  function inchesToGrow(rule, heightInches) {
    if (rule.minHeightCm == null) return 0;
    return Math.max(0, cmToInches(rule.minHeightCm) - Number(heightInches));
  }

  function summarize(items, ageYears, heightInches) {
    var counts = { yes: 0, no: 0, check: 0 };
    items.forEach(function (item) { counts[evaluate(item.rule, ageYears, heightInches).status]++; });
    return counts;
  }

  global.VoyageCore = { CM_PER_INCH: CM_PER_INCH, inchesToCm: inchesToCm, cmToInches: cmToInches,
    evaluate: evaluate, inchesToGrow: inchesToGrow, summarize: summarize };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.VoyageCore;
})(typeof window !== 'undefined' ? window : globalThis);
