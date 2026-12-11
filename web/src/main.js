import * as d3 from "d3";
import "./style.css";
import { SYSTEMS, FIRST_YEAR, LAST_YEAR, fmtRange, msNumber, esc, describe } from "./common.js";
import { renderRows } from "./rows.js";

const $ = (id) => document.getElementById(id);
const chartEl = $("chart");
const detail = $("detail"); // the unit
const dating = $("dating"); // its dates and MAD-P's distribution
const bookmarksEl = $("bookmarks");
const reader = $("reader");
const keysEl = $("keys");
const robinList = $("robin-list");
const titleInput = $("title-filter");

let units = [];
let pMax = 1; // the highest per-year probability MAD-P gives any unit
let focused = new Set();
// Which units the chart shows: 0 all, 1 dated only, 2 undated only (the Units panel's buttons).
const FILTERS = [() => true, (u) => u.split !== "undated", (u) => u.split === "undated"];
let filter = 0;
// Robin's classification: the categories picked in the Robin panel (none picked: all of them).
let robinCats = [];
const robinPicked = new Set();
// The title filter: units whose title contains the typed text (case and accents ignored).
const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
let titleQuery = "";
const titleMatch = (u) => !titleQuery || fold(u.title).includes(titleQuery);
const shownBy = (u) => FILTERS[filter](u) && titleMatch(u) && (!robinPicked.size || robinPicked.has(u.robin));
// Bookmarked unit ids (the key B toggles the shown unit), kept in the browser across visits.
const BOOKMARKS_KEY = "peirce-chronology:bookmarks";
const bookmarks = new Set(JSON.parse(localStorage.getItem(BOOKMARKS_KEY) ?? "[]"));
let chart = null;

// While a unit is pinned the view is locked where it is (see `locked` in rows.js).
function render(anchor = null) {
  document.querySelectorAll("[data-filter]").forEach((el) => el.classList.toggle("on", +el.dataset.filter === filter));
  drawRobin();
  // The chart's rows end above the key line at its foot.
  const bottom = window.innerHeight - keysEl.getBoundingClientRect().top;
  // The chart spans the whole window (the lens runs under the side column); its years end left of the column.
  const right = window.innerWidth - $("side").getBoundingClientRect().left + 12;
  const opts = { units: units.filter(shownBy), anchor, locked: pinned != null, focused, bookmarks, bottom, right, onHover: showDetail, onClick: togglePin };
  chart = renderRows(chartEl, opts);
}

function toggleBookmark(unit) {
  if (!unit) return;
  if (!bookmarks.delete(unit.id)) bookmarks.add(unit.id);
  localStorage.setItem(BOOKMARKS_KEY, JSON.stringify([...bookmarks]));
  chart?.refresh();
  shown = undefined;
  showDetail(unit);
  drawBookmarks();
}

// The bookmarks panel (top right, where the chart is empty: rows are sorted by date, so the latest years
// sit low): one line per bookmarked unit in time order, MS number, title, and its date (MAD-P's year in
// red, or the catalogue date). Clicking a line pins that unit and moves the chart to it.
const unitDate = (u) => (u.model ? `<span class="bm-model">${u.model.year}</span>`
  : u.assigned ? fmtRange([u.assigned.start, u.assigned.end]) : "—");
const unitYear = (u) => u.model?.year ?? (u.assigned ? (u.assigned.start + u.assigned.end) / 2 : Infinity);
function drawBookmarks() {
  const list = units.filter((u) => bookmarks.has(u.id))
    .sort((a, b) => d3.ascending(unitYear(a), unitYear(b)) || d3.ascending(msNumber(a.ms), msNumber(b.ms)));
  bookmarksEl.hidden = !list.length;
  bookmarksEl.innerHTML = `<div class="p-title">Bookmarks</div><ol>${list.map((u) =>
    `<li data-id="${esc(u.id)}" class="${u === shown ? "on" : ""}"><b>${esc(u.ms.replace("-", " "))}</b>`
    + `<span class="bm-title">${esc(u.title)}</span><span class="bm-date">${unitDate(u)}</span></li>`).join("")}</ol>`;
}
bookmarksEl.addEventListener("click", (e) => {
  const unit = units.find((u) => u.id === e.target.closest("li")?.dataset.id);
  if (!unit) return;
  // A unit the filters hide: drop the filter that hides it.
  if (!FILTERS[filter](unit)) filter = 0;
  if (robinPicked.size && !robinPicked.has(unit.robin)) robinPicked.clear();
  if (!titleMatch(unit)) (titleInput.value = ""), (titleQuery = "");
  selectUnit(unit, true);
});

