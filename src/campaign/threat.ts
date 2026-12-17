import { hashText, mulberry32 } from "../tactical/random";
import { standing } from "./trust";

/** Stable indices also anchor sites to the six positions on the city schematic. */
export const AREAS = ["Mill End", "Northgate", "Church Hill", "East Market", "Riverside", "Bridge Ward"];
export const areaOf = (item: { area?: number; id: number }) => item.area ?? (item.id - 1) % AREAS.length;
export const LEVELS = ["Low", "Guarded", "Elevated", "High", "Severe"];
export type Source = "Opening night" | "Witness" | "Local contacts" | "Scouts" | "Supply team" | "Patrol" | "Battle" | "Investigation";
export interface Evidence {
  day: number;
  source: Source;
  estimate: number;
  error: number;
}
export interface Neighbourhood {
  activity: number;
  reports: Evidence[];
}
export interface ThreatState {
  seed: number;
  areas: Neighbourhood[];
}
export function createThreat(seed: number): ThreatState {
  const rand = mulberry32(seed);
  return { seed, areas: AREAS.map(() => ({ activity: 18 + Math.floor(rand() * 60), reports: [] })) };
}

const clamp = (n: number) => Math.min(100, Math.max(0, n));
const local = (s: Source) => s === "Witness" || s === "Local contacts";

/** Record only what could be learned then. Opening the UI never rolls new observations. */
export function observe(state: ThreatState, area: number, source: Source, day: number, trust: number) {
  const district = state.areas[area];
  const tier = standing(trust);
  if (local(source) && (tier === "Distrusted" || tier === "Unproven")) return;
  const error = (local(source) ? 26 : source === "Supply team" ? 21 : 15) -
    (tier === "Proven" ? 8 : tier === "Trusted" ? 4 : 0);
  const rand = mulberry32(hashText([state.seed, area, source, day].join("/")));
  const estimate = clamp(district.activity + Math.round((2 * rand() - 1) * error));
  // Multiple teams on the same street cannot corroborate their own report.
  district.reports = [{ day, source, estimate, error }, ...district.reports.filter(r =>
    r.day !== day || r.source !== source)].slice(0, 12);
}

/** Even an unobserved neighbourhood changes. Contacts report on only part of the city. */
export function activityDay(state: ThreatState, day: number, trust: number) {
  const rand = mulberry32(hashText(state.seed + "/day/" + day));
  for (const area of state.areas) {
    const drift = area.activity < 25 ? 1 : area.activity > 75 ? -1 : 0;
    area.activity = clamp(area.activity + Math.floor(rand() * 9) - 4 + drift);
  }
  const period = standing(trust) === "Proven" ? 1 : 3;
  if (day % period === 0) observe(state, (Math.floor(day / period) + state.seed) % state.areas.length, "Local contacts", day, trust);
}

/** Hotter areas generate more of the city's calls. Even a quiet area can have an incident. */
export function incidentArea(state: ThreatState, id: number) {
  const weights = state.areas.map(a => 10 + a.activity);
  let pick = mulberry32(hashText(state.seed + "/call/" + id))() * weights.reduce((a,b) => a + b, 0);
  return weights.findIndex(w => (pick -= w) < 0);
}

export function incident(state: ThreatState, area: number, delta: number) {
  const d = state.areas[area];
  d.activity = clamp(d.activity + delta);
}

/** The assessment deliberately has no access to the live simulation value. */
export function assess(reports: Evidence[], day: number, trust: number) {
  const last = reports[0];
  const age = last ? Math.max(0, day - last.day) : Infinity;
  const previous = reports.slice(1).find(r => last.day - r.day <= 5);
  const conflict = !!previous && Math.abs(previous.estimate - last.estimate) > previous.error + last.error;
  const stale = age >= 4;
  if (!last || age >= 10) return { label: "Unknown", tone: "unknown", confidence: "None", age, stale, conflict: false, trend: "" };
  const agrees = previous && !conflict && Math.abs(previous.estimate - last.estimate) <= 12;
  const error = Math.max(6, last.error + age * 4 + (conflict ? 15 : agrees ? -5 : 0));
  const band = (v: number) => Math.min(4, Math.floor(clamp(v) / 20));
  const lo = band(last.estimate - error), hi = band(last.estimate + error);
  const label = lo === hi ? "Likely " + LEVELS[lo] : LEVELS[lo] + " – " + LEVELS[hi];
  const confidence = stale || conflict || error >= 20 ? "Low" : error <= 10 && agrees ? "High" : "Moderate";
  const baseline = reports.find(r => r.day < last.day && last.day - r.day <= 7);
  let trend = "";
  if (standing(trust) === "Proven" && baseline && !stale && !conflict) {
    const change = last.estimate - baseline.estimate;
    trend = Math.abs(change) < 12 ? "No clear shift" : change > 0 ? "Likely rising" : "Likely falling";
  }
  return { label, tone: stale ? "unknown" : "band" + band(last.estimate), confidence, age, stale, conflict, trend };
}
