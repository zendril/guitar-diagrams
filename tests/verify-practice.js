"use strict";

const assert = require("node:assert/strict");
const engine = require("../src/practice-engine.js");
const data = require("../src/diagram-data.js");
const original = JSON.stringify(data);
const formulas = {
  ionian: ["1", "2", "3", "4", "5", "6", "7"],
  dorian: ["1", "2", "b3", "4", "5", "6", "b7"],
  phrygian: ["1", "b2", "b3", "4", "5", "b6", "b7"],
  lydian: ["1", "2", "3", "#4", "5", "6", "7"],
  mixolydian: ["1", "2", "3", "4", "5", "6", "b7"],
  aeolian: ["1", "2", "b3", "4", "5", "b6", "b7"],
  locrian: ["1", "b2", "b3", "4", "b5", "b6", "b7"]
};
const majorOffsets = [0, 2, 4, 5, 7, 9, 11];
const fretKey = (n) => `${n.string}:${n.fret}`;
const sorted = (values) => [...values].sort((a, b) => a - b);

assert.equal(engine.drills.length, 10);
assert.equal(engine.drills.reduce((minutes, d) => minutes + d.minutes, 0), 25);
assert.equal(new Set(engine.drills.map((d) => d.id)).size, 10);
for (let group = 0; group < 5; group++) assert.equal(engine.drills.filter((d) => d.group === group).length, 2);

for (let tonic = 0; tonic < 12; tonic++) {
  for (const [key, expectedFormula] of Object.entries(formulas)) {
    const ctx = engine.context(tonic, key);
    const mode = ctx.selectedMode;
    const expectedScale = expectedFormula.map((degree, i) => (tonic + majorOffsets[i] + (degree.startsWith("b") ? -1 : degree.startsWith("#") ? 1 : 0) + 12) % 12);
    assert.deepEqual(mode.tones.map((t) => t.degree), expectedFormula);
    assert.deepEqual(engine.modeChanges(mode), expectedFormula.filter((degree) => /^[b#]/.test(degree)));
    for (let position = 1; position <= 5; position++) {
      const notes = engine.region(ctx, position);
      assert.deepEqual(sorted(new Set(notes.map((n) => n.pc))), sorted(expectedScale));
      assert(notes.every((n) => n.fret >= 0 && n.fret <= 24));
      assert(notes.every((n) => n.midi % 12 === n.pc));
      assert.equal(new Set(notes.filter((n) => n.core).map((n) => n.pc)).size, 5);
      const noteKeys = new Set(notes.map(fretKey));
      const phrase = engine.phrase(ctx, position);
      assert(phrase.every((n) => n.core && noteKeys.has(fretKey(n))), "Every phrase note stays in the selected pentatonic region");
      assert.deepEqual(phrase.map((n) => n.midi - phrase[2].midi), [mode.tones[4].semitones, mode.tones[2].semitones, 0, mode.tones[2].semitones], "The phrase preserves its intervals and contour in every position");
    }
    for (let from = 1; from <= 3; from++) {
      const [a, b] = engine.jumpTargets(ctx, from, from + 2);
      assert(a.root && b.root);
      assert.notEqual(fretKey(a), fretKey(b), "Skipping a position must actually change physical location");
      assert(engine.region(ctx, from).some((n) => fretKey(n) === fretKey(a)));
      assert(engine.region(ctx, from + 2).some((n) => fretKey(n) === fretKey(b)));
    }
    for (let string = 1; string <= 6; string++) {
      const route = engine.stringRoute(ctx, string);
      assert(route.every((n, i) => n.string === string && expectedScale.includes(n.pc) && (!i || n.fret > route[i - 1].fret)));
      assert.deepEqual(sorted(new Set(route.flatMap((n) => n.positions))), [1, 2, 3, 4, 5], "Horizontal route must connect every region");
      const parallel = engine.modeRoute(ctx, string);
      assert.deepEqual(parallel.slice(0, 7).map((n) => n.pc), expectedScale);
      assert.equal(parallel.at(-1).midi - parallel[0].midi, 12);
      assert.equal(parallel[0].pc, tonic);
      assert(parallel.every((n) => n.fret >= 0 && n.fret <= 24));
    }
    for (const pool of ["scale", "natural", "all"]) {
      for (const reverse of [false, true]) {
        const deck = engine.quizDeck(ctx, pool, reverse);
        assert.equal(deck.length, 6 * (pool === "all" ? 12 : 7));
        assert.equal(new Set(deck.map((n) => `${n.string}:${n.pc}`)).size, deck.length);
        for (const q of deck) {
          const open = data.strings[q.string - 1].openPitchClass;
          assert.equal((open + q.fret) % 12, q.pc);
          assert.equal(q.midi % 12, q.pc);
          assert(q.answers.every((fret) => (open + fret) % 12 === q.pc));
          assert.deepEqual(q.answers, q.pc === open ? [0, 12] : [(q.pc - open + 12) % 12]);
          if (pool === "natural") assert([0, 2, 4, 5, 7, 9, 11].includes(q.pc));
          if (pool === "scale") assert(expectedScale.includes(q.pc));
        }
      }
    }
  }
}

const sample = [1, 2, 3, 4, 5];
assert.deepEqual(engine.sequence(sample), [1, 2, 3, 2, 3, 4, 3, 4, 5]);
assert.deepEqual(sorted(engine.shuffled(sample, () => .2)), sample);
assert.deepEqual(sample, [1, 2, 3, 4, 5], "Shuffling must not alter the source data");
assert.equal(JSON.stringify(data), original, "Practice must not mutate shared diagram data");
assert.deepEqual(engine.modeChanges(engine.context(2, "dorian").selectedMode), ["b3", "b7"]);
assert.equal(engine.context(7, "ionian").data.pitchClassNames[6], "F♯", "Unaltered Ionian degrees do not imply an accidental-free key");
console.log("Verified practice formulas, quiz answers, five-region routes, tonic jumps, and pentatonic phrases across all 84 root/mode combinations.");