// The detail panel always shows a unit: the hovered one (the chart keeps the last hovered row,
// starting in the middle), or the pinned one right after a click.
let pinned = null;
let shown;

const pct = d3.format(".0%");
const swatch = (s) => `<span class="swatch" style="background:${s.color}"></span>`;
const HUMAN = SYSTEMS.filter((s) => s.key !== "model");

// A label/value list, one fact per line.
// Each value also shows whole on hover (its text as a tooltip), since long ones end in an ellipsis.
const facts = (rows) => `<dl>${rows.map(([dt, dd, cls = ""]) => {
  const tip = dd === none ? "" : dd.replace(/<[^>]*>/g, "");
  return `<dt class="${cls}">${dt}</dt><dd class="${cls}"${tip ? ` title="${tip}"` : ""}>${dd}</dd>`;
}).join("")}</dl>`;
const none = '<span class="hint">—</span>';
// A pushpin, beside the Unit panel's title while the shown unit is pinned.
const PIN_ICON = `<svg class="d-pin-icon" viewBox="0 0 16 16" width="12" height="12" role="img" aria-label="Pinned"><title>Pinned</title>
  <path fill="currentColor" d="M10.2 1.3a1 1 0 0 1 1.4 0l3.1 3.1a1 1 0 0 1 0 1.4l-.7.7a1 1 0 0 1-1.1.2l-2.3 2.3.3 2.6a1 1 0 0 1-.3.8l-.7.7a.5.5 0 0 1-.7 0L6.4 10.3l-3.7 3.7a.5.5 0 0 1-.7-.7l3.7-3.7-2.8-2.8a.5.5 0 0 1 0-.7l.7-.7a1 1 0 0 1 .8-.3l2.6.3 2.3-2.3a1 1 0 0 1 .2-1.1z"/></svg>`;

// The panel keeps the same lines in the same places for every unit,
// so moving across the chart only changes values, never the layout.
function showDetail(unit) {
  if (unit === shown) return;
  shown = unit;
  // Space's and B's labels: what they do to the shown unit (pin or unpin, bookmark or unbookmark).
  document.querySelectorAll("[data-pin]").forEach((el) => el.classList.toggle("on", +el.dataset.pin === +(unit === pinned)));
  document.querySelectorAll("[data-mark]").forEach((el) => el.classList.toggle("on", +el.dataset.mark === +bookmarks.has(unit.id)));
  if (!reader.hidden) showTranscription(unit);
  for (const li of bookmarksEl.querySelectorAll("li")) li.classList.toggle("on", li.dataset.id === unit.id);
  const m = unit.model;
  // Two columns: MAD-P (its year in bold red, its probability, and the years it found written in the
  // manuscript: a dateline, the prose; the chart below shows the spread), and the catalogues. The swatches
  // are the legend.
  const model = SYSTEMS.find((s) => s.key === "model");
  const blank = '<span class="swatch"></span>';
  const dates = `<div class="d-cols">${facts([
    [`${swatch(model)}${model.short}`, m ? `<span class="d-model">${m.year}</span>` : none],
    [`${blank}Probability`, m ? pct(m.probability) : none],
    [`${blank}Dateline`, m?.written.dateline.length ? m.written.dateline.join(", ") : none],
    [`${blank}In text`, m?.written.prose.length ? m.written.prose.join(", ") : none],
  ])}${facts(HUMAN.map((s) => {
    const v = describe(unit, s.key);
    return [`${swatch(s)}${s.short}`, v ? esc(v) : none];
  }))}</div>`;
  const status = (unit === pinned ? PIN_ICON : "")
    + (bookmarks.has(unit.id) ? '<span class="d-pin">Bookmarked</span>' : "");
  // The title first, then two columns: Houghton's finding aid in its order (the subseries, i.e.
  // Robin's classification, the container and the item number, Houghton's "(958)" for Robin's MS 958), and
  // the extent with what the dataset adds (microfilm reels, words transcribed). The repository, collection
  // and call number, the same for every unit, head the column.
  const cat = robinCats.find((c) => c.code === unit.robin);
  const item = unit.shelfmark.match(/\(([^)]+)\)\s*$/)?.[1] ?? unit.ms.replace("MS-", "");
  detail.innerHTML = `<div class="p-title">Unit${status}</div><div class="d-id">
      ${facts([["Title", esc(unit.title), "d-wrap"]])}
      <div class="d-cols">
        ${facts([
          ["Subseries", cat ? esc(cat.subseries) : none],
          ["Container", unit.box ? esc(unit.box) : none],
          ["Item", `(${esc(item)})`],
        ])}
        ${facts([
          ["Pages", d3.format(",")(unit.pages)],
          ["Words", unit.words != null ? d3.format(",")(unit.words) : none],
          ["Microfilm", unit.reels.length ? unit.reels.map(esc).join(" · ") : none],
        ])}
      </div>
    </div>`;
  dating.innerHTML = `<div class="p-title">Dating</div><div class="d-dates">${dates}</div>
    <div class="d-third"><div id="prob"></div></div>`;
  drawProbabilities(unit);
}

