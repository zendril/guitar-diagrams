(function runTransitions() {
  "use strict";
  const practice = window.GuitarPracticeEngine;
  const engine = window.GuitarTransitionsEngine;
  const renderer = window.GuitarTransitionsRenderer;
  const esc = renderer.escape;
  const $ = (id) => document.getElementById(id);
  const state = engine.readSettings(location.search);
  let ctx, map, routes, route;
  let stage = state.reverse ? "return" : "learn";
  let hidden = false;
  let step = 0;
  let cleanPasses = 0;
  const fingerNames = ["open string", "index finger", "middle finger", "ring finger", "little finger"];
  const stringName = (number) => `${number} (${number === 1 ? "high e" : number === 6 ? "low E" : practice.data.strings[number - 1].name})`;

  $("transition-tonic").innerHTML = practice.chromaticNames.map((name, pc) => `<option value="${pc}">${name}</option>`).join("");
  $("transition-mode").innerHTML = practice.data.modes.map((mode) => `<option value="${mode.key}">${mode.name}${mode.key === "ionian" ? " (major)" : mode.key === "aeolian" ? " (natural minor)" : ""}</option>`).join("");

  function updateUrl() {
    try { history.replaceState(null, "", `?${engine.query(state)}`); } catch { /* The controls also work directly from a local file. */ }
    $("practice-return").href = `practice.html?tonic=${state.tonic}&mode=${state.mode}#string-road`;
  }
  function refreshRoutes() {
    ctx = practice.context(state.tonic, state.mode);
    map = engine.pair(ctx, state.pair);
    routes = engine.crossings(ctx, state.pair, state.vocabulary);
    resetPhrase();
  }
  function resetPhrase() {
    route = engine.orient(routes[state.route - 1], state.reverse);
    step = 0;
    cleanPasses = 0;
    render();
  }
  function render() {
    $("transition-tonic").value = state.tonic;
    $("transition-mode").value = state.mode;
    $("transition-notes").value = state.vocabulary;
    $("transition-labels").value = state.labels;
    const palette = ctx.selectedMode.tones.filter((tone) => state.vocabulary === "full" || tone.core);
    $("transition-summary").textContent = `${ctx.selectedMode.tonic} ${ctx.selectedMode.name} · ${palette.map((t) => ctx.data.pitchClassNames[(state.tonic + t.semitones) % 12]).join(" · ")} · ${ctx.parentKey.tonic} major parent.${ctx.selectedMode.key === "locrian" && state.vocabulary === "pentatonic" ? " Locrian uses this project’s subset: 1 ♭3 4 ♭5 ♭7." : ""}`;
    $("pair-navigation").innerHTML = [1, 2, 3, 4].map((position) => {
      const a = ctx.data.positionFamilies[position - 1], b = ctx.data.positionFamilies[position];
      return `<button type="button" class="pair-choice" data-pair="${position}" aria-pressed="${state.pair === position}"><span>P${position} ↔ P${position + 1} <small>${a.cagedForm} → ${b.cagedForm}</small></span><span class="pair-swatches" aria-hidden="true"><i style="--position-color:${a.accent}"></i><i style="--position-color:${b.accent}"></i></span></button>`;
    }).join("");
    $("crossing-context").textContent = `${ctx.selectedMode.tonic} ${ctx.selectedMode.name} · ${state.vocabulary === "full" ? "Full mode" : "Pentatonic core"}`;
    $("crossing-title").textContent = `P${route.from} → P${route.to} · Crossing ${state.route}`;
    $("route-choices").innerHTML = routes.map((r) => `<button type="button" data-route="${r.id}" aria-label="Crossing ${r.id}" aria-pressed="${state.route === r.id}" title="Strings ${[...r.strings].sort((a, b) => a - b).join(", ")}">${r.id}</button>`).join("");
    document.querySelectorAll("[data-stage]").forEach((button) => button.setAttribute("aria-pressed", button.dataset.stage === stage));
    const start = route.notes[0], end = route.notes.at(-1);
    $("stage-instruction").textContent = hidden
      ? `Start in P${route.from}, cross into P${route.to}, and resolve to ${ctx.selectedMode.tonic}. Create your own two-bar phrase; the boxes and tonic rings stay visible.`
      : state.reverse
        ? `Play the crossing backward from P${route.from} into P${route.to}. Keep one note per beat and hold the last note through beat 8. This return ends on ${end.name} (${end.degree})${end.root ? ", your tonic." : "; resolve to a nearby tonic afterward."}`
        : `Begin on ${start.name} in P${route.from}. Follow the numbered notes into P${route.to}, then land on ${end.name}, your tonic. Play one note per beat and hold the last note through beat 8.`;
    $("crossing-legend").innerHTML = [map.left, map.right].map((f) => `<span class="legend-position"><i style="--position-color:${f.accent}"></i>P${f.position} · ${f.cagedForm}-form</span>`).join("") + `<span class="legend-overlap">Shared note</span><span class="legend-tonic">Tonic</span>${hidden ? "" : '<span class="legend-phrase">Route · small numbers = play order</span>'}`;
    $("toggle-route").textContent = hidden ? "Reveal route" : "Hide route";
    $("toggle-route").setAttribute("aria-pressed", String(hidden));
    $("route-guide").hidden = hidden;
    $("board-stepper").hidden = hidden;
    $("improvise-card").hidden = !hidden;
    const a = route.notes[route.slideIndex - 1], b = route.notes[route.slideIndex];
    $("shift-eyebrow").textContent = hidden ? "Your destination" : "The hand shift";
    $("shift-heading").textContent = hidden ? `P${route.to} · find ${ctx.selectedMode.tonic}` : `String ${stringName(a.string)} · ${a.fret} ${state.reverse ? "↘" : "↗"} ${b.fret}`;
    $("shift-instruction").textContent = hidden
      ? `Make the move without stopping the pulse. The green rings show ${ctx.selectedMode.tonic} in both regions. Finish in the destination box.`
      : `At notes ${route.slideIndex}–${route.slideIndex + 1}, slide your ${fingerNames[a.finger]} from fret ${a.fret} (${a.name}) to fret ${b.fret} (${b.name}). Keep that finger in contact; arrive on the next beat.`;
    $("landing-instruction").textContent = hidden
      ? "Try a new rhythm, a different string, or a different way back. Three relaxed, accurate crossings are enough to move on."
      : `Finish on ${end.name} (${end.degree}), string ${stringName(end.string)}, fret ${end.fret}. ${state.reverse && !end.root ? "The return phrase does not finish on the tonic; add a root to resolve it." : "Let the tonic ring so the phrase has a clear landing."}`;
    $("transition-tab").innerHTML = `<pre>${esc(renderer.tab(route))}</pre>`;
    $("note-steps").innerHTML = route.notes.map((n, i) => `<button type="button" class="note-step ${i === route.slideIndex ? "slide-step" : ""}" data-step="${i}" aria-pressed="${i === step}" aria-label="Note ${i + 1}: ${n.name}, string ${n.string}, fret ${n.fret}, ${fingerNames[n.finger]}${i === route.slideIndex ? ", slide landing" : ""}"><span>${i + 1}${i === route.slideIndex ? " · slide" : ""}</span><strong>${n.name}</strong><span>${n.degree} · finger ${n.finger}</span></button>`).join("");
    renderStep();
    renderProgress();
    updateUrl();
  }
  function renderStep() {
    $("transition-board").innerHTML = renderer.board(ctx, map, route, { hidden, step, vocabulary: state.vocabulary, labels: state.labels });
    const board = $("transition-board");
    const activeNote = board.querySelector(".active-note");
    if (activeNote && board.scrollWidth > board.clientWidth) {
      const noteRect = activeNote.getBoundingClientRect();
      const boardRect = board.getBoundingClientRect();
      board.scrollLeft += noteRect.left + noteRect.width / 2 - boardRect.left - board.clientWidth / 2;
    }
    $("previous-step").disabled = step === 0;
    $("next-step").disabled = step === route.notes.length - 1;
    $("note-steps").querySelectorAll("[data-step]").forEach((button) => button.setAttribute("aria-pressed", Number(button.dataset.step) === step));
    const note = route.notes[step];
    $("step-status").textContent = `${step + 1} / ${route.notes.length} · string ${note.string}, fret ${note.fret}${step === route.slideIndex ? " · slide landing" : ""}`;
  }
  function renderProgress() {
    $("clean-crossing").textContent = `Clean pass · ${cleanPasses} / 3`;
    $("clean-crossing").disabled = cleanPasses === 3;
    $("crossing-progress").textContent = cleanPasses === 3
      ? "Three clean passes. Try another crossing, the return trip, or hide the route and improvise."
      : "Repeat slowly until the hand shift feels familiar.";
  }

  for (const [id, field] of [["transition-tonic", "tonic"], ["transition-mode", "mode"], ["transition-notes", "vocabulary"]]) {
    $(id).addEventListener("change", (event) => { state[field] = field === "tonic" ? Number(event.target.value) : event.target.value; refreshRoutes(); });
  }
  $("transition-labels").addEventListener("change", (event) => { state.labels = event.target.value; render(); });
  $("pair-navigation").addEventListener("click", (event) => {
    const button = event.target.closest("[data-pair]");
    if (!button) return;
    state.pair = Number(button.dataset.pair); state.route = 1; refreshRoutes();
    $("pair-navigation").querySelector(`[data-pair="${state.pair}"]`).focus({ preventScroll: true });
  });
  $("route-choices").addEventListener("click", (event) => {
    const button = event.target.closest("[data-route]");
    if (!button) return;
    state.route = Number(button.dataset.route); resetPhrase();
    $("route-choices").querySelector(`[data-route="${state.route}"]`).focus({ preventScroll: true });
  });
  document.querySelectorAll("[data-stage]").forEach((button) => button.addEventListener("click", () => {
    stage = button.dataset.stage; state.reverse = stage === "return"; hidden = stage === "improvise"; resetPhrase();
  }));
  $("toggle-route").addEventListener("click", () => { hidden = !hidden; render(); });
  $("note-steps").addEventListener("click", (event) => { const button = event.target.closest("[data-step]"); if (button) { step = Number(button.dataset.step); renderStep(); } });
  $("previous-step").addEventListener("click", () => { step = Math.max(0, step - 1); renderStep(); });
  $("next-step").addEventListener("click", () => { step = Math.min(route.notes.length - 1, step + 1); renderStep(); });
  $("clean-crossing").addEventListener("click", () => { cleanPasses = Math.min(3, cleanPasses + 1); renderProgress(); });
  $("next-crossing").addEventListener("click", () => {
    if (state.route < 3) { state.route++; resetPhrase(); }
    else { state.route = 1; state.pair = state.pair < 4 ? state.pair + 1 : 1; refreshRoutes(); }
  });
  refreshRoutes();
}());
