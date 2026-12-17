import type { Outcome } from "../tactical/battle";

export const RECOGNITION_TRUST = 40;
export const WALK_IN_TRUST = 20;
export const NEGLECT = 2;
export const standing = (score: number) => score < 0 ? "Distrusted" : score < WALK_IN_TRUST ? "Unproven" : score < RECOGNITION_TRUST ? "Trusted" : "Proven";
export const signed = (n: number) => n > 0 ? "+" + n : String(n);

export interface TrustEntry {
  day: number;
  subject: string;
  detail: string;
  delta: number;
  total: number;
}

export interface MissionImpact {
  outcome: Outcome | "skipped";
  rescued?: number;
  civilianDeaths?: number;
  turns?: number;
}

/** Pure so a tactical rewind or repeated debrief can preview the same change without applying it. */
export function missionTrust(result: MissionImpact, call: boolean) {
  const saved = result.rescued ?? 0;
  const lost = result.civilianDeaths ?? 0;
  const cleared = result.outcome === "captured" || result.outcome === "killed";
  const answered = call && (result.outcome !== "fled" || saved > 0 || (result.turns ?? 1) > 1);
  const delta = Number(answered) + saved + Number(cleared) - lost;
  const detail = [
    call && (answered ? "Responded +1" : "Immediate withdrawal 0"),
    saved && `Rescued ${saved} +${saved}`,
    cleared && "Threat cleared +1",
    lost && `Civilian deaths ${lost} −${lost}`,
  ].filter(Boolean).join(" · ") || "No confirmed rescues or clearance";
  return { delta, detail };
}
