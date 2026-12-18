import { Bonds, loadBonds } from "./bonds";
import { Guide, loadGuide, syncGuide } from "./guide";
import { Advisers, newAdvisers, syncAdvisers, subjects, voices, voiceOf } from "./advisers";
import { assignPortraits } from "../tactical/portraits";
import { Politics, newPolitics } from "./politics";
import { Region, newRegion } from "./region";
import { Community, newCommunity, validateCommunity } from "./community";
import { MISSIONS } from "../missions";
import type { TrustEntry } from "./trust";
import { CALM_DAYS, DELIVERY_DAYS, Recovery, newRecovery } from "./recovery";
import { AREAS, ThreatState, areaOf, createThreat } from "./threat";
import { CITIES } from "../geoscape/cities";
import { genderFor } from "../tactical/gender";
import { BaseLayout, SavedBase } from "../base/layout";
import type { Habits } from "../tactical/adapt";
import type { RaceId } from "../tactical/aliens";
import { GEAR, Stores, emptyStores, legacyKit } from "./armoury";
import type { BaseRecord, Campaign, PrologueRecord } from "./campaign";
import type { Candidate, Pledge } from "./recruit";
import { SURVIVAL, Survival, Place, Run, START_SUPPLIES, Supplies, Traded, emptySupplies, startPlaces } from "./scavenge";
import type { Call, Vehicle } from "./sightings";
import { LIAISON, Person, settle } from "./staff";
import type { ResearchState } from "./tech";
import { buildRate, deriveStats, inferProfile, researchAptitude } from "../tactical/attributes";
import { Departed, fillRecord } from "./record";

/** Version two starts with a player-selected home city. */
export const SAVE_VERSION = 2;
export interface SavedCampaign {
  version: typeof SAVE_VERSION;
  randomState?: number;
  /** Missing in saves from before scavenging existed. */
  supplies?: Supplies;
  runs?: Run[];
  nextRun?: number;
  /** Missing in saves from before places held a fixed stock. */
  places?: Place[];
  nextPlace?: number;
  trophies?: string[];
  candidates?: Candidate[];
  pledges?: Pledge[];
  kills?: number;
  encounters?: Partial<Record<RaceId, number>>;
  learned?: Partial<Record<RaceId, Habits>>;
  nextCandidate?: number;
  market?: Record<Traded, number>;
  calls?: Call[];
  vehicles?: Vehicle[];
  nextCall?: number;
  nextVehicle?: number;
  crops?: Record<string, number>;
  /** Missing in saves from before the armoury existed. */
  armoury?: Partial<Stores>;
  looseClips?: number;
  homeCity?: string;
  threat?: ThreatState;
  recovery?: Recovery[];
  community?: Community;
  region?: Region;
  politics?: Politics;
  advisers?: Advisers;
  guide?: Guide;
  bonds?: Bonds;
  survival?: Survival;
  localAid?: string;
  trust?: number;
  recognitionDay?: number;
  recognitionPending?: boolean;
  trustLog?: TrustEntry[];
  reliefDay?: number;
  rescuesSinceVolunteer?: number;
  prologue?: PrologueRecord | null;
  /** Missing in saves from before staff existed. */
  staff?: Person[];
  research?: ResearchState;
  nextPerson?: number;
  /** Missing in saves from before service records were kept. */
  gone?: Departed[];
  time: number;
  funds: number;
  nextId: number;
  bases: (Omit<BaseRecord, "layout"> & { layout: SavedBase })[];
}