// The transcription pane (T opens and closes it, Escape closes it): the shown unit's pages, text only,
// following the shown unit while it is open. Each unit's pages are one file, fetched when first needed.
const texts = new Map();
let readerTimer = null;
// The transcription pane's top lines up with the Unit panel's.
const placeReader = () => (reader.style.top = `${detail.getBoundingClientRect().top}px`);
function toggleReader(open = reader.hidden) {
  reader.hidden = !open;
  document.body.classList.toggle("reading", open);
  document.querySelectorAll("[data-read]").forEach((el) => el.classList.toggle("on", +el.dataset.read === +open));
  if (open) (placeReader(), (reader.dataset.unit = ""), showTranscription(shown));
}
function showTranscription(unit) {
  if (!unit || reader.dataset.unit === unit.id) return;
  reader.dataset.unit = unit.id;
  reader.innerHTML = `<div class="p-title">Transcription · ${unit.pages} page${unit.pages === 1 ? "" : "s"}</div>
    <div class="r-body"><div class="r-pages hint">…</div></div>`;
  // Hovering across the chart changes the unit quickly: wait until it settles.
  clearTimeout(readerTimer);
  readerTimer = setTimeout(async () => {
    if (!texts.has(unit.id)) {
      texts.set(unit.id, fetch(`./transcriptions/${encodeURIComponent(unit.id)}.json`)
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status))).catch(() => null));
    }
    const pages = await texts.get(unit.id);
    if (reader.dataset.unit !== unit.id) return;
    const el = reader.querySelector(".r-pages");
    el.classList.remove("hint");
    el.innerHTML = pages ? pages.map(([, text]) =>
      `<section><p>${esc(text)}</p></section>`).join("")
      : '<span class="hint">No transcription found.</span>';
  }, 120);
}

// Space (or a click on a row) pins the unit, or unpins it if it is the pinned one.
function togglePin(unit) {
  if (!unit) return;
  if (unit !== pinned) return selectUnit(unit);
  pinned = null;
  focused = new Set();
  render();
  shown = undefined;
  showDetail(unit);
}

// The Robin panel (bottom left, where the chart is empty: early years sit high): one line per category
// with its number of units under the Units filter. Clicking a line adds it to the filter or removes it;
// "All" clears it. The chart stays at the same moment in time, as with the Units panel.
function drawRobin() {
  const count = d3.rollup(units.filter((u) => FILTERS[filter](u) && titleMatch(u)), (v) => v.length, (u) => u.robin);
  robinList.innerHTML = `<div class="d-kicker">Robin classification</div><ol>
    <li data-code="" class="${robinPicked.size ? "" : "on"}"><span>All</span><span class="r-n">${d3.sum(count.values())}</span></li>
    ${robinCats.map((c) => `<li data-code="${esc(c.code)}" class="${robinPicked.has(c.code) ? "on" : ""}">`
      + `<span><i>${esc(c.code)}</i>${esc(c.label)}</span><span class="r-n">${count.get(c.code) ?? 0}</span></li>`).join("")}</ol>`;
}
// The key line's keys can be clicked: a click on a key, or on the label of a line with one key, sends
// that key press (with Shift for "step by ten"), so it does exactly what typing it does.
keysEl.addEventListener("click", (e) => {
  const li = e.target.closest("li");
  const one = li?.querySelectorAll("kbd[data-key]");
  const kbd = e.target.closest("kbd[data-key]") ?? (one?.length === 1 ? one[0] : null);
  if (!kbd) return;
  document.dispatchEvent(new KeyboardEvent("keydown", { key: kbd.dataset.key, shiftKey: "shift" in kbd.dataset, bubbles: true }));
});

