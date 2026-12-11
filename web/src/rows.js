import * as d3 from "d3";
import { SYSTEMS, years, marksFor, msNumber } from "./common.js";

// One device pixel in CSS px: 0.5 on a Retina (2×) screen, 1 on a standard one.
const DPR = Math.max(1, window.devicePixelRatio || 1);
const HAIR = 1 / DPR;
// Snap a CSS coordinate to the device-pixel grid, so edges stay crisp.
const snap = (v) => Math.round(v * DPR) / DPR;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Space around the rows and years; the decade lines still run the full height of the window.
// Top leaves room for the decade labels, left for the MS labels; `bottom` and `right` (optional) reserve
// room below and right of the years (the key line, the side column: the lens still runs under the column).
const MARGIN = { top: 48, bottom: 32, left: 96, right: 64 };

// Overview marks are sized for the eye, not the pixel grid: they fill their row (up to 3 px)
// and are at least 2 px wide, so the systems' colors read as a texture even when rows are dense.
const MARK_H_MAX = 3;
const MARK_W = { min: 2, max: 4 };
// The model's most likely year stands out from its probability strip: wider than the other marks.
const MODEL_W = { min: 3, max: 5 };
// The model's per-year probabilities: years below P_MIN are left out, and the strip's opacity grows with
// the square root of the probability (relative to the highest in the dataset), so faint tails stay visible.
const P_MIN = 0.005;
const stripAlpha = (p, pmax) => 0.06 + 0.5 * Math.sqrt(p / pmax);
// The lens: a magnifier around the pointer, LENS_SHARE of the chart's height, that spaces the rows
// inside it evenly (at least LABEL_GAP px apart), so each one has room for its MS number in the left
// margin; the lens is exactly as tall as that list. The rows it pushes aside are squeezed into the
// rows next to it, over LENS_SPREAD times the room it takes, so every row stays inside the chart:
// at the top and bottom the lens stops at the edge and the rows beyond the other side make room.
const LENS_SHARE = 0.2;
const LENS_SPREAD = 1.5;
// Rows inside the lens are drawn LENS_MARK of their spacing tall (at most LENS_MARK_MAX px).
const LENS_MARK = 0.6;
const LENS_MARK_MAX = 5;
const LENS_STICKY = 0.4; // the lens stays put while the pointer is within this share of its half-height
// Highlighted (hovered or selected) rows.
const HL = { band: 9, markH: 7, markW: 3, modelW: 5, maxLabels: 10 };
const LABEL_GAP = 7; // the least spacing of the MS labels in the lens
const LABEL_X = MARGIN.left - 8; // the right end of the MS labels

// Every year a unit's marks sit on (a range counts as its first and last year).
const markYears = (u) => marksFor(u).flatMap((m) => (m.end > m.start ? [m.start, m.end] : [m.start]));

// Rows are ordered by the average of a unit's dated years, then by its first, then by MS number.
const avgYear = (u) => d3.mean(markYears(u));
const firstYear = (u) => d3.min(markYears(u));

// The pointer's last position survives re-renders and the pointer leaving the window, so the lens and
// the hovered row stay where they were. Before the pointer has moved, they start in the middle.
let lastPointerY = null;
// The lens's last focus, kept across re-renders of the same layout (its key), so pinning a row
// (which redraws the chart) leaves the lens exactly where it was.
let lastFocus = null;
// The lens's glide back to the pointer (see renderRows), stopped when the chart is redrawn.
let glideTimer = null;
const GLIDE_MS = 350;