export function toSave(c: Campaign): SavedCampaign {
  syncGuide(c);
  if (c.staff.length || c.advisers.posts.combat) syncAdvisers(c);
  return {
    version: SAVE_VERSION,
    randomState: c.random.state,
    time: c.time,
    funds: c.funds,
    nextId: c.ids.base,
    homeCity: c.homeCity?.name,
    threat: c.threat,
    recovery: c.recovery,
    community: c.community,
    politics: c.politics,
    advisers: c.advisers,
    guide: c.guide,
    bonds: c.bonds,
    region: { ...c.region, town: c.town },
    survival: c.survival,
    localAid: c.localAid,
    trust: c.trust,
    recognitionDay: c.recognitionDay,
    recognitionPending: c.recognitionPending,
    trustLog: c.trustLog,
    reliefDay: c.reliefDay,
    rescuesSinceVolunteer: c.rescuesSinceVolunteer,
    prologue: c.prologue,
    staff: c.staff,
    research: c.research,
    nextPerson: c.ids.person,
    supplies: c.supplies,
    runs: c.runs,
    nextRun: c.ids.run,
    places: c.places,
    nextPlace: c.ids.place,
    trophies: c.trophies,
    candidates: c.candidates,
    pledges: c.pledges,
    kills: c.kills,
    encounters: c.encounters,
    learned: c.learned,
    nextCandidate: c.ids.candidate,
    market: c.market,
    calls: c.calls,
    vehicles: c.vehicles,
    nextCall: c.ids.call,
    nextVehicle: c.ids.vehicle,
    crops: c.crops,
    armoury: c.armoury,
    looseClips: c.looseClips,
    gone: c.gone,
    bases: c.bases.map((b) => ({ ...b, layout: b.layout.save() })),
  };
}

