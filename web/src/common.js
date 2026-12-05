import * as d3 from "d3";

export const FIRST_YEAR = 1849;
export const LAST_YEAR = 1914;
export const years = d3.range(FIRST_YEAR, LAST_YEAR + 1);

// Dating systems, in display order. Colors are categorical slots 1–5.
export const SYSTEMS = [
  { key: "irvine", label: "Irvine", color: "var(--series-1)" },
  { key: "kloesel", label: "Kloesel", color: "var(--series-2)" },
  { key: "houghton", label: "Houghton catalogue", color: "var(--series-3)" },
  { key: "logic", label: "Logic Notebook (MS 339)", color: "var(--series-4)" },
  { key: "model", label: "MAD-P (Lorenzo's model)", color: "var(--series-5)" },
];

export const fmtRange = ([a, b]) => (a === b ? `${a}` : `${a}–${b}`);
export const msNumber = (ms) => +ms.replace(/\D/g, "") || 0;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Every date a unit has, one entry per system and range: {system, start, end}.
export function marksFor(unit) {
  const marks = [];
  for (const system of SYSTEMS) {
    if (system.key === "model") {
      if (unit.model) marks.push({ system, start: unit.model.year, end: unit.model.year });
    } else {
      for (const [start, end] of unit.dates[system.key] ?? []) marks.push({ system, start, end });
    }
  }
  return marks;
}

// Human-readable date for one system, or null.
export function describe(unit, key) {
  if (key === "model") {
    return unit.model
      ? `${unit.model.year} (p = ${unit.model.probability.toFixed(2)}), 80% in ${fmtRange(unit.model.range)}`
      : null;
  }
  return unit.dates[key]?.map(fmtRange).join(", ") ?? null;
}

// Scholarly spread in years (0 when all scholarly dates agree or there is only one).
export function scholarSpread(unit) {
  const ys = marksFor(unit)
    .filter((m) => m.system.key !== "model")
    .flatMap((m) => [m.start, m.end]);
  return ys.length ? d3.max(ys) - d3.min(ys) : 0;
}

export function legend(container) {
  const el = document.createElement("div");
  el.className = "legend";
  el.innerHTML = SYSTEMS.map((s) => {
    return `<span><svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true">
      <rect x="-1.5" y="-5" width="3" height="10" fill="${s.color}"/></svg>${s.label}</span>`;
  }).join("");
  container.append(el);
}
