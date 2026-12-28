(function runPractice() {
  "use strict";
  const engine = window.GuitarPracticeEngine;
  const $ = (id) => document.getElementById(id);
  const escape = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const storageKey = "guitar-practice-v1";
  let storageAvailable = true;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch { storageAvailable = false; }
  if (!saved || typeof saved !== "object") saved = {};
  const state = {
    tonic: Number.isInteger(saved.tonic) && saved.tonic >= 0 && saved.tonic < 12 ? saved.tonic : 7,
    mode: engine.data.modes.some((m) => m.key === saved.mode) ? saved.mode : "ionian",
    bpm: Number.isInteger(saved.bpm) && saved.bpm >= 40 && saved.bpm <= 200 ? saved.bpm : 60,
    completed: Array.isArray(saved.completed) ? [...new Set(saved.completed.filter((id) => engine.drills.some((d) => d.id === id)))] : []
  };
  const incoming = new URLSearchParams(location.search);
  const incomingTonic = incoming.get("tonic");
  if (incomingTonic !== null && incomingTonic.trim() !== "" && Number.isInteger(Number(incomingTonic)) && Number(incomingTonic) >= 0 && Number(incomingTonic) < 12) state.tonic = Number(incomingTonic);
  if (engine.data.modes.some((mode) => mode.key === incoming.get("mode"))) state.mode = incoming.get("mode");
  let ctx = engine.context(state.tonic, state.mode);
  let active = engine.drills.find((d) => d.id === location.hash.slice(1)) || engine.drills[0];
  let position = 1;
  let routeString = 2;
  let jumpFrom = 1;
  let fingerOrder = "1234";
  let mapHidden = false;
  let pool = "scale";
  let deck = [];
  let question;
  let answered = false;
  let attempted = false;
  let correctCount = 0;
  let answeredCount = 0;
  let cleanPasses = 0;
  let timerInterval;
  let remainingMs = active.minutes * 60000;
  let deadline = 0;
  let audioContext;
  let clickInterval;
  let clickRunning = false;
  let nextClick = 0;
  let beat = 0;
  let clickGeneration = 0;
  const oscillators = new Set();
  const visualTimeouts = new Set();

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch { storageAvailable = false; }
    if (!storageAvailable) $("save-status").textContent = "Browser saving is unavailable. You can still practise; progress lasts until this page closes.";
  }

  $("practice-tonic").innerHTML = engine.chromaticNames.map((name, pc) => `<option value="${pc}">${name}</option>`).join("");
  $("practice-mode").innerHTML = engine.data.modes.map((mode) => `<option value="${mode.key}">${mode.name}${mode.key === "ionian" ? " (major)" : mode.key === "aeolian" ? " (natural minor)" : ""}</option>`).join("");
  $("practice-tonic").value = state.tonic;
  $("practice-mode").value = state.mode;
  $("tempo").value = state.bpm;

  function renderKey() {
    const mode = ctx.selectedMode;
    $("scale-notes").textContent = mode.tones.map((t) => ctx.data.pitchClassNames[(ctx.tonicPitchClass + t.semitones) % 12]).join(" · ");
    $("key-summary").textContent = `${mode.tonic} ${mode.name} · ${ctx.parentKey.tonic} major parent · Standard tuning`;
    document.querySelectorAll("[data-transition-link]").forEach((link) => { link.href = transitionHref(); });
    if (incoming.has("tonic") || incoming.has("mode")) {
      const params = new URLSearchParams(location.search);
      params.set("tonic", state.tonic); params.set("mode", state.mode);
      try { history.replaceState(null, "", `?${params}${location.hash}`); } catch { /* Continue in memory for restricted local-file browsers. */ }
    }
  }
  function transitionHref() { return `box-transitions.html?tonic=${state.tonic}&mode=${state.mode}`; }
  function renderList() {
    $("drill-list").innerHTML = engine.groups.map((group, i) => `<section class="drill-group"><h3><span class="group-number">0${i + 1}</span>${group}</h3>${engine.drills.filter((d) => d.group === i).map((d) => `<button type="button" class="drill-button" data-drill="${d.id}" ${active.id === d.id ? 'aria-current="step"' : ""}><span class="check-dot ${state.completed.includes(d.id) ? "done" : ""}" aria-hidden="true">${state.completed.includes(d.id) ? "✓" : ""}</span><span class="drill-name">${d.title}${state.completed.includes(d.id) ? '<span class="sr-only"> (completed)</span>' : ""}</span><span class="drill-time">${d.minutes}m</span></button>`).join("")}</section>`).join("");
    $("progress-count").textContent = `${state.completed.length} / ${engine.drills.length}`;
    $("session-progress").value = state.completed.length;
    $("drill-list").querySelectorAll(".drill-group")[1].insertAdjacentHTML("beforeend", `<a class="drill-button transition-drill-link" data-transition-link href="${transitionHref()}"><span class="check-dot" aria-hidden="true">↗</span><span class="drill-name">Connect two boxes</span><span class="drill-time">Open</span></a>`);
  }
  function renderExercise(focus = false) {
    stopTimer();
    stopClick();
    remainingMs = active.minutes * 60000;
    renderTimer();
    $("tools-status").textContent = "Timer and click are ready. The click marks quarter notes; each drill tells you how many notes to play per click.";
    deck = [];
    correctCount = 0;
    answeredCount = 0;
    cleanPasses = 0;
    mapHidden = false;
    $("exercise-category").textContent = `0${active.group + 1} / ${engine.groups[active.group]}`;
    $("exercise-title").textContent = active.title;
    $("exercise-duration").textContent = `${active.minutes} minutes`;
    $("exercise-purpose").textContent = active.purpose;
    $("exercise-steps").innerHTML = active.steps.map((step) => `<li><span>${escape(step)}</span></li>`).join("");
    $("exercise-goal").textContent = active.goal;
    $("exercise-variation").textContent = active.variation;
    $("completion-message").textContent = state.completed.includes(active.id) ? "Completed this session. Revisit anytime." : "";
    $("complete-drill").textContent = state.completed.length === engine.drills.length ? "Practise again & next" : "Mark complete & next";
    renderList();
    renderWorkspace();
    if (focus) $("exercise-title").focus({ preventScroll: true });
  }
  function chooseDrill(id, focus = true) {
    const drill = engine.drills.find((d) => d.id === id);
    if (!drill) return;
    active = drill;
    renderExercise(focus);
    try { history.replaceState(null, "", `#${id}`); } catch { /* Direct-file browsers can keep in-memory navigation. */ }
  }
  function stringLabel(number) { return `${number} · ${number === 1 ? "high e" : number === 6 ? "low E" : engine.data.strings[number - 1].name}`; }
  function stringSelector() {
    return `<label for="route-string">String <select id="route-string">${engine.data.strings.map((s) => `<option value="${s.number}" ${s.number === routeString ? "selected" : ""}>${stringLabel(s.number)}</option>`).join("")}</select></label>`;
  }
  function positionButtons() {
    return `<div class="position-buttons" role="group" aria-label="Practice position">${ctx.data.positionFamilies.map((f) => `<button type="button" data-position="${f.position}" aria-pressed="${position === f.position}">P${f.position} · ${f.cagedForm}</button>`).join("")}</div>`;
  }
  function tablature(notes, label = "Playable example") {
    return `<div class="tab-scroll" tabindex="0" role="region" aria-label="${escape(label)}"><pre class="guitar-tab">${escape(engine.tab(notes))}</pre></div>`;
  }
  function board(notes, options = {}) {
    const min = options.min ?? Math.min(...notes.map((n) => n.fret));
    const max = options.max ?? Math.max(...notes.map((n) => n.fret));
    const count = max - min + 1;
    const width = Math.max(430, count * 45 + 55);
    const step = (width - 55) / count;
    const x = (fret) => 45 + (fret - min + .5) * step;
    const y = (string) => 42 + (string - 1) * 34;
    const unique = [...new Map(notes.map((n) => [`${n.string}:${n.fret}`, n])).values()];
    const inventory = unique.map((n) => `string ${n.string}, fret ${n.fret}: ${n.name}${n.degree ? `, ${n.degree}` : ""}`).join("; ");
    return `<div class="fretboard-scroll" tabindex="0" role="region" aria-label="Scrollable fretboard"><svg class="practice-fretboard ${count > 8 ? "wide-board" : ""}" viewBox="0 0 ${width} 250" role="img" aria-label="${escape(options.title || "Practice note locations")}"><title>${escape(options.title || "Practice note locations")}</title><desc>High e is at the top. ${escape(inventory)}</desc>
      ${Array.from({ length: count + 1 }, (_, i) => `<line class="board-fret" x1="${45 + i * step}" x2="${45 + i * step}" y1="42" y2="212"/>`).join("")}
      ${engine.data.strings.map((s) => `<text class="board-label" x="18" y="${y(s.number) + 4}">${s.name}</text><line class="board-string" stroke-width="${.6 + s.number * .2}" x1="45" x2="${width - 10}" y1="${y(s.number)}" y2="${y(s.number)}"/>`).join("")}
      ${Array.from({ length: count }, (_, i) => `<text class="board-label" x="${x(min + i)}" y="235">${min + i}</text>${[3, 5, 7, 9].includes((min + i) % 12) ? `<circle cx="${x(min + i)}" cy="17" r="2.5" fill="#c4cfc6"/>` : (min + i) % 12 === 0 ? `<circle cx="${x(min + i) - 4}" cy="17" r="2.5" fill="#c4cfc6"/><circle cx="${x(min + i) + 4}" cy="17" r="2.5" fill="#c4cfc6"/>` : ""}`).join("")}
      ${unique.map((n) => `<g><title>${escape(`${n.name}, string ${n.string}, fret ${n.fret}, ${n.degree}`)}</title>${n.root ? `<circle class="board-root" cx="${x(n.fret)}" cy="${y(n.string)}" r="15"/>` : ""}<circle class="board-note ${!n.core && options.core ? "color-tone" : ""} ${options.target ? "target" : ""}" cx="${x(n.fret)}" cy="${y(n.string)}" r="11.5"/><text class="board-note-text ${!n.core && options.core ? "color-tone" : ""} ${options.target ? "target" : ""}" x="${x(n.fret)}" y="${y(n.string)}">${escape(options.degrees ? n.degree : n.name)}</text></g>`).join("")}
    </svg></div>`;
  }
  function shell(toolbar, body) { return `<section class="workbench" aria-label="Interactive exercise"><div class="workbench-toolbar">${toolbar}</div><div class="workbench-body">${body}</div></section>`; }
  function formula(mode) { return mode.tones.map((t) => engine.prettyDegree(t.degree)).join(" · "); }
  function modeReference() {
    return `<details class="mode-reference variation"><summary>Study all seven formulas</summary><p>All alterations are relative to major on the same tonic.</p><div class="table-wrap"><table class="cheat-table"><thead><tr><th scope="col">Mode</th><th scope="col">Formula</th><th scope="col">Changes</th></tr></thead><tbody>${engine.data.modes.map((m) => `<tr><th scope="row">${m.name}</th><td>${formula(m)}</td><td>${engine.modeChanges(m).map(engine.prettyDegree).join(", ") || "None"}</td></tr>`).join("")}</tbody></table></div><p>Brightness ladder: Lydian → Ionian → Mixolydian → Dorian → Aeolian → Phrygian → Locrian. Lower one degree each time: 4, 7, 3, 6, 2, 5.</p></details>`;
  }
  function cleanControls() { return `<div class="workbench-actions"><button type="button" data-action="clean">Clean pass <span id="clean-count">${cleanPasses} / 3</span></button><button type="button" data-action="faster" ${cleanPasses < 3 || state.bpm >= 200 ? "disabled" : ""}>+4 BPM</button></div><p class="example-note">Count your own clean passes. The page does not listen to your playing.</p>`; }

  function renderWorkspace() {
    const workspace = $("exercise-workspace");
    if (["find-note", "name-note", "mode-recall"].includes(active.id)) { nextQuestion(); return; }
    if (active.id === "string-road" || active.id === "scale-sequence") {
      const route = engine.stringRoute(ctx, routeString);
      const sequence = active.id === "scale-sequence";
      const played = sequence ? engine.sequence(route.slice(0, 8)) : route;
      workspace.innerHTML = shell(stringSelector() + `<span class="small-label">${sequence ? "Groups of three" : "P1 → P5 → P1"}</span>`,
        board(route, { title: `${ctx.selectedMode.tonic} ${ctx.selectedMode.name} along string ${routeString}` }) +
        (sequence ? `<p class="example-note">Three-note groups from the first eight notes of the route. Read left to right, then play the entire example backwards.</p>${tablature(played)}` : `<div class="route-stops">${route.map((n) => `<span class="route-stop"><strong>${n.name}</strong> · fret ${n.fret}<br>${n.positions.map((p) => `P${p}`).join(" / ")}</span>`).join("")}</div>${tablature(played)}`) +
        `<p class="board-caption">High e is the top line. Numbers in TAB are frets. ${sequence ? "Group numbers count successive scale notes, not fixed finger numbers." : "A note can belong to two overlapping regions. Shift at the overlap; keep the phrase moving."}</p>` + (sequence ? cleanControls() : ""));
    } else if (active.id === "position-jump") {
      const targets = engine.jumpTargets(ctx, jumpFrom, jumpFrom + 2);
      workspace.innerHTML = shell(`<label for="jump-pair">Jump <select id="jump-pair">${[1, 2, 3].map((p) => `<option value="${p}" ${p === jumpFrom ? "selected" : ""}>P${p} ↔ P${p + 2}</option>`).join("")}</select></label><span class="small-label">Land on the tonic</span>`,
        board(targets, { target: true, title: `Tonic targets in P${jumpFrom} and P${jumpFrom + 2}` }) + `<div class="route-stops">${targets.map((n, i) => `<span class="route-stop"><strong>P${jumpFrom + i * 2} · ${n.name}</strong><br>String ${stringLabel(n.string)} · fret ${n.fret}</span>`).join("")}</div><p class="example-note">Count “1, 2, 3, 4.” Play P${jumpFrom} on 1 and P${jumpFrom + 2} on 3. Beats 2 and 4 give you time to move. ${targets[0].midi === targets[1].midi ? "These targets are the same sounding pitch on different strings." : "These targets are the same note name in different octaves."}</p>`);
    } else if (active.id === "pent-recall" || active.id === "pent-phrase") {
      const mode = ctx.selectedMode;
      const notes = engine.region(ctx, position);
      const motif = active.id === "pent-phrase" ? engine.phrase(ctx, position) : null;
      const core = mode.tones.filter((t) => t.core);
      const color = mode.tones.filter((t) => !t.core);
      workspace.innerHTML = shell(positionButtons(), `<p class="formula-line"><strong>${escape(mode.pentatonicName)}</strong><br>Keep ${core.map((t) => `${engine.prettyDegree(t.degree)} (${ctx.data.pitchClassNames[(ctx.tonicPitchClass + t.semitones) % 12]})`).join(" · ")}<br>Leave out ${color.map((t) => engine.prettyDegree(t.degree)).join(" and ")} for this drill.</p><div id="recall-map" ${mapHidden ? "hidden" : ""}>${board(notes, { core: true, degrees: true, title: `Pentatonic core inside P${position}` })}<p class="legend-line"><span>Keep: pentatonic</span><span class="hollow">Extra scale tone</span><span class="root">Tonic</span></p>${motif ? `<p class="formula-line">Your phrase: <strong>${motif.map((n) => `${n.degree} (${n.name})`).join(" → ")}</strong></p>${tablature(motif, "Pentatonic phrase")}` : ""}</div><p id="recall-prompt" class="quiz-help" ${mapHidden ? "" : "hidden"}>Map hidden. Find the roots and play from memory, then reveal to check.</p><div class="workbench-actions"><button type="button" data-action="hide-map" aria-expanded="${!mapHidden}" aria-controls="recall-map">${mapHidden ? "Reveal map" : "Hide map & recall"}</button></div><p class="example-note">These are the pentatonic notes inside your existing CAGED regions. Their edges overlap and may include extra fingerings; P1–P5 are not universal two-notes-per-string pentatonic box numbers.${mode.key === "locrian" ? " Locrian uses this project’s five-note subset (1 ♭3 4 ♭5 ♭7), rather than the usual minor pentatonic." : ""}</p>`);
    } else if (active.id === "finger-order") {
      const notes = [6, 5, 4, 3, 2, 1].flatMap((string) => [...fingerOrder].map((finger) => engine.entry(ctx, string - 1, Number(finger) + 4)));
      workspace.innerHTML = shell(`<label for="finger-order">Finger order <select id="finger-order">${["1234", "1324", "1423", "2413"].map((order) => `<option value="${order}" ${fingerOrder === order ? "selected" : ""}>${[...order].join("–")}</option>`).join("")}</select></label><span class="small-label">Chromatic · any key</span>`, `<p class="formula-line">Fingers <strong>${[...fingerOrder].join("–")}</strong> → frets <strong>${[...fingerOrder].map((n) => Number(n) + 4).join("–")}</strong></p>${tablature(notes, "Four-finger exercise")}<p class="example-note">1 = index · 2 = middle · 3 = ring · 4 = little finger. Return with ${[...fingerOrder].reverse().join("–")}. This coordination exercise deliberately includes notes outside the selected scale.</p>${cleanControls()}`);
    } else if (active.id === "mode-color") {
      const major = engine.context(state.tonic, "ionian");
      const changes = engine.modeChanges(ctx.selectedMode);
      workspace.innerHTML = shell(stringSelector() + `<span class="small-label">Same tonic · parallel modes</span>`, `<div class="mode-comparison"><div><span class="small-label">${major.selectedMode.tonic} Ionian / major</span><p class="formula-line">${formula(major.selectedMode)}</p><p>${engine.modeRoute(major, routeString).slice(0, 7).map((n) => n.name).join(" · ")}</p>${tablature(engine.modeRoute(major, routeString), "Major scale on one string")}</div><div><span class="small-label">${ctx.selectedMode.tonic} ${ctx.selectedMode.name}</span><p class="formula-line">${formula(ctx.selectedMode)}</p><p>${engine.modeRoute(ctx, routeString).slice(0, 7).map((n) => n.name).join(" · ")}</p>${tablature(engine.modeRoute(ctx, routeString), "Selected mode on one string")}</div></div><p class="formula-line"><strong>${changes.length ? `Changes from major: ${changes.map(engine.prettyDegree).join(", ")}.` : "No changed degrees: Ionian is the major scale."}</strong></p><p class="example-note">♭ means one semitone below that major-scale degree; ♯ means one above. Ionian has no altered degrees, but G Ionian still contains F♯.</p><p class="note-callout">Changing position alone does not change the mode. For relative modes, the notes can stay the same but “home” changes. For parallel modes here, the tonic stays the same and the formula changes. Keep the root in your ear with a drone, tonic chord, or repeated resolution.</p>`);
      if (major.selectedMode.tonic !== ctx.selectedMode.tonic) {
        workspace.querySelector(".mode-comparison").insertAdjacentHTML("afterend", `<p class="example-note">${major.selectedMode.tonic} and ${ctx.selectedMode.tonic} are enharmonic names for the same sounding tonic. The note spellings follow each scale’s key.</p>`);
      }
    }
  }

  function nextQuestion() {
    const modeQuiz = active.id === "mode-recall";
    if (!deck.length) deck = engine.shuffled(modeQuiz ? engine.data.modes : engine.quizDeck(ctx, pool, active.id === "name-note"));
    question = deck.pop();
    answered = false;
    attempted = false;
    const poolControl = `<label for="note-pool">Notes <select id="note-pool"><option value="scale" ${pool === "scale" ? "selected" : ""}>Selected scale</option><option value="natural" ${pool === "natural" ? "selected" : ""}>Naturals only</option><option value="all" ${pool === "all" ? "selected" : ""}>All 12 notes</option></select></label>`;
    let prompt;
    let controls;
    if (modeQuiz) {
      prompt = `<p class="quiz-prompt">What changes in <span class="target-note">${question.name}</span>?</p><p class="quiz-help">Compared with major: 1 2 3 4 5 6 7. Select all altered degrees; none is a valid answer.</p>`;
      controls = `<div class="mode-options" role="group" aria-label="Altered degrees">${["b2", "b3", "#4", "b5", "b6", "b7"].map((degree) => `<button type="button" data-degree="${degree}" aria-pressed="false">${engine.prettyDegree(degree)}</button>`).join("")}</div><button type="button" data-action="check-mode" class="primary-action">Check formula</button>`;
    } else if (active.id === "find-note") {
      prompt = `<p class="quiz-prompt">Find <span class="target-note">${question.name}</span> on string ${question.string}.</p><p class="quiz-help">${stringLabel(question.string)} string · frets 0–12 · play it before checking.</p>`;
      controls = `<form class="quiz-form" id="fret-form"><label for="fret-answer">Fret number<input type="number" id="fret-answer" min="0" max="12" step="1" required inputmode="numeric" autocomplete="off"></label><button type="submit" class="primary-action">Check fret</button></form>`;
    } else {
      prompt = `<p class="quiz-prompt">String ${question.string}, fret <span class="target-note">${question.fret}</span>.</p><p class="quiz-help">${stringLabel(question.string)} string · play it, then name it.</p>`;
      controls = `<div class="note-options" role="group" aria-label="Note answer">${engine.chromaticNames.map((name, pc) => `<button type="button" data-pitch="${pc}">${name}</button>`).join("")}</div>`;
    }
    $("exercise-workspace").innerHTML = shell(modeQuiz ? `<span class="small-label">Seven modes · shuffled recall</span>` : poolControl,
      `<p class="prompt-kicker" id="quiz-score">${correctCount} / ${answeredCount} correct on first try</p>${prompt}${controls}<p class="feedback" id="quiz-feedback" role="status"></p><div class="answer-panel" id="quiz-answer" hidden></div><div class="workbench-actions"><button type="button" data-action="reveal">Reveal answer</button><button type="button" data-action="next-question">Next prompt →</button></div>${modeQuiz ? modeReference() : ""}`);
  }
  function checkAnswer(correct) {
    if (answered) return;
    if (!attempted) { answeredCount++; if (correct) correctCount++; }
    attempted = true;
    $("quiz-score").textContent = `${correctCount} / ${answeredCount} correct on first try`;
    $("quiz-feedback").textContent = correct ? "Correct. Play it once more before the next prompt." : "Not quite. Try again, or reveal and play the answer.";
    $("quiz-feedback").classList.toggle("incorrect", !correct);
    if (correct) revealAnswer(false);
  }
  function revealAnswer(manual = true) {
    if (answered) return;
    if (!attempted) { answeredCount++; $("quiz-score").textContent = `${correctCount} / ${answeredCount} correct on first try`; }
    attempted = true;
    answered = true;
    const area = $("quiz-answer");
    if (active.id === "mode-recall") {
      const changes = engine.modeChanges(question).map(engine.prettyDegree);
      area.innerHTML = `<p class="formula-line"><strong>${question.name}: ${formula(question)}</strong></p><p>${changes.length ? `Altered degrees: ${changes.join(", ")}.` : "No altered degrees relative to major. This does not mean that every Ionian key has no sharps or flats."}</p><p class="example-note">${question.key === "dorian" ? "Dorian lowers 3 and 7. Its 2 and 6 are natural relative to major." : "Say the complete formula aloud, then recall it once without looking."}</p>`;
    } else {
      const locations = engine.data.strings.map((s, i) => engine.entry(ctx, i, (question.pc - s.openPitchClass + 12) % 12));
      area.innerHTML = `<p><strong>${escape(question.name)} · string ${question.string} · ${active.id === "find-note" ? `fret ${question.answers.join(" or ")}` : `fret ${question.fret}`}</strong></p>${board(locations, { min: 0, max: 12, target: true, title: `${question.name} on all six strings` })}<p class="example-note">The same note on all strings. Fret 0 means open; every open note also appears at fret 12. Enharmonic spellings name the same fret.</p>`;
    }
    area.hidden = false;
    $("exercise-workspace").querySelectorAll("[data-pitch], [data-degree], [data-action='check-mode'], #fret-form button, #fret-answer, [data-action='reveal']").forEach((el) => { el.disabled = true; });
    if (manual) { $("quiz-feedback").textContent = "Revealed for practice. This prompt does not count as a correct first try."; $("quiz-feedback").classList.remove("incorrect"); }
  }

  function renderTimer() {
    const seconds = Math.ceil(remainingMs / 1000);
    $("timer-value").textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    $("timer-toggle").textContent = timerInterval ? "Pause timer" : remainingMs === 0 ? "Restart timer" : remainingMs < active.minutes * 60000 ? "Resume timer" : "Start timer";
  }
  function stopTimer() {
    if (timerInterval) remainingMs = Math.max(0, deadline - performance.now());
    clearInterval(timerInterval);
    timerInterval = undefined;
    renderTimer();
  }
  function toggleTimer() {
    if (timerInterval) { stopTimer(); return; }
    if (!remainingMs) remainingMs = active.minutes * 60000;
    deadline = performance.now() + remainingMs;
    timerInterval = setInterval(() => {
      remainingMs = Math.max(0, deadline - performance.now());
      if (!remainingMs) { stopTimer(); stopClick(); $("tools-status").textContent = "Time’s up. Finish your phrase, then mark the drill complete when you’re ready."; }
      renderTimer();
    }, 200);
    renderTimer();
  }
  function stopClick() {
    clickGeneration++;
    clickRunning = false;
    clearInterval(clickInterval);
    clickInterval = undefined;
    oscillators.forEach((oscillator) => { try { oscillator.stop(); } catch { /* Already ended. */ } });
    oscillators.clear();
    visualTimeouts.forEach(clearTimeout);
    visualTimeouts.clear();
    document.querySelectorAll(".beat-lights i").forEach((light) => light.classList.remove("active"));
    $("metronome-toggle").textContent = "Start click";
    $("metronome-toggle").setAttribute("aria-pressed", "false");
  }
  async function startClick() {
    stopClick();
    clickRunning = true;
    const generation = clickGeneration;
    $("metronome-toggle").textContent = "Stop click";
    $("metronome-toggle").setAttribute("aria-pressed", "true");
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) throw new Error("Audio unavailable");
      audioContext ||= new Audio();
      await audioContext.resume();
      if (!clickRunning || generation !== clickGeneration) return;
      if (audioContext.state !== "running") throw new Error("Audio unavailable");
      nextClick = audioContext.currentTime + .04;
      beat = 0;
      const schedule = () => {
        if (!clickRunning) return;
        // Recover after a throttled event loop without scheduling a burst of old clicks.
        if (nextClick < audioContext.currentTime) nextClick = audioContext.currentTime + .02;
        while (nextClick < audioContext.currentTime + .1) {
          const oscillator = audioContext.createOscillator();
          const gain = audioContext.createGain();
          oscillator.frequency.value = beat === 0 ? 1000 : 720;
          gain.gain.setValueAtTime(.07, nextClick);
          gain.gain.exponentialRampToValueAtTime(.001, nextClick + .035);
          oscillator.connect(gain); gain.connect(audioContext.destination);
          oscillators.add(oscillator);
          oscillator.onended = () => { oscillators.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
          oscillator.start(nextClick); oscillator.stop(nextClick + .04);
          const currentBeat = beat;
          const timeout = setTimeout(() => { visualTimeouts.delete(timeout); document.querySelectorAll(".beat-lights i").forEach((light, i) => light.classList.toggle("active", i === currentBeat)); }, Math.max(0, (nextClick - audioContext.currentTime) * 1000));
          visualTimeouts.add(timeout);
          nextClick += 60 / state.bpm;
          beat = (beat + 1) % 4;
        }
      };
      schedule();
      clickInterval = setInterval(schedule, 25);
      $("tools-status").textContent = "Click running in 4/4. The higher click marks beat 1; the tempo is quarter notes per minute.";
    } catch {
      if (generation !== clickGeneration) return;
      stopClick();
      $("tools-status").textContent = "Audio is unavailable in this browser. Use an external metronome; the drill timer still works.";
    }
  }
  function changeTempo(value) {
    state.bpm = Math.max(40, Math.min(200, Math.round(Number(value) || 60)));
    $("tempo").value = state.bpm;
    cleanPasses = 0;
    save();
    if (clickRunning) startClick();
    if (active.group === 3) renderWorkspace();
  }

  $("drill-list").addEventListener("click", (event) => { const button = event.target.closest("[data-drill]"); if (button) chooseDrill(button.dataset.drill); });
  for (const id of ["practice-tonic", "practice-mode"]) $(id).addEventListener("change", () => {
    state.tonic = Number($("practice-tonic").value);
    state.mode = $("practice-mode").value;
    ctx = engine.context(state.tonic, state.mode);
    renderKey(); renderExercise(); save();
    $("tools-status").textContent = "Practice key updated. Timer and click are stopped so you can find your new starting notes.";
  });
  $("exercise-workspace").addEventListener("change", (event) => {
    if (event.target.id === "note-pool") { pool = event.target.value; deck = []; correctCount = 0; answeredCount = 0; nextQuestion(); }
    if (event.target.id === "route-string") { routeString = Number(event.target.value); cleanPasses = 0; renderWorkspace(); }
    if (event.target.id === "jump-pair") { jumpFrom = Number(event.target.value); renderWorkspace(); }
    if (event.target.id === "finger-order") { fingerOrder = event.target.value; cleanPasses = 0; renderWorkspace(); }
  });
  $("exercise-workspace").addEventListener("submit", (event) => { event.preventDefault(); if (event.target.id === "fret-form") checkAnswer(question.answers.includes(Number($("fret-answer").value))); });
  $("exercise-workspace").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.dataset.position) { position = Number(button.dataset.position); renderWorkspace(); $("exercise-workspace").querySelector(`[data-position="${position}"]`).focus({ preventScroll: true }); return; }
    if (button.dataset.pitch !== undefined) { checkAnswer(Number(button.dataset.pitch) === question.pc); return; }
    if (button.dataset.degree) { button.setAttribute("aria-pressed", button.getAttribute("aria-pressed") !== "true"); return; }
    switch (button.dataset.action) {
      case "next-question": nextQuestion(); $("exercise-workspace").querySelector("#fret-answer, [data-degree], [data-pitch]")?.focus({ preventScroll: true }); break;
      case "reveal": revealAnswer(); break;
      case "check-mode": {
        const selected = [...$("exercise-workspace").querySelectorAll('[data-degree][aria-pressed="true"]')].map((el) => el.dataset.degree).sort();
        checkAnswer(JSON.stringify(selected) === JSON.stringify(engine.modeChanges(question).sort()));
        break;
      }
      case "hide-map": mapHidden = !mapHidden; renderWorkspace(); $("exercise-workspace").querySelector('[data-action="hide-map"]').focus({ preventScroll: true }); break;
      case "clean": cleanPasses = Math.min(3, cleanPasses + 1); renderWorkspace(); $("exercise-workspace").querySelector('[data-action="clean"]').focus({ preventScroll: true }); break;
      case "faster": if (cleanPasses === 3) changeTempo(state.bpm + 4); break;
    }
  });
  $("complete-drill").addEventListener("click", () => {
    const nextIndex = (engine.drills.indexOf(active) + 1) % engine.drills.length;
    if (state.completed.length === engine.drills.length) {
      chooseDrill(engine.drills[nextIndex].id);
      return;
    }
    if (!state.completed.includes(active.id)) state.completed.push(active.id);
    save();
    if (state.completed.length === engine.drills.length) {
      stopTimer(); stopClick(); renderList();
      $("completion-message").textContent = "Session complete. Come back tomorrow, or reset for another round.";
      $("complete-drill").textContent = "Practise again & next";
    } else chooseDrill(engine.drills[nextIndex].id);
  });
  $("reset-session").addEventListener("click", () => { state.completed = []; save(); chooseDrill(engine.drills[0].id, false); $("tools-status").textContent = "Session progress reset. Your root, mode, and tempo are kept."; });
  $("timer-toggle").addEventListener("click", toggleTimer);
  $("timer-reset").addEventListener("click", () => { stopTimer(); remainingMs = active.minutes * 60000; renderTimer(); });
  $("metronome-toggle").addEventListener("click", () => { if (clickRunning) { stopClick(); $("tools-status").textContent = "Click stopped."; } else startClick(); });
  $("tempo").addEventListener("change", (event) => changeTempo(event.target.value));
  window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (id !== active.id) chooseDrill(id, false); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) { const running = !!timerInterval || clickRunning; stopTimer(); stopClick(); if (running) $("tools-status").textContent = "Practice paused while this page was in the background. Resume when you’re ready."; } });
  window.addEventListener("pagehide", () => { stopTimer(); stopClick(); });
  renderKey(); renderExercise(); save();
}());