/** Fills a new campaign from a save, upgrading saves made before later features existed. */
export function restore(c: Campaign, data: SavedCampaign): void {
  if (data.version !== SAVE_VERSION) throw new Error("Unknown save version");
  if (data.randomState !== undefined) c.random.state = data.randomState >>> 0;
  c.time = data.time;
  c.funds = data.funds;
  c.ids.base = data.nextId;
  c.trust = data.trust ?? 0;
  c.trustLog = data.trustLog ?? [];
  c.reliefDay = data.reliefDay ?? 0;
  c.rescuesSinceVolunteer = data.rescuesSinceVolunteer ?? 0;
  c.localAid = data.localAid ?? "";
  c.survival = data.survival && Object.hasOwn(SURVIVAL, data.survival) ? data.survival : "hard";
  c.homeCity = CITIES.find(city => city.name === data.homeCity);
  if (data.recognitionDay !== undefined) {
    if (!c.homeCity || !Number.isSafeInteger(data.recognitionDay) || data.recognitionDay < 0 || data.recognitionDay > c.day)
      throw new Error("Invalid recognition date");
    c.recognitionDay = data.recognitionDay;
    c.recognitionPending = data.recognitionPending === true;
  } else c.checkRecognition();
  c.community = data.community ?? newCommunity();
  validateCommunity(c.community);
  c.recovery = data.recovery ?? newRecovery();
  if (c.recovery.length !== AREAS.length || c.recovery.some(r =>
    [r.contacted, r.repaired, r.open, r.warning].some(b => typeof b !== "boolean") ||
    !Number.isInteger(r.calm) || r.calm < 0 || r.calm > CALM_DAYS ||
    !Number.isInteger(r.worked) || r.worked < 0 || r.worked >= DELIVERY_DAYS ||
    !Number.isSafeInteger(r.deliveries) || r.deliveries < 0 ||
    (!r.contacted && (r.calm || r.repaired)) || (r.open && (!r.repaired || r.calm !== CALM_DAYS)) ||
    (r.warning && !r.open))) throw new Error("Invalid city recovery");
  c.threat = data.threat ?? createThreat(c.random.state);
  c.politics = data.politics ?? newPolitics();
  c.region = { ...newRegion(c.threat.seed), ...data.region };
  const region = c.region;
  const town = region.town;
  if (town !== undefined && (!c.sponsored || !town || typeof town.name !== "string" ||
      !/^[a-zA-Z -]{1,50}$/.test(town.name) || !Number.isFinite(town.lat) || Math.abs(town.lat) > 90 ||
      !Number.isFinite(town.lon) || Math.abs(town.lon) > 180 || town.tier !== 2)) throw new Error("Invalid town");
  if (!Number.isSafeInteger(region.trust) || !Number.isSafeInteger(region.rescuesSinceVolunteer) ||
      region.rescuesSinceVolunteer < 0 || region.rescuesSinceVolunteer >= 5 || typeof region.localAid !== "string")
    throw new Error("Invalid regional support");
  if (![region.attempts, region.completed, region.nextDay].every(n => Number.isSafeInteger(n) && n >= 0) ||
      region.completed > region.attempts || region.agreement !== (region.completed > 0) ||
      !["raid", "sighting", "evacuation", "infestation"].includes(region.kind) ||
      (!region.agreement && region.kind !== "evacuation") || typeof region.report !== "string" || (region.attempts && !c.sponsored)) throw new Error("Invalid regional history");
  for (const [state, count] of [[c.threat, AREAS.length], [region.threat, 1]] as const)
    if (!Number.isSafeInteger(state.seed) || state.seed < 0 || state.areas.length !== count ||
      state.areas.some(a => !Number.isFinite(a.activity) || a.activity < 0 || a.activity > 100 ||
        !Array.isArray(a.reports) || a.reports.some(r => !Number.isFinite(r.estimate) || !Number.isFinite(r.error) ||
          !Number.isSafeInteger(r.day) || typeof r.source !== "string"))) throw new Error("Invalid threat history");
  c.prologue = data.prologue ?? null;
  c.ids.person = data.nextPerson ?? (data.staff ?? []).reduce((id, p) => Math.max(id, p.id + 1), 1);
  if (data.supplies) c.supplies = { ...START_SUPPLIES, ...data.supplies };
  if (data.runs) c.runs.push(...data.runs);
  c.ids.run = data.nextRun ?? c.runs.reduce((id, r) => Math.max(id, r.id + 1), 1);
  if (data.places) {
    c.places = data.places.map((p) => ({ ...p, stock: { ...emptySupplies(), ...p.stock } }));
    c.ids.place = data.nextPlace ?? c.places.reduce((n, p) => Math.max(n, p.id + 1), 1);
  }
  if (data.trophies) c.trophies.push(...data.trophies);
  if (data.candidates) c.candidates.push(...data.candidates);
  if (data.pledges) c.pledges.push(...data.pledges);
  c.kills = data.kills ?? 0;
  c.encounters = { ...data.encounters };
  c.learned = { ...data.learned };
  c.ids.candidate = data.nextCandidate ?? 1;
  if (data.calls) c.calls.push(...data.calls);
  if (c.homeCity) {
    for (const call of [...c.calls, ...c.runs.flatMap(r => r.call ? [r.call] : [])]) {
      if (call.kind !== undefined && !Object.prototype.hasOwnProperty.call(MISSIONS, call.kind)) throw new Error("Invalid mission");
    }
    for (const r of c.runs) {
      if (r.call?.country) continue;
      if (r.call?.regional) {
        if (!c.sponsored || r.call.kind !== region.kind || r.call.id !== -region.attempts || !region.attempts || r.area !== undefined || r.site !== "sighting" || !Number.isFinite(r.arrive) ||
            !data.bases.some(b => b.id === r.call!.base) || (r.arrived && !r.ambush)) throw new Error("Invalid relief convoy");
        continue;
      }
      if (r.site === "community" && (r.area === undefined || r.team.length !== 1 || r.daysLeft !== 1 ||
          r.call || r.ambush || r.patrol || r.repair || r.search || r.recruit)) throw new Error("Invalid community project");
      if (r.patrol && (r.area === undefined || r.site !== "sighting" || r.call)) throw new Error("Invalid patrol");
      if (r.area !== undefined) continue;
      if (r.call) r.area = areaOf(r.call);
      else if (r.place) r.area = areaOf(c.findPlace(r.place) ?? { id: r.place });
      else if (r.search) r.area = areaOf(r);
    }
    for (const item of [...c.calls, ...c.places, ...c.runs]) {
      if (item.area !== undefined && (!Number.isInteger(item.area) || !AREAS[item.area])) throw new Error("Invalid neighbourhood");
    }
  }
  if (data.vehicles) c.vehicles.push(...data.vehicles);
  c.ids.call = data.nextCall ?? 1;
  c.ids.vehicle = data.nextVehicle ?? 1;
  if (data.market) c.market = { ...c.market, ...data.market };
  c.crops = { ...data.crops };
  if (data.research) c.research = data.research;
  if (data.staff) c.staff.push(...data.staff);
  else if (c.prologue) {
    // Saves from before staff existed: the survivors are there, but we never kept who they were.
    const n = c.prologue.survivors;
    c.enlist(Array.from({ length: n }, (_, i) => ({ ...LIAISON, name: `Survivor ${i + 1}`, role: "Survivor" })));
  }
  for (const b of data.bases) c.bases.push({ ...b, layout: BaseLayout.load(b.layout) });
  if (c.homeCity) for (const p of c.staff) {
    if (p.duties?.includes("recruit")) c.allocate(p.id, p.duties, p.locked ? "lock" : "prefer");
  }
  for (const p of c.staff) if (p.base === null && c.bases[0]) p.base = c.bases[0].id;
  // Saves from before records: everyone starts a clean one, as if they'd been there from day one.
  for (const p of c.staff) p.record = fillRecord(p.record, 0, "With you before records were kept");
  if (data.gone) c.gone.push(...data.gone.map((g) => ({ ...g, record: fillRecord(g.record, g.day, g.how) })));
  c.armoury = { ...emptyStores(), ...data.armoury };
  c.looseClips = data.looseClips ?? 0;
  if (!data.armoury) {
    // Saves from before the armoury: everyone keeps what their old job gave them, and someone remembers a police station.
    for (const p of c.staff) p.kit ??= legacyKit(p.role);
    if (data.prologue?.recovered.includes(GEAR.plasmaPistol.name)) c.stock(["plasmaPistol"]);
    const station = startPlaces().find((p) => p.kind === "police")!;
    c.places.push({ ...station, id: c.ids.place++ });
  }
  // Saves from before attributes: everyone gets attributes that fit the numbers they had, and any
  // armour that was part of them becomes something they wear.
  for (const p of c.staff) c.wearInnate(p, settle(p));
  // Saves from before genders: everyone gets the one that goes with their name.
  for (const p of c.staff) {
    p.gender ??= genderFor(p.name);
    if (!p.voice || !voices.includes(p.voice)) p.voice = voiceOf({ ...p, voice: undefined });
  }
  assignPortraits(c.staff, c.gone);
  c.bonds = loadBonds(c, data.bonds);
  c.guide = loadGuide(data.guide);
  syncGuide(c);
  const saved = data.advisers;
  c.advisers = newAdvisers();
  if (saved) {
    c.advisers.posts = saved.posts ?? {};
    c.advisers.muted = saved.muted === true;
    if (Array.isArray(saved.log)) c.advisers.log = saved.log.filter(h => h && subjects.includes(h.topic) && typeof h.message === "string").slice(0,40);
    c.advisers.unread = Math.max(0, Math.min(saved.unread | 0, c.advisers.log.length));
  }
  if (c.staff.length || c.advisers.posts.combat) syncAdvisers(c);
  for (const k of c.candidates) k.gender ??= genderFor(k.name);
  for (const k of c.candidates) {
    if (k.attributes && k.skills) continue;
    const p = inferProfile(k.stats, k.aptitude, k.build, k.role);
    Object.assign(k, p, { stats: deriveStats(p), aptitude: researchAptitude(p), build: buildRate(p) });
  }
}
