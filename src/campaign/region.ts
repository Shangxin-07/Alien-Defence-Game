import { blocAt, containing } from "../geoscape/blocs";
import { City, nearestCity } from "../geoscape/cities";
import { DEG, distanceKm } from "../geoscape/geo";
import { MissionKind } from "../missions";
import { hashText } from "../tactical/random";
import { travelHours } from "./sightings";
import { createThreat } from "./threat";

export const LOCAL_HOURS = .5;
export const RAPID_GRANT = 75_000;
export const REQUEST_DAYS = 5;
const TOWNS = ["Ashford", "Meridian", "Redbank", "Haven", "Kingswell", "Fairwater", "Newbridge", "Highfield"];
const cache = new Map<string, City>();

/** Fictional relief districts use the game's land polygons, excluding offshore bloc claims.
 * Prefer the same land corridor and avoid overlapping a labelled city. */
export function regionalTown(home: City): City {
  const known = cache.get(home.name);
  if (known) return known;
  const bloc = blocAt(home.lat, home.lon);
  const seed = hashText(home.name);
  let best = -Infinity, town: City | undefined;
  for (const radius of [180, 130, 80, 40, 20]) {
    for (let i = 0; i < 24; i++) {
      const angle = (seed % 360 + i * 15) * DEG;
      const lat = home.lat + radius * Math.sin(angle) / 111;
      const lon = home.lon + radius * Math.cos(angle) / (111 * Math.cos(home.lat * DEG));
      const land = containing(lat, lon);
      if (!land || (bloc && land.id !== bloc.id)) continue;
      const clear = nearestCity({lat, lon}).km;
      const inland = [.25, .5, .75].filter(t =>
        containing(home.lat + (lat - home.lat) * t, home.lon + (lon - home.lon) * t) === land).length;
      const score = inland * 35 + Math.min(radius, clear);
      if (score > best) {
        best = score;
        town = { name: TOWNS[seed % TOWNS.length], lat, lon, tier: 2 };
      }
    }
  }
  if (!town) throw new Error("No regional land near " + home.name);
  cache.set(home.name, town);
  return town;
}

export function newRegion(seed: number) {
  const threat = createThreat((seed ^ 0x312f) >>> 0);
  threat.areas = [threat.areas[0]];
  return { threat, town: undefined as City | undefined, trust: 0, rescuesSinceVolunteer: 0, localAid: "", kind: "evacuation" as MissionKind, agreement: false, nextDay: 0, completed: 0, attempts: 0, report: "" };
}
export type Region = ReturnType<typeof newRegion>;

export function nextRequest(r: Region): MissionKind {
  if (!r.agreement) return "evacuation";
  if (r.threat.areas[0].activity >= 70) return "infestation";
  return (["raid", "sighting", "evacuation"] as const)[(r.completed - 1) % 3];
}

export const regionalHours = (home: City, town = regionalTown(home)) => Math.round(travelHours(distanceKm(home, town), "car") * 10) / 10;
