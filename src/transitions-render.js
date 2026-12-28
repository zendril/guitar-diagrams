(function exposeTransitionRenderer(root, factory) {
  const renderer = factory(typeof module !== "undefined" && module.exports
    ? require("./transitions-engine.js") : root.GuitarTransitionsEngine);
  if (typeof module !== "undefined" && module.exports) module.exports = renderer;
  else root.GuitarTransitionsRenderer = renderer;
}(typeof globalThis !== "undefined" ? globalThis : this, function buildRenderer(engine) {
  "use strict";
  const esc = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

  function board(ctx, map, route, options = {}) {
    const hidden = !!options.hidden;
    const notes = map.notes.filter((n) => options.vocabulary === "full" || n.core);
    const min = Math.min(...map.notes.map((n) => n.fret));
    const max = Math.max(...map.notes.map((n) => n.fret));
    const width = 1040, left = 75, right = 1010, top = 70, spacing = 49;
    const cell = (right - left) / (max - min + 1);
    const x = (fret) => left + (fret - min + .5) * cell;
    const y = (string) => top + (string - 1) * spacing;
    const pathIndex = new Map(route.notes.map((n, i) => [engine.key(n), i]));
    function contour(family) {
      const points = [];
      family.scaleFretsByString.forEach((frets, i) => {
        const edge = x(Math.min(...frets)) - cell * .38;
        points.push([edge, y(i + 1) - spacing / 2 + 2], [edge, y(i + 1) + spacing / 2 - 2]);
      });
      family.scaleFretsByString.slice().reverse().forEach((frets, i) => {
        const edge = x(Math.max(...frets)) + cell * .38;
        points.push([edge, y(6 - i) + spacing / 2 - 2], [edge, y(6 - i) - spacing / 2 + 2]);
      });
      return `<polygon class="region-outline" fill="${family.accent}" stroke="${family.accent}" points="${points.map((p) => p.join(",")).join(" ")}"><title>P${family.position} ${family.cagedForm}-form region</title></polygon>`;
    }
    const segments = hidden ? "" : route.notes.slice(1).map((n, i) => {
      const previous = route.notes[i];
      const dx = x(n.fret) - x(previous.fret), dy = y(n.string) - y(previous.string);
      const length = Math.hypot(dx, dy);
      const ux = dx / length, uy = dy / length;
      return `<path class="route-path ${i + 1 === route.slideIndex ? "slide-path" : ""}" d="M${x(previous.fret) + ux * 19},${y(previous.string) + uy * 19} L${x(n.fret) - ux * 24},${y(n.string) - uy * 24}" marker-end="url(#crossing-arrow)"/>`;
    }).join("");
    const marker = notes.map((n) => {
      const index = pathIndex.get(engine.key(n));
      const onRoute = !hidden && index !== undefined;
      const active = onRoute && index === (options.step ?? 0);
      const shared = n.inSource && n.inTarget;
      const label = options.labels === "degrees" ? n.degree : n.name;
      return `<g class="transition-note ${onRoute ? "route-note" : ""} ${active ? "active-note" : ""}" data-location="${engine.key(n)}" data-shared="${shared}"><title>${esc(`${n.name}, degree ${n.degree}, string ${n.string}, fret ${n.fret}${shared ? ", shared by both boxes" : ""}`)}</title>
        ${active ? `<circle class="active-ring" cx="${x(n.fret)}" cy="${y(n.string)}" r="25"/>` : ""}
        ${shared ? `<circle class="shared-ring" cx="${x(n.fret)}" cy="${y(n.string)}" r="20"/>` : ""}
        ${n.root ? `<circle class="root-ring" cx="${x(n.fret)}" cy="${y(n.string)}" r="18"/>` : ""}
        <circle class="note-disc" cx="${x(n.fret)}" cy="${y(n.string)}" r="14"/>
        <text class="note-text" x="${x(n.fret)}" y="${y(n.string)}">${esc(label)}</text>
        ${onRoute ? `<circle class="order-disc" cx="${x(n.fret) + 15}" cy="${y(n.string) - 17}" r="8"/><text class="order-text" x="${x(n.fret) + 15}" y="${y(n.string) - 17}">${index + 1}</text>` : ""}</g>`;
    }).join("");
    const title = `${ctx.selectedMode.tonic} ${ctx.selectedMode.name}: P${map.left.position} and P${map.right.position}`;
    const description = `Standard tuning, high e at the top. Dashed rings mark shared notes; green rings mark the tonic. ${hidden ? "Route hints are hidden. Improvise between these two regions." : `Follow the numbered notes. Slide from note ${route.slideIndex} to ${route.slideIndex + 1}.`}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 372" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title><desc>${esc(description)}</desc>
      <defs><marker id="crossing-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="#b45309"/></marker></defs>
      ${contour(map.left)}${contour(map.right)}
      ${Array.from({ length: max - min + 2 }, (_, i) => `<line class="fret-line" x1="${left + i * cell}" x2="${left + i * cell}" y1="${top - 22}" y2="${y(6) + 22}"/>`).join("")}
      ${ctx.data.strings.map((s) => `<text class="string-text" x="32" y="${y(s.number)}">${s.number} · ${s.name}</text><line class="string-line" stroke-width="${.8 + .17 * s.number}" x1="${left}" x2="${right}" y1="${y(s.number)}" y2="${y(s.number)}"/>`).join("")}
      ${Array.from({ length: max - min + 1 }, (_, i) => `<text class="fret-text" x="${x(min + i)}" y="27">${min + i === 0 ? "0 · open" : min + i}</text>`).join("")}
      ${segments}${marker}
    </svg>`;
  }

  function tab(route) {
    const size = 5;
    const column = (value, pad = " ") => String(value).padEnd(size, pad);
    const beats = `Beat  ${Array.from({ length: 8 }, (_, i) => column(i % 4 + 1)).join("")}`;
    const strings = ["e", "B", "G", "D", "A", "E"].map((name, i) => {
      const cells = Array.from({ length: 8 }, (_, n) => {
        const note = route.notes[n];
        if (!note) return column(route.notes.at(-1).string === i + 1 ? "~" : "-", "-");
        const slide = n === route.slideIndex ? (note.fret > route.notes[n - 1].fret ? "/" : "\\") : "";
        return column(note.string === i + 1 ? `${slide}${note.fret}` : "-", "-");
      });
      return `${name}   | ${cells.join("")}|`;
    });
    return [beats, ...strings, `LH    ${route.notes.map((n) => column(n.finger)).join("")}`].join("\n");
  }
  return { board, tab, escape: esc };
}));
