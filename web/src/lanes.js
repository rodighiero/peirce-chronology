import * as d3 from "d3";
import { SYSTEMS, years, msNumber } from "./common.js";

const COLS_PER_YEAR = 3;
const MARGIN = { top: 8, right: 24, bottom: 28, left: 200 };
const LANE_GAP = 26;

// One lane per system; each unit is a dot stacked over its (first) year in every lane that dates it.
function buildLanes(units) {
  return SYSTEMS.map((system) => {
    const points = [];
    for (const unit of units) {
      const r = system.key === "model"
        ? unit.model && [unit.model.year, unit.model.year]
        : unit.dates[system.key]?.[0];
      if (r) points.push({ unit, system, start: r[0], end: r[1] });
    }
    // Stable order inside each year column: model by confidence, scholars by MS number.
    const order = system.key === "model" ? (p) => -p.unit.model.probability : (p) => msNumber(p.unit.ms);
    d3.groups(points, (p) => p.start).forEach(([, ps]) => {
      ps.sort((a, b) => d3.ascending(order(a), order(b)));
      ps.forEach((p, i) => (p.slot = i));
    });
    const maxRows = Math.ceil(d3.max(d3.rollups(points, (v) => v.length, (p) => p.start), ([, n]) => n) / COLS_PER_YEAR);
    return { system, points, maxRows };
  });
}

let cache = { units: null, lanes: null };

export function renderLanes(chartEl, { units, focused, onHover, onLeave, onClick }) {
  if (cache.units !== units) cache = { units, lanes: buildLanes(units) };
  const lanes = cache.lanes;
  const points = lanes.flatMap((l) => l.points);

  const width = chartEl.clientWidth;
  const x = d3.scaleBand(years, [0, width - MARGIN.left - MARGIN.right]).paddingInner(0.12);
  const cell = Math.max(3, Math.floor(x.bandwidth() / COLS_PER_YEAR));
  const dot = Math.max(2, cell - 1);

  let y0 = MARGIN.top;
  for (const lane of lanes) {
    lane.baseline = y0 + Math.max(lane.maxRows * cell, 2 * cell) + 18;
    y0 = lane.baseline + LANE_GAP;
  }
  const height = y0 - LANE_GAP + MARGIN.bottom;
  const laneOf = new Map(lanes.map((l) => [l.system, l]));

  for (const p of points) {
    const lane = laneOf.get(p.system);
    p.x = MARGIN.left + x(p.start) + (p.slot % COLS_PER_YEAR) * cell;
    p.y = lane.baseline - (Math.floor(p.slot / COLS_PER_YEAR) + 1) * cell;
    p.cx = p.x + dot / 2;
    p.cy = p.y + dot / 2;
  }

  chartEl.innerHTML = "";
  const svg = d3.select(chartEl).append("svg").attr("width", width).attr("height", height);

  svg.append("g").attr("class", "grid").selectAll("line")
    .data(years.filter((y) => y % 10 === 0)).join("line")
    .attr("x1", (d) => MARGIN.left + x(d) - 1).attr("x2", (d) => MARGIN.left + x(d) - 1)
    .attr("y1", MARGIN.top).attr("y2", height - MARGIN.bottom);
  svg.append("g").attr("class", "axis")
    .attr("transform", `translate(${MARGIN.left},${height - MARGIN.bottom})`)
    .call(d3.axisBottom(x).tickValues(years.filter((y) => y % 5 === 0)).tickSizeOuter(0));

  const lane = svg.append("g").selectAll("g").data(lanes).join("g");
  lane.append("line").attr("stroke", "var(--axis)")
    .attr("x1", MARGIN.left).attr("x2", width - MARGIN.right)
    .attr("y1", (d) => d.baseline + 0.5).attr("y2", (d) => d.baseline + 0.5);
  lane.append("rect").attr("x", 16).attr("y", (d) => d.baseline - 30)
    .attr("width", 10).attr("height", 10).attr("rx", 2).attr("fill", (d) => d.system.color);
  lane.append("text").attr("class", "lane-label").attr("x", 32).attr("y", (d) => d.baseline - 21)
    .text((d) => d.system.label);
  lane.append("text").attr("class", "lane-count").attr("x", 32).attr("y", (d) => d.baseline - 6)
    .text((d) => `${d.points.length} units`);

  const links = svg.append("g");

  svg.append("g").selectAll("rect").data(points).join("rect")
    .attr("class", (p) => `dot${p.end > p.start ? " range" : ""}`)
    .attr("x", (p) => p.x).attr("y", (p) => p.y)
    .attr("width", dot).attr("height", dot).attr("rx", Math.min(2, dot / 3))
    .attr("fill", (p) => p.system.color)
    .attr("stroke", (p) => (p.end > p.start ? p.system.color : null));

  const ring = svg.append("rect").attr("class", "hover-ring")
    .attr("width", dot + 4).attr("height", dot + 4).attr("rx", 3).attr("visibility", "hidden");

  // Focus: highlight the units' dots in every lane and join them across lanes.
  svg.classed("has-focus", focused.size > 0);
  svg.selectAll(".dot").classed("focus", (p) => focused.has(p.unit.id));
  if (focused.size > 0 && focused.size <= 50) {
    const hits = points.filter((p) => focused.has(p.unit.id));
    for (const ps of d3.group(hits, (p) => p.unit.id).values()) {
      if (ps.length > 1) links.append("path").attr("class", "link").attr("d", d3.line()(ps.map((p) => [p.cx, p.cy])));
    }
    const span = (p, a, b) => links.append("line").attr("class", "span")
      .attr("x1", MARGIN.left + x(a)).attr("x2", MARGIN.left + x(b) + x.bandwidth())
      .attr("y1", laneOf.get(p.system).baseline + 6).attr("y2", laneOf.get(p.system).baseline + 6);
    for (const p of hits) {
      links.append("circle").attr("class", "hover-ring").attr("cx", p.cx).attr("cy", p.cy).attr("r", 6);
      if (p.system.key === "model") span(p, ...p.unit.model.range);
      else if (p.end > p.start) span(p, p.start, p.end);
    }
  }

  // Nearest-point hover so hit targets are larger than the tiny marks.
  const delaunay = d3.Delaunay.from(points, (p) => p.cx, (p) => p.cy);
  const nearest = (event) => {
    const [mx, my] = d3.pointer(event);
    const p = points[delaunay.find(mx, my)];
    return p && Math.hypot(p.cx - mx, p.cy - my) < cell * 2.5 ? p : null;
  };
  svg
    .on("pointermove", (event) => {
      const p = nearest(event);
      if (!p) { ring.attr("visibility", "hidden"); return onLeave(); }
      ring.attr("x", p.x - 2).attr("y", p.y - 2).attr("visibility", "visible");
      onHover(p.unit, p.system, event);
    })
    .on("pointerleave", () => { ring.attr("visibility", "hidden"); onLeave(); })
    .on("click", (event) => { const p = nearest(event); if (p) onClick(p.unit); });

  return { rowTop: () => null };
}
