import * as d3 from "d3";
import "./style.css";
import { SYSTEMS, FIRST_YEAR, LAST_YEAR, fmtRange, msNumber, esc, describe } from "./common.js";
import { renderRows } from "./rows.js";

const $ = (id) => document.getElementById(id);
const chartEl = $("chart");
const head = $("page-head");
const detail = $("detail");
let query = "";

let units = [];
let pMax = 1; // the highest per-year probability MAD-P gives any unit
let focused = new Set();

function render() {
  // The chart fills the window; its years end above the floating panel at the bottom.
  const bottom = window.innerHeight - head.getBoundingClientRect().top;
  const opts = { units, focused, bottom, onHover: showDetail, onClick: selectUnit };
  renderRows(chartEl, opts);
}

// The detail panel always shows a unit: the hovered one (the chart keeps the last hovered row,
// starting in the middle), or the pinned one right after a click or a search.
let pinned = null;
let shown;

const pct = d3.format(".0%");
const swatch = (s) => `<span class="swatch" style="background:${s.color}"></span>`;
const HUMAN = SYSTEMS.filter((s) => s.key !== "model");

// A label/value list, one fact per line.
const facts = (rows) => `<dl>${rows.map(([dt, dd, cls = ""]) => `<dt>${dt}</dt><dd class="${cls}">${dd}</dd>`).join("")}</dl>`;
const none = '<span class="hint">—</span>';

// The panel keeps the same lines in the same places for every unit,
// so moving across the chart only changes values, never the layout.
function showDetail(unit) {
  if (unit === shown) return;
  shown = unit;
  const m = unit.model;
  // The middle zone mirrors the left one: a small heading, the model's year large in red, its
  // probability and 80% interval on the line below, then one line per catalogue. Its swatches are the legend.
  const dates = `<div class="d-kicker">Estimate</div>
    <div class="d-ms d-year">${m ? m.year : "—"}</div>
    <div class="d-estimate">${m ? `${pct(m.probability)} likely · 80% within ${fmtRange(m.range)}` : ""}</div>
    ${facts(HUMAN.map((s) => {
      const v = describe(unit, s.key);
      return [`${swatch(s)}${s.short}`, v ? esc(v) : none];
    }))}`;
  const status = unit === pinned ? '<span class="d-pin">Pinned</span>' : "";
  const assigned = unit.assigned ? `${fmtRange([unit.assigned.start, unit.assigned.end])} (${esc(unit.assigned.source)})` : none;
  detail.innerHTML = `<div class="d-id">
      <div class="d-kicker">${status}${esc(unit.shelfmark)} · ${unit.pages} page${unit.pages === 1 ? "" : "s"}</div>
      <div class="d-ms">${esc(unit.ms.replace("-", " "))}</div>
      <div class="d-fulltitle">${esc(unit.title)}</div>
      ${facts([
        ["Catalogue date", assigned],
      ])}
    </div>
    <div class="d-dates">${dates}</div>
    <div class="d-third"><div class="d-kicker">Distribution</div><div id="prob"></div></div>`;
  drawProbabilities(unit);
}

function selectUnit(unit) {
  pinned = unit;
  focused = new Set([unit.id]);
  render();
  shown = undefined;
  showDetail(unit);
}

function clearFocus() {
  pinned = null;
  focused = new Set();
  query = "";
  shown = undefined;
  render(); // the chart reports its hovered row
}

