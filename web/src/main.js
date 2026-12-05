import * as d3 from "d3";
import "./style.css";
import { SYSTEMS, FIRST_YEAR, LAST_YEAR, fmtRange, msNumber, esc, describe } from "./common.js";
import { renderRows, SORTS, FILTERS } from "./rows.js";
import { renderLanes } from "./lanes.js";

const $ = (id) => document.getElementById(id);
const chartEl = $("chart");
const tooltip = $("tooltip");
const detail = $("detail");
const search = $("search");
const matchCount = $("match-count");
const sortEl = $("sort");
const filterEl = $("filter");

const state = { view: "rows", sort: "first", filter: "all" };
let units = [];
let focused = new Set();
let view = null;

for (const [k, v] of Object.entries(SORTS)) {
  let parent = sortEl;
  if (v.group) {
    parent = [...sortEl.querySelectorAll("optgroup")].find((g) => g.label === v.group);
    if (!parent) sortEl.append((parent = Object.assign(document.createElement("optgroup"), { label: v.group })));
  }
  parent.append(new Option(v.label, k));
}
for (const [k, v] of Object.entries(FILTERS)) filterEl.add(new Option(v.label, k));

function render() {
  const opts = { units, focused, sort: state.sort, filter: state.filter, onHover: showTooltip, onLeave: hideTooltip, onClick: selectUnit };
  view = (state.view === "rows" ? renderRows : renderLanes)(chartEl, opts);
  document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === state.view));
  document.querySelectorAll(".rows-only").forEach((el) => (el.hidden = state.view !== "rows"));
}

function showTooltip(unit, system, event) {
  const lines = SYSTEMS.map((s) => [s, describe(unit, s.key)]).filter(([, d]) => d)
    .map(([s, d]) => {
      const text = `${esc(s.label)}: ${esc(d)}`;
      return `<div class="tt-row"><span class="swatch" style="background:${s.color}"></span>${s === system ? `<b>${text}</b>` : text}</div>`;
    }).join("");
  tooltip.innerHTML = `<strong>${esc(unit.ms)} · ${esc(unit.title)}</strong>${lines}
    <span class="muted">${esc(unit.shelfmark)} · ${unit.pages} pages · click for details</span>`;
  tooltip.hidden = false;
  tooltip.style.left = `${Math.min(event.clientX + 14, window.innerWidth - tooltip.offsetWidth - 8)}px`;
  const top = event.clientY + 14;
  tooltip.style.top = `${top + tooltip.offsetHeight > window.innerHeight ? event.clientY - tooltip.offsetHeight - 10 : top}px`;
}

function hideTooltip() {
  tooltip.hidden = true;
}

function selectUnit(unit) {
  hideTooltip();
  focused = new Set([unit.id]);
  render();
  const rows = SYSTEMS.map((s) => {
    const value = describe(unit, s.key);
    return `<dt><span class="swatch" style="background:${s.color}"></span>${s.label}</dt>
      <dd>${value ? esc(value) : '<span class="muted">—</span>'}</dd>`;
  }).join("");
  const assigned = unit.assigned
    ? `Assigned date ${fmtRange([unit.assigned.start, unit.assigned.end])} from ${esc(unit.assigned.source)}.`
    : "No date in the catalogues.";
  detail.innerHTML = `<button class="close" type="button">Close</button>
    <h2>${esc(unit.ms)} · ${esc(unit.title)}</h2>
    <div class="muted">${esc(unit.shelfmark)} · ${unit.pages} pages · ${unit.split} · ${assigned}</div>
    <dl>${rows}</dl>
    <div id="prob"></div>`;
  detail.hidden = false;
  detail.querySelector(".close").addEventListener("click", clearFocus);
  if (unit.model) drawProbabilities(unit.model);
}

function clearFocus() {
  focused = new Set();
  detail.hidden = true;
  search.value = "";
  matchCount.textContent = "";
  render();
}

function drawProbabilities(model) {
  const w = Math.min(640, detail.clientWidth - 40);
  const h = 120;
  const m = { top: 8, right: 8, bottom: 22, left: 36 };
  const data = model.probs.map((p, i) => [model.first + i, p]);
  const x = d3.scaleLinear([FIRST_YEAR, LAST_YEAR], [m.left, w - m.right]);
  const y = d3.scaleLinear([0, d3.max(data, (d) => d[1])], [h - m.bottom, m.top]).nice();
  const svg = d3.select("#prob").append("svg").attr("class", "prob").attr("width", w).attr("height", h)
    .attr("aria-label", "MAD-P probability for each year");
  svg.append("rect").attr("class", "band")
    .attr("x", x(model.range[0] - 0.5)).attr("width", x(model.range[1] + 0.5) - x(model.range[0] - 0.5))
    .attr("y", m.top).attr("height", h - m.top - m.bottom);
  svg.append("path").attr("class", "area").attr("d", d3.area().x((d) => x(d[0])).y0(y(0)).y1((d) => y(d[1]))(data));
  svg.append("path").attr("class", "line").attr("d", d3.line().x((d) => x(d[0])).y((d) => y(d[1]))(data));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h - m.bottom})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(8).tickSizeOuter(0));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(3).tickFormat(d3.format(".0%")).tickSizeOuter(0));
}

function onSearch() {
  const q = search.value.trim().toLowerCase();
  detail.hidden = true;
  if (!q) return clearFocus();
  const norm = (s) => s.toLowerCase().replace(/[\s-]/g, "");
  const hits = units.filter((u) => norm(u.ms) === norm(q) || u.title.toLowerCase().includes(q));
  focused = new Set(hits.map((u) => u.id));
  matchCount.textContent = `${hits.length} match${hits.length === 1 ? "" : "es"}`;
  if (hits.length === 1) selectUnit(hits[0]);
  else render();
  // In the row view, bring the first hit on screen.
  const tops = hits.map((u) => view.rowTop(u.id)).filter((t) => t != null);
  if (tops.length) window.scrollTo({ top: Math.min(...tops) - window.innerHeight / 3, behavior: "smooth" });
}

function renderTable() {
  const head = ["MS", "Title", "Pages", ...SYSTEMS.map((s) => s.label)];
  const body = units.map((u) => {
    const cells = SYSTEMS.map((s) => (s.key === "model"
      ? (u.model ? `${u.model.year} (${fmtRange(u.model.range)})` : "")
      : describe(u, s.key) ?? ""));
    return `<tr>${[u.ms, u.title, u.pages, ...cells].map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`;
  });
  $("table").innerHTML = `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
    <tbody>${body.join("")}</tbody></table>`;
}

async function main() {
  const data = await fetch("./timeline.json").then((r) => r.json());
  units = data.units.sort((a, b) => d3.ascending(msNumber(a.ms), msNumber(b.ms)));
  render();

  let lastWidth = chartEl.clientWidth;
  new ResizeObserver(() => {
    if (chartEl.clientWidth !== lastWidth) (lastWidth = chartEl.clientWidth), render();
  }).observe(chartEl);

  window.addEventListener("scroll", hideTooltip, { passive: true });
  search.addEventListener("input", onSearch);
  sortEl.addEventListener("change", () => { state.sort = sortEl.value; render(); });
  filterEl.addEventListener("change", () => { state.filter = filterEl.value; render(); });
  document.querySelectorAll("[data-view]").forEach((b) =>
    b.addEventListener("click", () => { state.view = b.dataset.view; hideTooltip(); render(); }));
  document.addEventListener("keydown", (e) => e.key === "Escape" && clearFocus());
  $("table-view").addEventListener("toggle", (e) => {
    if (e.target.open && !document.querySelector("#table table")) renderTable();
  });
}

main();
