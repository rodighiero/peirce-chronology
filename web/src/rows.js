import * as d3 from "d3";
import { SYSTEMS, years, marksFor, msNumber, scholarSpread, legend } from "./common.js";

const ROW = 4; // 3 px tick + 1 px gap
const TICK = { w: 2, h: 3 };
const MARGIN = { left: 24, right: 24 };

// Every year a unit's crosses sit on (a range counts as its first and last year).
const markYears = (u) => marksFor(u).flatMap((m) => (m.end > m.start ? [m.start, m.end] : [m.start]));

export const SORTS = {
  first: { label: "First dating", key: (u) => d3.min(markYears(u)) },
  last: { label: "Last dating", key: (u) => d3.max(markYears(u)) },
  average: { label: "Average dating", key: (u) => d3.mean(markYears(u)) },
  // One sort per dating system: its earliest year; units it doesn't date go last.
  ...Object.fromEntries(SYSTEMS.map((s) => [s.key, {
    label: `${s.label} dating`,
    group: "By dating system",
    key: (u) => d3.min(marksFor(u).filter((m) => m.system === s), (m) => m.start) ?? Infinity,
  }])),
};

export const FILTERS = {
  all: { label: "All units", test: () => true },
  multi: { label: "Dated by 2+ systems", test: (u) => new Set(marksFor(u).map((m) => m.system.key)).size > 1 },
  disagree: { label: "Scholars disagree", test: (u) => scholarSpread(u) > 0 },
  model: { label: "Model only", test: (u) => !!u.model },
};

// One row per unit; each system's date is a shaped, colored mark on that row.
export function renderRows(chartEl, { units, focused, sort, filter, onHover, onLeave, onClick }) {
  const rows = units
    .filter(FILTERS[filter].test)
    .sort((a, b) => d3.ascending(SORTS[sort].key(a), SORTS[sort].key(b))
      || d3.ascending(SORTS.first.key(a), SORTS.first.key(b))
      || d3.ascending(msNumber(a.ms), msNumber(b.ms)));

  const width = chartEl.clientWidth;
  const x = d3.scaleBand(years, [MARGIN.left, width - MARGIN.right]).paddingInner(0.1);
  const slot = x.bandwidth() / SYSTEMS.length;
  // Each system has its own sub-slot inside the year band, so same-year marks sit side by side.
  // Rounded to whole pixels so the 2 px ticks stay sharp.
  const markX = (m) => Math.round(x(m.start) + slot * (SYSTEMS.indexOf(m.system) + 0.5));
  const height = rows.length * ROW;

  chartEl.innerHTML = "";
  const head = document.createElement("div");
  head.className = "sticky-head";
  chartEl.append(head);
  legend(head);
  const count = document.createElement("div");
  count.className = "muted row-count";
  count.textContent = `${rows.length} units shown`;
  head.append(count);

  const axis = d3.select(head).append("svg").attr("width", width).attr("height", 22);
  axis.append("g").attr("class", "axis").attr("transform", "translate(0,20)")
    .call(d3.axisTop(x).tickValues(years.filter((y) => y % 5 === 0)).tickSizeOuter(0));

  const svg = d3.select(chartEl).append("svg").attr("class", "rows").attr("width", width).attr("height", height);

  svg.append("g").attr("class", "grid").selectAll("line")
    .data(years.filter((y) => y % 10 === 0)).join("line")
    .attr("x1", (d) => x(d) - 1).attr("x2", (d) => x(d) - 1).attr("y1", 0).attr("y2", height);

  const band = svg.append("rect").attr("class", "row-band").attr("x", 0).attr("width", width)
    .attr("height", ROW).attr("visibility", "hidden");

  const hasFocus = focused.size > 0;
  const row = svg.append("g").selectAll("g").data(rows).join("g")
    .attr("class", (u) => `unit${hasFocus && focused.has(u.id) ? " focus" : ""}`)
    .attr("transform", (u, i) => `translate(0,${i * ROW})`);
  svg.classed("has-focus", hasFocus);

  row.filter((u) => hasFocus && focused.has(u.id)).append("rect").attr("class", "row-focus")
    .attr("x", 0).attr("width", width).attr("y", 0).attr("height", ROW);

  row.each(function (u) {
    const g = d3.select(this);
    // A range of years gets a mark at each end.
    const marks = marksFor(u).flatMap((m) => (m.end > m.start ? [m, { ...m, start: m.end }] : [m]));
    // Gray line from the first mark to the last; a single mark gets no line.
    const [x1, x2] = d3.extent(marks, markX);
    if (x2 > x1) g.append("line").attr("class", "track").attr("x1", x1).attr("x2", x2).attr("y1", 1.5).attr("y2", 1.5);
    // Each date is a vertical tick, 2 px wide and 3 px tall, centered on the line.
    g.selectAll("rect.mark").data(marks).join("rect").attr("class", "mark")
      .attr("x", (m) => markX(m) - TICK.w / 2).attr("y", 0)
      .attr("width", TICK.w).attr("height", TICK.h)
      .attr("fill", (m) => m.system.color);
  });

  const at = (event) => rows[Math.floor(d3.pointer(event)[1] / ROW)];
  svg
    .on("pointermove", (event) => {
      const u = at(event);
      if (!u) return;
      band.attr("y", rows.indexOf(u) * ROW).attr("visibility", "visible");
      onHover(u, null, event);
    })
    .on("pointerleave", () => { band.attr("visibility", "hidden"); onLeave(); })
    .on("click", (event) => { const u = at(event); if (u) onClick(u); });

  // Page y of a unit's row, for scrolling search hits into view.
  return {
    rowTop(id) {
      const i = rows.findIndex((u) => u.id === id);
      return i < 0 ? null : svg.node().getBoundingClientRect().top + window.scrollY + i * ROW;
    },
  };
}