// The model's per-year probabilities, with its most likely year, and the unit's
// catalogue dates as colored ticks under the axis, so the two can be compared on one scale.
function drawProbabilities(unit) {
  const el = $("prob");
  const w = (el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft)) || 320;
  const h = 98; // the panel's 112 px minus the heading line
  const m = { top: 10, right: 6, bottom: 20, left: 30 };
  const model = unit.model;
  const data = model ? model.probs.map((p, i) => [model.first + i, p]) : [];
  const x = d3.scaleLinear([FIRST_YEAR, LAST_YEAR], [m.left, w - m.right]);
  // The same probability scale for every unit (up to the dataset's highest), so heights compare across units.
  const y = d3.scaleLinear([0, pMax], [h - m.bottom, m.top]).nice();
  const svg = d3.select(el).append("svg").attr("class", "prob").attr("width", w).attr("height", h)
    .attr("aria-label", "MAD-P probability for each year, with the catalogue dates below");
  if (model) {
    svg.append("path").attr("class", "area").attr("d", d3.area().x((d) => x(d[0])).y0(y(0)).y1((d) => y(d[1]))(data));
    svg.append("path").attr("class", "line").attr("d", d3.line().x((d) => x(d[0])).y((d) => y(d[1]))(data));
    svg.append("line").attr("class", "peak").attr("x1", x(model.year)).attr("x2", x(model.year))
      .attr("y1", y(model.probability)).attr("y2", h - m.bottom);
  }
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h - m.bottom})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(w < 260 ? 4 : 8).tickSizeOuter(0));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(3).tickFormat(d3.format(".0%")).tickSizeOuter(0));
  // Catalogue dates: a vertical colored line across the plot at each dated year; a range gets a line
  // at each end and a faint fill between. Drawn under the axes, over the model's curve.
  const spans = HUMAN.flatMap((s) => (unit.dates[s.key] ?? []).map(([a, b]) => ({ s, a, b })));
  const cat = svg.insert("g", ".axis").attr("class", "cat");
  cat.selectAll("rect").data(spans.filter((d) => d.b > d.a)).join("rect")
    .attr("x", (d) => x(d.a)).attr("width", (d) => x(d.b) - x(d.a))
    .attr("y", m.top).attr("height", h - m.top - m.bottom)
    .attr("fill", (d) => d.s.color).attr("fill-opacity", 0.15);
  cat.selectAll("line").data(spans.flatMap((d) => (d.b > d.a ? [{ ...d, yr: d.a }, { ...d, yr: d.b }] : [{ ...d, yr: d.a }])))
    .join("line")
    .attr("x1", (d) => x(d.yr)).attr("x2", (d) => x(d.yr))
    .attr("y1", m.top).attr("y2", h - m.bottom)
    .attr("stroke", (d) => d.s.color).attr("stroke-width", 2);
}

// Enter opens the shown unit's record in Houghton Library's finding aid (Harvard's persistent link
// for its first catalogue ID) in a new tab.
function openRecord(unit) {
  const id = unit?.catalogue?.[0];
  if (id) window.open(`https://id.lib.harvard.edu/ead/c/${id}/catalog`, "_blank", "noopener");
}

function onSearch() {
  const q = query.trim().toLowerCase();
  if (!q) return clearFocus();
  const norm = (s) => s.toLowerCase().replace(/[\s-]/g, "");
  const hits = units.filter((u) => norm(u.ms) === norm(q) || u.title.toLowerCase().includes(q));
  focused = new Set(hits.map((u) => u.id));
  if (hits.length === 1) return selectUnit(hits[0]);
  shown = undefined;
  render(); // the chart reports its hovered row
}

async function main() {
  const data = await fetch("./timeline.json").then((r) => r.json());
  pMax = d3.max(data.units, (u) => (u.model ? d3.max(u.model.probs) : 0)) || 1;
  units = data.units.sort((a, b) => d3.ascending(msNumber(a.ms), msNumber(b.ms)));
  render();

  // Redraw when the window or the header's height changes.
  const size = () => `${chartEl.clientWidth}x${chartEl.clientHeight}x${head.offsetHeight}`;
  let lastSize = size();
  const onResize = () => { if (size() !== lastSize) (lastSize = size()), render(); };
  new ResizeObserver(onResize).observe(chartEl);
  new ResizeObserver(onResize).observe(head);

  // There is no search field: typing anywhere searches (the matches are highlighted). Backspace deletes, Escape clears.
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") return clearFocus();
    if (e.key === "Enter") return openRecord(shown);
    if (e.key === "Backspace") query = query.slice(0, -1);
    else if (e.key.length === 1 && (query || e.key !== " ")) query += e.key;
    else return;
    e.preventDefault();
    onSearch();
  });
}

main();
