(function exposeTransitions(root, factory) {
  const engine = factory(typeof module !== "undefined" && module.exports
    ? require("./practice-engine.js") : root.GuitarPracticeEngine);
  if (typeof module !== "undefined" && module.exports) module.exports = engine;
  else root.GuitarTransitionsEngine = engine;
}(typeof globalThis !== "undefined" ? globalThis : this, function buildTransitions(practice) {
  "use strict";
  const key = (note) => `${note.string}:${note.fret}`;
  const inHand = (note, base) => note.fret === 0 || (note.fret >= base && note.fret <= base + 3);

  function pair(ctx, position = 1) {
    if (!Number.isInteger(position) || position < 1 || position > 4) throw new RangeError("Choose a neighboring pair from P1–P2 through P4–P5.");
    const left = ctx.data.positionFamilies[position - 1];
    const right = ctx.data.positionFamilies[position];
    const source = practice.region(ctx, position);
    const target = practice.region(ctx, position + 1);
    const sourceKeys = new Set(source.map(key));
    const targetKeys = new Set(target.map(key));
    const notes = [...new Map([...source, ...target].map((note) => [key(note), {
      ...note, inSource: sourceKeys.has(key(note)), inTarget: targetKeys.has(key(note))
    }])).values()];
    return { left, right, source, target, notes, sourceKeys, targetKeys };
  }

  // Short ascending phrases, with a single explicit slide and one-fret-per-finger
  // hand positions before and after it. Routes stay inside the actual CAGED sets.
  function crossings(ctx, position = 1, vocabulary = "pentatonic") {
    const map = pair(ctx, position);
    const allowed = (note) => vocabulary === "full" || note.core;
    const source = map.source.filter(allowed);
    const target = map.target.filter(allowed);
    const candidates = [];
    for (const a of source) for (const b of target) {
      const distance = b.fret - a.fret;
      if (a.string !== b.string || a.fret === 0 || distance < 1 || distance > 4) continue;
      for (const finger of [3, 2, 1, 4]) {
        const beforeBase = a.fret - finger + 1;
        const afterBase = b.fret - finger + 1;
        if (beforeBase < 1) continue;
        const before = source.filter((n) => inHand(n, beforeBase) && n.midi < a.midi && n.string >= a.string && n.string <= a.string + 2);
        const after = target.filter((n) => inHand(n, afterBase) && n.midi > b.midi && n.string <= b.string && n.string >= b.string - 2);
        // Build backwards to the slide and forwards to a root, capped at 7 notes.
        const starts = [];
        function prepend(path) {
          if (path.length >= 2 && !map.targetKeys.has(key(path[0]))) starts.push(path);
          if (path.length === 3) return;
          for (const note of before) {
            const next = path[0];
            if (note.midi < next.midi && next.midi - note.midi <= 5 && note.string >= next.string && note.string - next.string <= 1) prepend([note, ...path]);
          }
        }
        const endings = [];
        function append(path) {
          const last = path.at(-1);
          if (path.length >= 2 && last.root) { endings.push(path); return; }
          if (path.length === 4) return;
          for (const note of after) {
            if (note.midi > last.midi && note.midi - last.midi <= 5 && note.string <= last.string && last.string - note.string <= 1) append([...path, note]);
          }
        }
        prepend([a]); append([b]);
        for (const start of starts) for (const end of endings) {
          const route = [...start, ...end];
          const strings = [...new Set(route.map((n) => n.string))];
          if (strings.length < 2 || strings.length > 3 || !end.some((n) => !map.sourceKeys.has(key(n)))) continue;
          const slideIndex = start.length;
          const notes = route.map((n, i) => ({ ...n, finger: n.fret === 0 ? 0 : n.fret - (i < slideIndex ? beforeBase : afterBase) + 1, phase: i < slideIndex ? "source" : "target" }));
          const colorCount = notes.filter((n) => !n.core).length;
          const score = Math.abs(notes.length - 5) * 4 + (strings.length - 2) * 3
            + Math.abs(finger - 3) + Math.abs(a.string - 3) * .5
            + (vocabulary === "full" && !colorCount ? 6 : 0) + notes.filter((n) => n.fret === 0).length * 2;
          candidates.push({ notes, slideIndex, beforeBase, afterBase, strings, score, signature: notes.map(key).join(",") });
        }
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.signature.localeCompare(b.signature));
    const unique = [...new Map(candidates.slice().reverse().map((route) => [route.signature, route])).values()].sort((a, b) => a.score - b.score || a.signature.localeCompare(b.signature));
    const selected = [];
    while (selected.length < 3 && unique.length) {
      // Prefer a different string corridor for each crossing, then different notes.
      unique.sort((a, b) => diversityScore(a) - diversityScore(b));
      selected.push(unique.shift());
    }
    function diversityScore(route) {
      return route.score + selected.reduce((sum, chosen) => sum
        + (chosen.strings.join() === route.strings.join() ? 20 : 0)
        + (chosen.notes[chosen.slideIndex].string === route.notes[route.slideIndex].string ? 5 : 0), 0);
    }
    if (selected.length !== 3) throw new Error(`Could not build three playable crossings for ${ctx.selectedMode.tonic} ${ctx.selectedMode.name}, P${position}.`);
    return selected.map((route, index) => ({ ...route, id: index + 1, from: position, to: position + 1 }));
  }

  function orient(route, reverse = false) {
    if (!reverse) return { ...route, notes: route.notes.map((note) => ({ ...note })) };
    return { ...route, from: route.to, to: route.from, beforeBase: route.afterBase, afterBase: route.beforeBase,
      slideIndex: route.notes.length - route.slideIndex,
      notes: route.notes.slice().reverse().map((note) => ({ ...note, phase: note.phase === "source" ? "target" : "source" })) };
  }

  function readSettings(search = "") {
    const params = new URLSearchParams(search);
    const integer = (name, fallback, min, max) => {
      const value = params.get(name);
      const n = value === null || value.trim() === "" ? NaN : Number(value);
      return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
    };
    return {
      tonic: integer("tonic", 7, 0, 11), mode: practice.data.modes.some((m) => m.key === params.get("mode")) ? params.get("mode") : "ionian",
      pair: integer("pair", 1, 1, 4), route: integer("route", 1, 1, 3), reverse: params.get("direction") === "down",
      vocabulary: params.get("notes") === "full" ? "full" : "pentatonic",
      labels: params.get("labels") === "degrees" ? "degrees" : "names"
    };
  }
  function query(settings) {
    return new URLSearchParams({ tonic: settings.tonic, mode: settings.mode, pair: settings.pair,
      route: settings.route, direction: settings.reverse ? "down" : "up", notes: settings.vocabulary, labels: settings.labels }).toString();
  }
  return { pair, crossings, orient, readSettings, query, key };
}));