// One row per unit, years running left to right, drawn in a box that fills the window (no zoom or pan:
// every row fits). Near the pointer a lens spreads the rows apart; hovered and selected rows are
// redrawn on top in a highlight layer.
// `anchor`, when given, is a unit to stay on (after the filter changes): its own row if it is still
// drawn, otherwise the row whose average year is closest to its own.
// `bookmarks` is a Set of unit ids, marked in the right margin; it may change between renders, after
// which `refresh()` (returned) redraws the marks.
// `locked`: the view stays still (a unit is pinned): the pointer and the arrow keys move neither the
// hover nor the lens.
export function renderRows(chartEl, { units, anchor = null, locked = false, focused, bookmarks = new Set(), bottom = 0, right = 0, onHover, onClick }) {
  const rows = [...units]
    .sort((a, b) => d3.ascending(avgYear(a), avgYear(b))
      || d3.ascending(firstYear(a), firstYear(b))
      || d3.ascending(msNumber(a.ms), msNumber(b.ms)));

  if (glideTimer) { glideTimer.stop(); glideTimer = null; }
  chartEl.innerHTML = "";
  const height = chartEl.clientHeight;
  const width = chartEl.clientWidth;
  const TOP = MARGIN.top;
  const BOTTOM = Math.max(TOP + 1, height - bottom - MARGIN.bottom); // where the rows end
  // The rows share the available height evenly (they may be thinner than a pixel and overlap), so all of them fit.
  const ROW = (BOTTOM - TOP) / Math.max(1, rows.length);
  // The lens shows `k` rows on each side of its focus, `lensGap` px apart, as many as fit in LENS_SHARE of
  // the chart's height. Its half-heights: `src` of the chart, shown magnified over `inner` px. It takes
  // `extra` px from the rows around it, squeezed over up to `zone` px of them.
  const lensH = (BOTTOM - TOP) * LENS_SHARE;
  const k = Math.max(1, Math.floor((lensH / LABEL_GAP - 1) / 2));
  const lensGap = lensH / (2 * k + 1);
  const src = (k + 0.5) * ROW;
  const inner = lensH / 2;
  const extra = 2 * (inner - src);
  const zone = extra * LENS_SPREAD;
  const xEnd = width - right - MARGIN.right; // where the years end
  const x = d3.scaleBand(years, [MARGIN.left, xEnd]).paddingInner(0.1);
  const slot = x.bandwidth() / SYSTEMS.length;
  // Each system has its own sub-slot inside the year band, so same-year marks sit side by side.
  // The model's year sits in the middle of the band.
  const markX = (m) => (m.system.key === "model" ? x(m.start) + x.bandwidth() / 2 : x(m.start) + slot * (SYSTEMS.indexOf(m.system) + 0.5));
  // A year's full step (band plus padding), so the probability strip runs without gaps.
  const gap = (x.step() - x.bandwidth()) / 2;
  const pmax = d3.max(units, (u) => (u.model ? d3.max(u.model.probs) : 0)) || 1;
  const center = (i) => TOP + (i + 0.5) * ROW; // a row's center

  // Each row's marks (a range of years gets a mark at each end) and the extent of its line.
  const data = rows.map((u) => {
    const marks = marksFor(u).flatMap((m) => (m.end > m.start ? [m, { ...m, start: m.end }] : [m]))
      .map((m) => ({ ...m, x: markX(m) }));
    // The model's distribution: one strip segment per year with enough probability.
    const strip = u.model ? u.model.probs.flatMap((p, k) => {
      const year = u.model.first + k;
      if (p < P_MIN || x(year) == null) return [];
      return [{ strip: true, x0: x(year) - gap, x1: x(year) + x.bandwidth() + gap, alpha: stripAlpha(p, pmax) }];
    }) : [];
    // A model-only row has no line: its strip is the line.
    const human = marks.filter((m) => m.system.key !== "model");
    return { u, marks, strip, extent: d3.extent(human, (m) => m.x) };
  });

  const svg = d3.select(chartEl).append("svg").attr("class", "rows").attr("width", width).attr("height", height);
  // A gray line at the start of each decade, labeled at its top.
  const decades = years.filter((yr) => yr % 10 === 0);
  const grid = svg.append("g").attr("class", "grid").selectAll("line")
    .data(decades).join("line").attr("y1", 0).attr("y2", height);

  // Layers: all lines below all marks, so a neighbor's line never covers a mark.
  // A single mark gets no line.
  const trackEls = new Array(rows.length).fill(null);
  svg.append("g").attr("class", "tracks").selectAll("line")
    .data(d3.range(rows.length).filter((i) => data[i].extent[0] != null && data[i].extent[1] > data[i].extent[0])).join("line")
    .attr("stroke-width", HAIR)
    .each(function (i) { trackEls[i] = this; });
  const markGs = svg.append("g").attr("class", "marks").selectAll("g").data(data).join("g");
  // Strip first, then the marks on top of it.
  markGs.selectAll("rect").data((d) => [...d.strip, ...d.marks]).join("rect")
    .attr("fill", (m) => (m.strip ? "var(--model)" : m.system.color))
    .attr("fill-opacity", (m) => (m.strip ? m.alpha : null));
  const markNodes = markGs.nodes();

  const labels = svg.append("g").attr("class", "year-labels").selectAll("text")
    .data(decades).join("text").attr("y", MARGIN.top - 8).text((d) => d);
  // The lens looks like a pane of glass in front of the rows: a clear middle, a shaded rim, a white sheen
  // near its top edge, and thin edges. It's all one static gradient that slides with the focus,
  // so moving it costs nothing (no filters).
  const defs = svg.append("defs");
  const glass = defs.append("linearGradient").attr("id", "lens-glass")
    .attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 1);
  for (const [offset, color, opacity] of [
    [0, "#191919", 0.10], [0.04, "#ffffff", 0.0], [0.07, "#ffffff", 0.45], [0.13, "#ffffff", 0.12],
    [0.3, "#ffffff", 0.04], [0.7, "#ffffff", 0.04], [0.9, "#191919", 0.03], [1, "#191919", 0.12],
  ]) glass.append("stop").attr("offset", offset).attr("stop-color", color).attr("stop-opacity", opacity);
  const lensG = svg.append("g").attr("class", "lens").style("display", "none");
  lensG.append("rect").attr("class", "lens-glass").attr("y", -inner).attr("height", inner * 2)
    .attr("x", 0).attr("width", width).attr("fill", "url(#lens-glass)");
  lensG.selectAll("line").data([-inner, inner]).join("line").attr("class", "lens-edge")
    .attr("y1", (v) => v).attr("y2", (v) => v).attr("x1", 0).attr("x2", width);
  const lensLabels = svg.append("g").attr("class", "lens-labels");
  const highlight = svg.append("g").attr("class", "highlight");
  const bookmarkG = svg.append("g").attr("class", "bookmarks");

  // Lens state.
  let pointerY = clamp(lastPointerY ?? (TOP + BOTTOM) / 2, TOP, BOTTOM); // the pointer's last y
  let f = null; // the lens's focus: the middle of the rows it magnifies, in unmagnified y
  let hoverI = null;
  // The lens is off when the rows are already `lensGap` px apart or more.
  const on = () => f != null && ROW < lensGap;
  // The focus keeps the magnified rows inside the chart.
  const fMin = TOP + src, fMax = BOTTOM - src;

  // The lens's layout for focus `f`, in unmagnified y (s) and on screen (v): the rows in [s0, s1] are
  // shown over [v0, v1], `lensGap` px apart; those in [a0, s0] and [s1, a1] are squeezed into [a0, v0]
  // and [v1, a1]; the rest stay put. The squeeze zones stop at the chart's edges, and the room the lens
  // takes is split between them in proportion to their size, so near an edge the lens stops there.
  const layout = (f) => {
    const s0 = f - src, s1 = f + src;
    const za = Math.min(s0 - TOP, zone), zb = Math.min(BOTTOM - s1, zone);
    const v0 = s0 - (za + zb > 0 ? extra * za / (za + zb) : extra / 2);
    return { s0, s1, a0: s0 - za, a1: s1 + zb, v0, v1: v0 + 2 * inner };
  };
  let L = null;
  const layoutKey = `${rows.length} ${TOP} ${BOTTOM}`;
  const setFocus = (nf) => { f = nf; L = nf == null ? null : layout(nf); lastFocus = { key: layoutKey, f: nf }; };
  // Piecewise-linear maps between unmagnified y and screen y.
  const lerp = (y, a, b, c, d) => (b === a ? c : c + (y - a) * (d - c) / (b - a));
  const lens = (sy) => {
    if (!on() || sy <= L.a0 || sy >= L.a1) return sy;
    if (sy < L.s0) return lerp(sy, L.a0, L.s0, L.a0, L.v0);
    if (sy <= L.s1) return lerp(sy, L.s0, L.s1, L.v0, L.v1);
    return lerp(sy, L.s1, L.a1, L.v1, L.a1);
  };
  const unlens = (py) => {
    if (!on() || py <= L.a0 || py >= L.a1) return py;
    if (py < L.v0) return lerp(py, L.a0, L.v0, L.a0, L.s0);
    if (py <= L.v1) return lerp(py, L.v0, L.v1, L.s0, L.s1);
    return lerp(py, L.v1, L.a1, L.s1, L.a1);
  };
  // The lens's middle on screen, and the focus that puts it closest to screen y `c` (it grows with the focus).
  const middle = (f) => layout(f).v0 + inner;
  const focusFor = (c) => {
    let lo = fMin, hi = Math.max(fMin, fMax);
    for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (middle(m) < c) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  const inLens = (i) => on() && center(i) >= L.s0 && center(i) <= L.s1;
  const screenY = (i) => lens(center(i));
  // The rows whose undistorted screen y falls in [a, b] (the lens keeps rows inside its own extent).
  const range = (a, b) => [
    Math.max(0, Math.floor((a - TOP) / ROW) - 2),
    Math.min(rows.length - 1, Math.ceil((b - TOP) / ROW) + 2),
  ];
  let visible = [0, -1];

  // Vertical positions only: what the lens changes. Rows magnified by the lens are also drawn taller
  // (their marks stretched to `lensMarkH`, their line thickened), so they read as separate lines.
  let markH = HAIR;
  const lensMarkH = clamp(lensGap * LENS_MARK, MARK_H_MAX, LENS_MARK_MAX);
  const placeY = (i0, i1) => {
    for (let i = i0; i <= i1; i++) {
      const sy = screenY(i);
      const big = inLens(i);
      const h = big ? lensMarkH : markH;
      markNodes[i].setAttribute("transform", `translate(0,${snap(sy - h / 2)})${big ? ` scale(1,${h / markH})` : ""}`);
      const tr = trackEls[i];
      if (tr) {
        const y = snap(sy - HAIR / 2) + HAIR / 2;
        tr.setAttribute("y1", y); tr.setAttribute("y2", y);
        tr.setAttribute("stroke-width", big ? 1 : HAIR);
      }
    }
  };

  // Everything. Only rows inside the box are shown; the rest are hidden.
  const draw = () => {
    const px = (v) => snap(v);
    grid.attr("x1", (d) => px(x(d)) - 1).attr("x2", (d) => px(x(d)) - 1);
    labels.attr("x", (d) => px(x(d)) + 2);

    markH = snap(clamp(ROW, HAIR, MARK_H_MAX)) || HAIR;
    const markW = clamp(slot, MARK_W.min, MARK_W.max);
    const modelW = clamp(slot * 1.5, MODEL_W.min, MODEL_W.max);
    const [first, last] = range(0, height);
    const [p0, p1] = visible;
    for (let i = p0; i <= p1; i++) if (i < first || i > last) {
      markNodes[i].style.display = "none";
      if (trackEls[i]) trackEls[i].style.display = "none";
    }
    for (let i = first; i <= last; i++) {
      const g = markNodes[i];
      g.style.display = "";
      for (const r of g.children) {
        const m = r.__data__;
        r.setAttribute("height", markH);
        if (m.strip) {
          const x0 = snap(m.x0);
          r.setAttribute("x", x0);
          r.setAttribute("width", Math.max(HAIR, snap(m.x1) - x0));
        } else {
          const w = m.system.key === "model" ? modelW : markW;
          r.setAttribute("x", snap(m.x - w / 2));
          r.setAttribute("width", snap(w));
        }
      }
      const tr = trackEls[i];
      if (tr) {
        tr.style.display = "";
        const [a, b] = data[i].extent;
        tr.setAttribute("x1", px(a));
        tr.setAttribute("x2", px(b));
      }
    }
    visible = [first, last];
    placeY(first, last);
    drawLens();
    drawHighlight();
  };

  const drawLens = () => {
    lensG.style("display", on() ? null : "none");
    if (on()) lensG.attr("transform", `translate(0,${L.v0 + inner})`);
  };

  // The hovered row and every selected one, drawn on top: a soft band, a dark line,
  // larger outlined marks, and the MS number at the left.
  const focusedI = data.map((d, i) => (focused.has(d.u.id) ? i : -1)).filter((i) => i >= 0);
  // The MS number of every row inside the lens, beside its row in the left margin.
  const drawLensLabels = (hl) => {
    const items = [];
    if (on()) {
      const [a, b] = range(L.s0, L.s1);
      for (let i = a; i <= b; i++) if (inLens(i)) items.push({ i, y: snap(screenY(i)) });
    }
    // Highlighted rows write their own label (at the same place), on top.
    lensLabels.selectAll("text").data(items, (d) => d.i).join("text")
      .attr("x", LABEL_X).attr("dy", "0.32em").attr("y", (d) => d.y)
      .text((d) => (hl.has(d.i) ? "" : data[d.i].u.ms.replace("-", " ")));
  };

  // A small ribbon in the right margin beside every bookmarked row, following the lens.
  const BOOKMARK = "M-3,-4.5h6v9l-3,-2.5l-3,2.5z";
  const drawBookmarks = () => {
    const items = d3.range(rows.length).filter((i) => bookmarks.has(rows[i].id));
    bookmarkG.selectAll("path").data(items, (i) => i).join("path").attr("d", BOOKMARK)
      .attr("transform", (i) => `translate(${snap(xEnd + 12)},${snap(screenY(i))})`);
  };

  const drawHighlight = () => {
    drawBookmarks();
    const items = focusedI.map((i) => ({ i, selected: true, hover: i === hoverI }));
    if (hoverI != null && !focused.has(data[hoverI].u.id)) items.push({ i: hoverI, selected: false, hover: true });
    const showLabels = focusedI.length <= HL.maxLabels;
    const px = (v) => snap(v);
    drawLensLabels(new Set(items.map((d) => d.i)));
    highlight.selectAll("g.hl").data(items, (d) => d.i).join((enter) => {
      const g = enter.append("g");
      g.append("rect").attr("class", "band").attr("y", -HL.band / 2).attr("height", HL.band).attr("x", 0).attr("width", width);
      g.append("line").attr("class", "hl-track");
      g.append("g").attr("class", "hl-strip");
      g.append("g").attr("class", "hl-marks");
      g.append("text").attr("class", "hl-label").attr("x", LABEL_X).attr("dy", "0.32em");
      return g;
    })
      .attr("class", (d) => `hl${d.selected ? " selected" : ""}${d.hover ? " hover" : ""}`)
      .attr("transform", (d) => `translate(0,${snap(screenY(d.i))})`)
      .each(function (d) {
        const g = d3.select(this);
        const { marks, strip, extent } = data[d.i];
        g.select("g.hl-strip").selectAll("rect").data(strip).join("rect")
          .attr("y", -HL.markH / 2).attr("height", HL.markH).attr("fill", "var(--model)")
          .attr("fill-opacity", (m) => m.alpha)
          .attr("x", (m) => px(m.x0)).attr("width", (m) => Math.max(HAIR, px(m.x1) - px(m.x0)));
        g.select("line.hl-track").style("display", extent[0] != null && extent[1] > extent[0] ? null : "none")
          .attr("x1", px(extent[0] ?? 0)).attr("x2", px(extent[1] ?? 0));
        g.select("g.hl-marks").selectAll("rect").data(marks).join("rect")
          .attr("y", -HL.markH / 2).attr("height", HL.markH)
          .attr("width", (m) => (m.system.key === "model" ? HL.modelW : HL.markW))
          .attr("x", (m) => snap(m.x - (m.system.key === "model" ? HL.modelW : HL.markW) / 2))
          .attr("fill", (m) => m.system.color);
        g.select("text.hl-label").text(d.hover || showLabels ? data[d.i].u.ms.replace("-", " ") : "");
      });
    // Hovering an unselected row dims the others, except the selected ones.
    svg.classed("hovering", hoverI != null && !focused.has(data[hoverI].u.id));
  };

  // Draw once, with the lens where it was (same layout), on the anchor's row, or on the pointer's last position.
  let anchorI = anchor && rows.length ? rows.indexOf(anchor) : -1;
  if (anchor && rows.length && anchorI < 0) {
    const y = avgYear(anchor);
    anchorI = d3.minIndex(rows, (u) => Math.abs(avgYear(u) - y));
  }
  if (anchorI >= 0) {
    setFocus(clamp(center(anchorI), fMin, Math.max(fMin, fMax)));
    pointerY = lastPointerY = screenY(anchorI);
  } else if (lastFocus?.key === layoutKey) setFocus(lastFocus.f);
  else setFocus(focusFor(pointerY));
  draw();

  // The row under screen y (the nearest one in the top margin), or null when there are none.
  const pick = (py) => {
    if (!rows.length) return null;
    return clamp(Math.round((unlens(py) - TOP) / ROW - 0.5), 0, rows.length - 1);
  };

  // Move the lens's focus, repositioning only the rows it touched before or touches now.
  const moveLens = (nf) => {
    if (nf === f) return;
    const before = L;
    setFocus(nf);
    const [a, b] = range(Math.min(before.a0, L.a0), Math.max(before.a1, L.a1));
    placeY(Math.max(a, visible[0]), Math.min(b, visible[1]));
    drawLens();
  };

  // Hover the row under the pointer and show it in the panel.
  const follow = () => {
    const i = pick(pointerY);
    if (i == null) return;
    hoverI = i;
    drawHighlight(); // redrawn even for the same row: the lens may have moved it
    onHover(rows[i]);
  };

  // When the pointer comes back (into the window, or up from the panel) far from the lens, the lens
  // glides to it (screen y `to`) instead of jumping; pointer moves during the glide retarget it.
  let away = true;
  let glideTo = null;
  const glide = (to) => {
    glideTo = focusFor(to);
    if (glideTimer) return;
    const from = f;
    glideTimer = d3.timer((t) => {
      const k = Math.min(1, t / GLIDE_MS);
      moveLens(from + (glideTo - from) * d3.easeCubicInOut(k));
      follow();
      if (k === 1) { glideTimer.stop(); glideTimer = null; }
    });
  };

  // Only the pointer's up–down position matters, anywhere across the window's width. Below the rows
  // (over the detail panel) the hover and the lens stay where they were, so the panel can be read.
  // Listeners are named, so each re-render replaces the previous chart's.
  d3.select(window)
    .on("pointermove.rows", (event) => {
      if (locked) return;
      let [, py] = d3.pointer(event, svg.node());
      // Over a floating panel (`data-hold`: bookmarks, transcription), as over the detail panel, the hover
      // and the lens stay where they were.
      if (event.target.closest?.("[data-hold]")) { away = true; return; }
      if (py > BOTTOM + MARGIN.bottom) { away = true; return; }
      pointerY = lastPointerY = py;
      const back = away;
      away = false;
      const d = py - (L.v0 + inner);
      if (glideTimer || (back && Math.abs(d) > inner)) return glide(py);
      // The lens stays put while the pointer is near its middle, so the pointer moves across magnified rows.
      // At the chart's top and bottom it stops at the edge, and the pointer goes on to its first or last row.
      if (Math.abs(d) > LENS_STICKY * inner) moveLens(focusFor(py - Math.sign(d) * LENS_STICKY * inner));
      follow();
    });
  // Leaving the window through its top edge selects the first row, through its bottom edge the last
  // (the lens glides there); leaving through a side keeps the current row.
  d3.select(document.documentElement).on("pointerleave.rows", (event) => {
    away = true;
    if (!rows.length || locked) return;
    const { clientX: cx, clientY: cy } = event;
    const edge = Math.min(cy, height - cy, cx, width - cx);
    const to = edge === cy ? TOP : edge === height - cy ? BOTTOM : null;
    if (to == null) return;
    pointerY = lastPointerY = to;
    glide(to);
  });
  // A click acts on the row under the pointer. While the view is locked the hover stays on the pinned row,
  // so the click picks the row itself (the lens hasn't moved), and the pointer's position is kept for the redraw.
  svg.on("click", (event) => {
    const [, py] = d3.pointer(event, svg.node());
    const i = locked ? pick(py) : hoverI;
    if (i == null) return;
    if (locked) pointerY = lastPointerY = py;
    onClick(rows[i]);
  });

  // The up and down arrows move the hovered row by one (with Shift, by ten); the lens slides along once
  // the row leaves its sticky middle. The next mouse move takes the hover back to the pointer (the lens
  // glides there if it is far).
  d3.select(window).on("keydown.rows", (event) => {
    const dir = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!dir || locked || hoverI == null || event.target.closest?.("input") || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    if (glideTimer) { glideTimer.stop(); glideTimer = null; }
    const i = clamp(hoverI + dir * (event.shiftKey ? 10 : 1), 0, rows.length - 1);
    if (on()) {
      // Slide the lens until the row is back within its sticky middle (or the lens reaches an edge).
      for (let n = 0; n < 50 && Math.abs(lens(center(i)) - (L.v0 + inner)) > LENS_STICKY * inner; n++) {
        const nf = clamp(f + Math.sign(lens(center(i)) - (L.v0 + inner)) * ROW, fMin, Math.max(fMin, fMax));
        if (nf === f) break;
        moveLens(nf);
      }
    }
    pointerY = lastPointerY = screenY(i);
    away = true;
    hoverI = i;
    drawHighlight();
    onHover(rows[i]);
  });

  // Hover the row under the pointer's last position (or the middle one).
  follow();
  return { refresh: drawHighlight };
}
