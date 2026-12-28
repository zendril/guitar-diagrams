(function exposePracticeEngine(root, factory) {
  const engine = typeof module !== "undefined" && module.exports
    ? factory(require("./diagram-data.js"), require("./render.js"))
    : factory(root.GuitarDiagramData, root.GuitarDiagramRenderer);
  if (typeof module !== "undefined" && module.exports) module.exports = engine;
  else root.GuitarPracticeEngine = engine;
}(typeof globalThis !== "undefined" ? globalThis : this, function buildPracticeEngine(data, renderer) {
  "use strict";

  const openMidi = [64, 59, 55, 50, 45, 40];
  const chromaticNames = ["C", "C♯ / D♭", "D", "D♯ / E♭", "E", "F", "F♯ / G♭", "G", "G♯ / A♭", "A", "A♯ / B♭", "B"];
  const groups = ["Know the notes", "Connect the neck", "See the pentatonic", "Build finger control", "Remember the modes"];
  const drills = [
    {
      id: "find-note", group: 0, title: "Find the note", minutes: 3,
      purpose: "Turn a note name into a location without counting up from the nut.",
      steps: ["Say the target note aloud, then play it on the named string before looking at an answer.", "Enter its fret from 0–12. If the note is the open string, either 0 or 12 counts.", "After checking, find that same note on the other five strings. Then take a new prompt."],
      goal: "Get 10 first-try answers right, aiming for about three seconds each. Revisit the notes you hesitated on.",
      variation: "Begin with natural notes. Move to all 12 notes, then find each target above fret 12 by adding 12 to a known location. Say the note, not just the fret number."
    },
    {
      id: "name-note", group: 0, title: "Name the fret", minutes: 2,
      purpose: "Build the reverse connection: see a location and immediately know its note.",
      steps: ["Place a finger at the prompted string and fret, and play the note.", "Say its name aloud, then choose your answer. Enharmonic names share one answer button.", "After checking, find a second location for that note on a different string."],
      goal: "Name 10 notes correctly on your first attempt. Learn the location that caused a pause before moving on.",
      variation: "Close your eyes after placing the finger. Name the note and its interval from your chosen tonic. Try the same exercise in frets 12–24."
    },
    {
      id: "string-road", group: 1, title: "One-string road", minutes: 3,
      purpose: "Travel through all five regions along one string, without restarting a box.",
      steps: ["Play the route from left to right, one note per click. Say each note name; shift the whole hand for large moves.", "Return along exactly the same route, keeping the pulse through every position change.", "Make a four-note phrase that crosses a region boundary. Repeat it on a second string."],
      goal: "Go up and back three times without a pause at a position boundary. Finish a short phrase on the tonic.",
      variation: "Play two notes per click. On the way back, skip every other scale note. Alternate a horizontal phrase with a short phrase across two strings."
    },
    {
      id: "position-jump", group: 1, title: "Skip a box", minutes: 2,
      purpose: "Recall a distant tonic directly, instead of playing through the intervening position.",
      steps: ["Locate both tonic targets before playing. Sound the first on beat 1, release, then land on the second on beat 3.", "Alternate the targets for four bars. Move during the rests; the next note must arrive on time.", "At each landing, add a three-note phrase from that region and resolve to the tonic. Then reverse the trip."],
      goal: "Make four accurate return trips, then try the next pair. Hear the same tonic even when the octave changes.",
      variation: "Reduce the travel time to one beat. Call out a random destination P1–P5 and land there directly. Then target a third or fifth instead of a root."
    },
    {
      id: "pent-recall", group: 2, title: "Strip back the shape", minutes: 3,
      purpose: "Find the five-note core inside each familiar seven-note region.",
      steps: ["Choose a position. Find its roots, then play only the filled pentatonic notes from low string to high and back.", "Say each interval as you play. Hide the map, repeat from memory, then reveal it to check.", "Move through P1–P5. Before playing each one, predict where its roots and two omitted scale tones lie."],
      goal: "Recall the pentatonic notes in all five regions without needing to run the full scale first.",
      variation: "Start on a different string or descend first. Play one full-scale pass and one pentatonic pass, listening for exactly which two tones disappear."
    },
    {
      id: "pent-phrase", group: 2, title: "Carry a little phrase", minutes: 2,
      purpose: "Recognize the same pentatonic vocabulary in different shapes.",
      steps: ["Play the four-note phrase in the chosen region, one note per click. Memorize its intervals and sing the contour.", "Choose another region. Play the same intervals there, keeping the rhythm and contour; the whole phrase may move an octave.", "Hide the map. Make up a different three- or four-note phrase and take it through all five regions."],
      goal: "Play the phrase in three regions with the same rhythm. Identify every root without counting through the scale.",
      variation: "Change the rhythm: long–short–short–long, or repeat one note. Connect two phrases with a slide to a shared pentatonic note."
    },
    {
      id: "finger-order", group: 3, title: "Four-finger control", minutes: 2,
      purpose: "Coordinate both hands and interrupt the automatic 1–2–3–4 habit.",
      steps: ["Use frets 5–8 with fingers 1–4 (index to little finger). Play the selected finger order on each string, low E to high e.", "Alternate down and up strokes, one note per click. Return across the strings with the finger order reversed.", "Keep each note even and your hand relaxed. Use only enough pressure for a clear note; pause if tension builds."],
      goal: "Play three clean, even passes before adding 4 BPM. If notes blur, drop 8 BPM and rebuild. Stop if playing hurts.",
      variation: "Start the picking with an upstroke, accent a different finger, or use two notes per click at half the tempo. Keep the same small, relaxed movements."
    },
    {
      id: "scale-sequence", group: 3, title: "Break the scale order", minutes: 3,
      purpose: "Build speed with small melodic groups instead of always climbing the scale in order.",
      steps: ["Play each three-note group on the selected string. The next group begins one scale step higher: 1–2–3, 2–3–4, 3–4–5…", "Start with one note per click. Accent the first note of each group, then reverse the entire route.", "After three clean passes, try three evenly spaced notes per click at a slower tempo. Keep the last note of each group clear."],
      goal: "Keep the note lengths and volume even for three passes. Add 4 BPM only when the shifts stay relaxed.",
      variation: "Use groups of four, pairs of thirds (1–3, 2–4, 3–5…), or alternate picked and legato passes. Change one variable at a time."
    },
    {
      id: "mode-recall", group: 4, title: "Recall the formula", minutes: 3,
      purpose: "Know each mode by its intervals from the tonic, wherever you play it.",
      steps: ["Read the mode name. Say all seven degrees aloud, using the major scale as your reference.", "Select every degree that changes from major, then check. Leave all options clear if no degrees change.", "Read the revealed formula, then say it once with your eyes closed. Take another mode."],
      goal: "Recall all seven mode formulas correctly before checking. A flat degree means lower than major, not necessarily a flat note name.",
      variation: "Build a ladder: Lydian → Ionian → Mixolydian → Dorian → Aeolian → Phrygian → Locrian. Each step lowers one degree: 4, 7, 3, 6, 2, then 5."
    },
    {
      id: "mode-color", group: 4, title: "Same root, new color", minutes: 2,
      purpose: "Separate a mode’s sound from the position where your fingers happen to be.",
      steps: ["Choose a tonic and mode at the top of the page. Compare its formula and notes with major on that same tonic.", "Play the major route, then the mode route. Keep returning to the same root; use a tonic drone if you have one.", "Say the changed degrees, then sing or play each changed note against the root. Move to another mode while keeping the tonic fixed."],
      goal: "Explain the selected mode’s changes from major and hear them over the same tonic. For Ionian, the two routes are identical.",
      variation: "Compare two neighboring modes in the brightness ladder. Then play one chosen mode in two CAGED positions, keeping its notes, tonic, and harmonic reference the same."
    }
  ];

  const mod = (n) => ((n % 12) + 12) % 12;
  function context(tonic = 7, mode = "ionian") { return renderer.deriveOverviewContext(data, { tonicPitchClass: tonic, mode }); }
  function entry(ctx, stringIndex, fret) {
    const pc = mod(data.strings[stringIndex].openPitchClass + fret);
    const tone = renderer.toneFor(ctx.selectedMode, pc);
    return { string: stringIndex + 1, fret, pc, midi: openMidi[stringIndex] + fret, name: ctx.data.pitchClassNames[pc], degree: tone ? renderer.prettyDegree(tone.degree) : "", core: !!tone?.core, root: pc === ctx.tonicPitchClass };
  }
  function region(ctx, position) {
    return ctx.data.positionFamilies[position - 1].scaleFretsByString.flatMap((frets, s) => frets.map((fret) => entry(ctx, s, fret)));
  }
  function stringRoute(ctx, string = 2) {
    const families = ctx.data.positionFamilies;
    const min = Math.min(...families[0].scaleFretsByString[string - 1]);
    const max = Math.max(...families[4].scaleFretsByString[string - 1]);
    const notes = [];
    for (let fret = min; fret <= max; fret++) {
      const note = entry(ctx, string - 1, fret);
      if (note.degree) notes.push({ ...note, positions: families.filter((f) => f.scaleFretsByString[string - 1].includes(fret)).map((f) => f.position) });
    }
    return notes;
  }
  function jumpTargets(ctx, from = 1, to = 3) {
    const source = region(ctx, from).filter((n) => n.root);
    const target = region(ctx, to).filter((n) => n.root);
    // Prefer the same sounding pitch on different strings, then the nearest octave.
    const pairs = source.flatMap((a) => target.filter((b) => a.string !== b.string || a.fret !== b.fret).map((b) => ({ a, b, score: Math.abs(a.midi - b.midi) * 10 + a.string + b.string })));
    pairs.sort((a, b) => a.score - b.score);
    return [pairs[0].a, pairs[0].b];
  }
  function phrase(ctx, position) {
    const notes = region(ctx, position).filter((n) => n.core);
    const third = ctx.selectedMode.tones[2].semitones;
    const fifth = ctx.selectedMode.tones[4].semitones;
    // A compact 5–3–1–3 motif; choose an octave fully available in this region.
    for (const root of notes.filter((n) => n.root).sort((a, b) => b.midi - a.midi)) {
      const route = [fifth, third, 0, third].map((offset) => notes.filter((n) => n.midi === root.midi + offset).sort((a, b) => Math.abs(a.fret - root.fret) - Math.abs(b.fret - root.fret))[0]);
      if (route.every(Boolean)) return route;
    }
    throw new Error("This region does not contain the pentatonic motif.");
  }
  function quizDeck(ctx, pool = "scale", reverse = false) {
    const allowed = pool === "natural" ? [0, 2, 4, 5, 7, 9, 11] : pool === "all" ? Array.from({ length: 12 }, (_, i) => i) : ctx.data.parentScale.pitchClasses;
    return data.strings.flatMap((_, s) => allowed.map((pc) => {
      const fret = mod(pc - data.strings[s].openPitchClass);
      const note = entry(ctx, s, reverse && fret === 0 ? 12 : fret);
      return { ...note, name: pool === "scale" ? note.name : chromaticNames[pc], answers: fret === 0 ? [0, 12] : [fret] };
    }));
  }
  function sequence(notes, size = 3) { return notes.slice(0, -(size - 1)).flatMap((_, i) => notes.slice(i, i + size)); }
  function modeChanges(mode) { return mode.tones.map((t) => t.degree).filter((degree) => /^[b#]/.test(degree)); }
  function modeRoute(ctx, string = 2) {
    const root = mod(ctx.tonicPitchClass - data.strings[string - 1].openPitchClass);
    return [...ctx.selectedMode.tones.map((t) => t.semitones), 12].map((offset) => entry(ctx, string - 1, root + offset));
  }
  function tab(notes) {
    return data.strings.map((s) => `${s.name} |${notes.map((n) => (n.string === s.number ? String(n.fret) : "-").padEnd(4, "-")).join("")}|`).join("\n");
  }
  function shuffled(items, random = Math.random) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    return copy;
  }

  return { data, groups, drills, context, entry, region, stringRoute, jumpTargets, phrase, quizDeck, sequence, modeChanges, modeRoute, tab, shuffled, chromaticNames, prettyDegree: renderer.prettyDegree };
}));