// Typing in the title field filters as you type (after a short pause); Escape clears it.
let titleTimer = null;
titleInput.addEventListener("input", () => {
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => {
    const q = fold(titleInput.value.trim());
    if (q !== titleQuery) (titleQuery = q), render(shown);
  }, 150);
});
titleInput.addEventListener("keydown", (e) => {
  if (e.key === "Escape") (titleInput.value = ""), titleInput.dispatchEvent(new Event("input")), titleInput.blur();
  else if (e.key === "Enter") titleInput.blur();
});

// The Units panel: all, dated or undated units, keeping the same moment in time.
$("split").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-filter]");
  if (b && +b.dataset.filter !== filter) (filter = +b.dataset.filter), render(shown);
});

robinList.addEventListener("click", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  const code = li.dataset.code;
  if (!code) robinPicked.clear();
  else if (!robinPicked.delete(code)) robinPicked.add(code);
  render(shown);
});

// `jump`: move the chart to the unit (otherwise it is the hovered row already).
function selectUnit(unit, jump = false) {
  pinned = unit;
  focused = new Set([unit.id]);
  render(jump ? unit : null);
  shown = undefined;
  showDetail(unit);
}

// The model's per-year probabilities, with its most likely year, and the unit's
// catalogue dates as colored ticks under the axis, so the two can be compared on one scale.
function drawProbabilities(unit) {
  const el = $("prob");
  const w = (el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft)) || 320;
  const h = 72; // compact: a 44 px plot over the year axis
  const m = { top: 8, right: 6, bottom: 20, left: 30 };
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
    .call(d3.axisLeft(y).ticks(2).tickFormat(d3.format(".0%")).tickSizeOuter(0));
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

// H opens the shown unit's record in Houghton Library's finding aid (Harvard's persistent link
// for its first catalogue ID) in a new tab.
function openRecord(unit) {
  const id = unit?.catalogue?.[0];
  if (id) window.open(`https://id.lib.harvard.edu/ead/c/${id}/catalog`, "_blank", "noopener");
}

async function main() {
  const data = await fetch("./timeline.json").then((r) => r.json());
  pMax = d3.max(data.units, (u) => (u.model ? d3.max(u.model.probs) : 0)) || 1;
  robinCats = data.robin;
  units = data.units.sort((a, b) => d3.ascending(msNumber(a.ms), msNumber(b.ms)));
  render();
  drawBookmarks();

  // Redraw when the chart's size changes.
  const size = () => `${chartEl.clientWidth}x${chartEl.clientHeight}x${keysEl.offsetHeight}`;
  let lastSize = size();
  new ResizeObserver(() => { if (size() !== lastSize) (lastSize = size()), render(), placeReader(); }).observe(chartEl);
  new ResizeObserver(() => { if (size() !== lastSize) (lastSize = size()), render(); }).observe(keysEl);

  // H opens the shown unit's Houghton record; B bookmarks it (or removes its bookmark); T opens or closes its transcription (Escape closes it); Space pins or unpins it; the Units panel picks all, dated or undated units.
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input")) return; // typing in the title field
    if (e.key === "h" || e.key === "H") openRecord(shown);
    else if (e.key === "b" || e.key === "B") toggleBookmark(shown);
    else if (e.key === "t" || e.key === "T") toggleReader();
    else if (e.key === " ") togglePin(shown);
    else if (e.key === "Escape" && !reader.hidden) toggleReader(false);
    else return;
    e.preventDefault();
  });
}

main();
