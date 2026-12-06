import * as d3 from "d3";

export const FIRST_YEAR = 1849;
export const LAST_YEAR = 1914;
export const years = d3.range(FIRST_YEAR, LAST_YEAR + 1);

// Dating systems, in display order. Colors are defined in style.css: red for the model, quiet tones for the human datings.
export const SYSTEMS = [
  { key: "irvine", label: "Irvine", short: "Irvine", color: "var(--irvine)" },
  { key: "kloesel", label: "Kloesel", short: "Kloesel", color: "var(--kloesel)" },
  { key: "houghton", label: "Houghton catalogue", short: "Houghton", color: "var(--houghton)" },
  { key: "logic", label: "Logic Notebook (MS 339)", short: "Logic Notebook", color: "var(--logic)" },
  { key: "model", label: "MAD-P (Lorenzo's model)", short: "MAD-P", color: "var(--model)" },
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
