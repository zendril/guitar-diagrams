"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const practice = require("../src/practice-engine.js");
const engine = require("../src/transitions-engine.js");
const renderer = require("../src/transitions-render.js");
const original = JSON.stringify(practice.data);
let routeCount = 0;

for (let tonic = 0; tonic < 12; tonic++) for (const mode of practice.data.modes) {
  const ctx = practice.context(tonic, mode.key);
  for (let position = 1; position <= 4; position++) for (const vocabulary of ["pentatonic", "full"]) {
    const map = engine.pair(ctx, position);
    const routes = engine.crossings(ctx, position, vocabulary);
    assert.equal(routes.length, 3);
    assert.equal(new Set(routes.map((r) => r.signature)).size, 3, "The three crossings must be different phrases");
    for (const forward of routes) {
      assert(forward.notes.at(-1).root, "Outbound phrases resolve to the selected modal tonic");
      assert(!map.targetKeys.has(engine.key(forward.notes[0])), "The route must start inside the first region, before the overlap");
      assert(forward.notes.slice(forward.slideIndex).some((n) => !map.sourceKeys.has(engine.key(n))), "The route must actually leave the starting box");
      assert.equal(new Set(forward.notes.map(engine.key)).size, forward.notes.length);
      assert(forward.notes.length >= 4 && forward.notes.length <= 7, "A phrase fits two bars, with room to hold the landing");
      assert(forward.strings.length >= 2 && forward.strings.length <= 3, "Every phrase changes strings as well as position");
      for (const reverse of [false, true]) {
        const route = engine.orient(forward, reverse);
        const before = route.notes[route.slideIndex - 1], after = route.notes[route.slideIndex];
        assert.equal(before.string, after.string, "Slides stay on the same string");
        assert.equal(before.finger, after.finger, "Slides retain the same finger");
        assert(before.fret > 0 && after.fret > 0, "Open strings cannot serve as slide endpoints");
        assert(Math.abs(before.fret - after.fret) >= 1 && Math.abs(before.fret - after.fret) <= 4);
        assert.equal(after.fret > before.fret, !reverse);
        route.notes.forEach((note, i) => {
          assert(note.fret >= 0 && note.fret <= 24);
          assert.equal(note.midi % 12, note.pc);
          assert(ctx.data.parentScale.pitchClasses.includes(note.pc));
          if (vocabulary === "pentatonic") assert(note.core);
          const beforeSlide = i < route.slideIndex;
          const region = reverse ? (beforeSlide ? map.targetKeys : map.sourceKeys) : (beforeSlide ? map.sourceKeys : map.targetKeys);
          assert(region.has(engine.key(note)), "Each phase stays in its assigned region");
          assert(Number.isInteger(note.finger) && note.finger >= 0 && note.finger <= 4);
          if (note.fret === 0) assert.equal(note.finger, 0);
          else {
            assert(note.finger > 0);
            assert.equal(note.fret - note.finger + 1, beforeSlide ? route.beforeBase : route.afterBase, "Each side of the slide uses a consistent hand position");
          }
          if (i) {
            const previous = route.notes[i - 1];
            assert.equal(note.midi > previous.midi, !reverse, "Reversing a phrase reverses its pitch contour");
            assert(Math.abs(note.string - previous.string) <= 1, "Crossings use neighboring strings");
          }
        });
        const markup = renderer.board(ctx, map, route, { vocabulary });
        assert.equal((markup.match(/class="order-disc"/g) || []).length, route.notes.length);
        assert.equal((markup.match(/class="region-outline"/g) || []).length, 2);
        const hidden = renderer.board(ctx, map, route, { vocabulary, hidden: true });
        assert(!hidden.includes('class="order-disc"') && !hidden.includes('class="route-path ') && !hidden.includes('class="active-ring"'), "Hiding must remove all route hints from the SVG");
        assert(hidden.includes('class="root-ring"'), "Tonic targets remain visible for improvising");
        assert(renderer.tab(route).includes(reverse ? "\\" : "/"), "TAB must indicate slide direction");
        routeCount++;
      }
    }
  }
}
const example = engine.crossings(practice.context(7, "ionian"), 1)[0];
assert.deepEqual(example.notes.map((n) => [n.string, n.fret, n.name, n.finger]), [[3, 2, "A", 1], [3, 4, "B", 3], [3, 7, "D", 3], [2, 5, "E", 1], [2, 8, "G", 4]], "Keep the proposed G-major connector as the first example");
assert.deepEqual(engine.orient(engine.orient(example, true), true).notes.map((n) => [n.string, n.fret, n.finger]), example.notes.map((n) => [n.string, n.fret, n.finger]));
assert.equal(JSON.stringify(practice.data), original, "Transitions must not modify the shared diagram geometry");
const defaults = engine.readSettings();
assert.deepEqual(engine.readSettings("?tonic=-1&mode=unknown&pair=99&route=0&notes=no&labels=bad"), defaults);
assert.equal(engine.readSettings("?tonic=").tonic, 7);
const selected = engine.readSettings("?tonic=9&mode=dorian&pair=4&route=3&notes=full&direction=down&labels=degrees");
assert.deepEqual(engine.readSettings(`?${engine.query(selected)}`), selected, "Shared URLs preserve the exact musical selection");
assert.throws(() => engine.pair(practice.context(), 5), RangeError);
const practiceSource = fs.readFileSync(path.join(__dirname, "../src/practice.js"), "utf8");
assert(practiceSource.includes('state.tonic}&mode=${state.mode}'), "Practice links must carry both tonic and mode");
console.log(`Verified ${routeCount} forward/return phrases across all roots, modes, pairs and palettes, including fingering, slides, overlap, hidden routes and URL settings.`);
