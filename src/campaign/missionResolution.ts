import { MISSIONS, MissionKind } from "../missions";
import type { AmbushResult } from "./campaign";

/** A missing result means the team withdrew before engaging. */
export function resolveMission(kind?: MissionKind, result?: AmbushResult) {
  const won = result?.outcome === "killed" || result?.outcome === "captured";
  const evac = kind === "evacuation";
  const relay = kind === "raid" && !!result?.commanderDown && result.outcome === "fled" && result.people.length > 0;
  const rescued = result?.rescued ?? 0;
  const success = evac ? rescued > 0 : won || relay;
  const rules = MISSIONS[kind ?? "sighting"];
  const activity = relay ? MISSIONS.raid.onDisruption : won ? rules.onClear : rules.onFailure;
  return { won, evac, relay, rescued, success, activity };
}
