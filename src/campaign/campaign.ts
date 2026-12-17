import { AID, AID_TYPES, Aid, DONATION_DAYS, newCommunity, PROJECT_DAYS, PROJECT_TRUST, PROJECTS as COMMUNITY_PROJECTS } from "./community";
import { fixedSite, missionFor } from "../missions";
import { CALM_DAYS, newRecovery, recoveryDay, REPAIR_COST, SERVICES } from "./recovery";
import { AREAS, ThreatState, activityDay, areaOf, assess, createThreat, incident, incidentArea, observe as observeArea } from "./threat";
import { RECOGNITION_TRUST, MissionImpact, NEGLECT, TrustEntry, WALK_IN_TRUST, missionTrust, signed, standing } from "./trust";
import { dailyCare } from "./care";
import { advanceTravel } from "./travel";
import { genderFor } from "../tactical/gender";
import { Duty, Hold, allowedJob, dutyClash, dutyOf, jobDuty } from "./allocation";
import {
  ArmourId, GEAR, GUNS, GearId, GunId, Kit, MEDIKIT_COST, MEDIKIT_RESTOCK, Quarters, Request, Stores, defaultRequest, arrivalKit, emptyStores, kitWarnings,
  legacyKit, noKit, outfit, rollArms, usable,
} from "./armoury";
import { BaseLayout, Builder, Item, Site } from "../base/layout";
import { CITIES, City, nearestCity } from "../geoscape/cities";
import { CAMPAIGN_START } from "../geoscape/clock";
import { LatLon, distanceKm } from "../geoscape/geo";
import {
  BROKEN_PENALTY, CANDIDATE_CHANCE, Candidate, DRIFTER_CHANCE, DRIFTER_LOYALTY, FAMILY_HUNGER_PENALTY, KEPT_BONUS, LEAVE_BELOW, LONG_PROMISE_DAYS,
  HIRE_COST, HIRE_ROLES, MEDICINE_DAYS, Pledge, RECRUIT_LOYALTY, STEAL_BELOW, rollCandidate, rollDrifter,
} from "./recruit";
import {
  MAX_RECRUITERS, MAX_SEARCHERS, DESERT_AFTER, DESERT_CHANCE, MAX_RUN_DAYS, MAX_TEAM, Material, Place, RATION, Run, SEARCH_CHANCE, SCRAP_SALE, SURVIVAL, Survival,
  MARKET_PRICE, MARKET_EASE, MARKET_RISE, START_SUPPLIES, SiteId, Supplies, Traded, addSupplies, isEmpty, marketCost, placeless, rollPlace, runWhere, startPlaces, dayLoot, dayRisk, describeSupplies, emptySupplies,
} from "./scavenge";
import { ROOMS } from "../base/rooms";
import {
  CALL_CHANCE, CAR_SCRAP, CAR_SEATS, CAR_WORK, Call, HOUR_MS, TRAIL_HOURS, MAX_MECHANICS, SIGHTING_LOYALTY, SIGHTING_SCRAP, Travel, Vehicle,
  carName, rollCall, travelHours, tripFuel,
} from "./sightings";
import { Job, LAB_BONUS, LIAISON, Person, buildSkill, fitToWork, profileOf, settle, workPace } from "./staff";
import { Lab, PROJECTS, Project, ResearchState, VENTS, blocker, project } from "./tech";
import { Habits, adaptNews, learn, noHabits, observe } from "../tactical/adapt";
import type { RaceId } from "../tactical/aliens";
import type { Outcome, Tally } from "../tactical/battle";
import { hashText, RandomStream } from "../tactical/random";
import { SavedCampaign, restore, toSave } from "./save";
import { Departed, ServiceRecord, newRecord } from "./record";
import { askShare, findShare, lookout, priceShare, recruitOdds, riskShare, talk } from "../tactical/attributes";
import { PERKS, PerkId } from "../tactical/perks";
import { learnedPoints, perksEarned, rollOffer } from "./perks";
import { CAR_FIXED, Change, DAY_PRACTICE, HAGGLED, MET, NURSED, PLACE_FOUND, Practice, RECRUITED, RUN_DAY, describeChanges, fightPractice, grow, growthDice, rollCeiling, scars } from "./growth";
import { Deeds, addDeeds } from "../tactical/deeds";

export const DAY_MS = 86_400_000;
/** Nobody is paying you yet: the opening is built by hand. */
export const START_FUNDS = 0;
export { WALK_IN_TRUST } from "./trust";
/** Until governments take notice, the council sends what it can scrape together, once a month. */
export const GRANT = 1_000_000;
export const GRANT_DAYS = 30;
/** Days a hydroponic farm has to run before its first crop comes in. */
export const CROP_DAYS = 12;
/** Command can't stretch further than this many bases. */
export const MAX_BASES = 8;
/** A site this close to a city centre is inside the city. */
export const CITY_RADIUS_KM = 120;
/** Bases closer than this would share the same patch of sky and the same patrols. */
export const MIN_SPACING_KM = 400;
/** Buying a city block through cut-outs costs more than claiming empty ground. The first base is paid for. */
export const FOUNDING_COST: Record<Site, number> = { city: 900_000, remote: 600_000 };

/** Alien alloy cut off each Brute brought home: their armour is plates of it. */
export const BRUTE_ALLOY = 2;

const CALLSIGNS = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf", "Hotel"];

export interface BaseRecord {
  id: number;
  name: string;
  lat: number;
  lon: number;
  site: Site;
  /** The city hiding a covert base. */
  city?: string;
  layout: BaseLayout;
}

/** What a spot on the globe offers: the kind of base, or why there can't be one. */
export interface Survey {
  site: Site | null;
  city?: City;
  cost: number;
  /** Why a base can't go here, or null if it can. */
  reason: string | null;
}

export interface Completion {
  base: BaseRecord;
  item: Item;
}

/** How the opening night went, and what it brought home. */
export interface PrologueRecord {
  civilianDeaths?: number;
  rescued?: number;
  city: string;
  outcome: Outcome | "skipped";
  recovered: string[];
  survivors: number;
  turns: number;
}

export const prologueWon = (p: PrologueRecord | null) => p?.outcome === "captured" || p?.outcome === "killed";

/** How a fight on a scavenging run ended, and who walked away. */
export interface AmbushResult {
  civilianDeaths?: number;
  turns?: number;
  rescued?: number;
  outcome: Outcome;
  /** One item per alien brought down. Missing means the old rule: one body or prisoner for a win. */
  recovered?: string[];
  /** Who you fought, so your people learn to read them. */
  race?: RaceId;
  /** Survivors by person id, with what health they have left and what they came out carrying. */
  people: { id: number; health: number; kit?: Kit }[];
  /** How your people fought, for the aliens to learn from. */
  tally?: Tally;
  /** Whether the one giving the orders went down: a race learns less from a fight it lost its commander in. */
  commanderDown?: boolean;
  /** What each of the team did in the fight, the dead included, for their service records. */
  deeds?: { id: number; deeds: Deeds }[];
}

/** What a run brings home from a fight that went each way, beyond its finds. */
const AMBUSH_SPOILS: Record<Outcome, { share: number; item?: string }> = {
  captured: { share: 1, item: "Live alien" },
  killed: { share: 1, item: "Alien corpse" },
  fled: { share: 0.5 },
  wiped: { share: 0 },
};


/** Practice scaled down, for someone working at half pace. */
const scale = (p: Practice, by: number): Practice => (by === 1 ? p : Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v * by])));

/** The city a base hides under, or the nearest one to a remote base. */
function cityOf(b: BaseRecord | undefined): City {
  if (!b) return CITIES[0];
  return CITIES.find((c) => c.name === b.city) ?? CITIES.reduce((best, c) => (Math.hypot(c.lat - b.lat, c.lon - b.lon) < Math.hypot(best.lat - b.lat, best.lon - b.lon) ? c : best));
}

/** The war as a whole: one clock, one purse and every base on the globe. */
export class Campaign {
  time = CAMPAIGN_START;
  funds = START_FUNDS;
  readonly bases: BaseRecord[] = [];
  /** Set when a new resistance chooses its city. Empty while choosing on the globe. */
  homeCity?: City;
  threat: ThreatState = createThreat(0);
  recovery = newRecovery();

  get openServices() {
    return this.recovery.filter(r => r.open).length;
  }

  restoreService(area: number) {
    const r = this.recovery[area];
    if (!this.homeCity || !this.bases.length || !r?.contacted || r.repaired || r.calm < CALM_DAYS)
      throw new Error("This neighbourhood is not ready for repairs");
    if (this.supplies.scrap < REPAIR_COST) throw new Error("You need more scrap");
    this.supplies.scrap -= REPAIR_COST;
    r.repaired = r.open = true;
    this.news.push(AREAS[area] + " · " + SERVICES[area].name + " reopened");
    if (this.openServices === AREAS.length) this.news.push("All six neighbourhoods are supporting the resistance");
  }

  checkPatrol(area: number, team: number[]) {
    if (!this.homeCity || !Number.isInteger(area) || !AREAS[area]) return "Choose a neighbourhood";
    if (this.runs.some(r => r.patrol && r.area === area)) return "Already on patrol here";
    return this.checkRun("sighting", team, 1);
  }

  startPatrol(area: number, team: number[]) {
    const reason = this.checkPatrol(area, team);
    if (reason) throw new Error(reason);
    const run = this.startRun("sighting", team, 1);
    run.patrol = true;
    run.area = area;
    run.where = AREAS[area] + " patrol";
    return run;
  }

  assessment(area: number) {
    return assess(this.threat.areas[area].reports, this.day, this.trust);
  }

  heardCall(call: Call) {
    if (this.homeCity) observeArea(this.threat, areaOf(call), "Witness", this.day, this.trust);
  }
  survival: Survival = "hard";

  startCity(city: City, survival: Survival = "hard") {
    if (this.homeCity || this.prologue || this.bases.length) throw new Error("Campaign already started");
    this.homeCity = city;
    this.threat = createThreat(hashText(city.name + this.random.state));
    this.survival = survival;
    const { food, medicine, ammo } = SURVIVAL[survival];
    Object.assign(this.supplies, { food, medicine, ammo });
  }

  get searchChance() {
    return this.homeCity ? SURVIVAL[this.survival].search : SEARCH_CHANCE;
  }

  sellScrap(n: number) {
    if (!Number.isSafeInteger(n) || n <= 0 || n > this.supplies.scrap) throw new Error("Invalid scrap sale");
    this.supplies.scrap -= n;
    this.funds += n * SCRAP_SALE;
  }

  /** Null until the prologue has been played or skipped. */
  prologue: PrologueRecord | null = null;
  /** Everyone working for you. */
  readonly staff: Person[] = [];
  research: ResearchState = { active: null, progress: {}, done: [] };
  /** Things that happened while the clock ran, for the screen to announce. */
  readonly news: string[] = [];
  /** Food, medicine and scrap in the stores. Scrap is lent to bases like funds. */
  supplies: Supplies = { ...START_SUPPLIES };
  /** Scavenging runs out in the city. */
  readonly runs: Run[] = [];
  /** Places the survivors know about, and what's left in each. Empty ones are forgotten. */
  places: Place[] = startPlaces();
  /** The next free id for each kind of record. Kept in the save. */
  readonly ids = { base: 1, person: 1, run: 1, place: this.places.length + 1, candidate: 1, call: 1, vehicle: 1 };
  /** Alien remains and prisoners brought back since the prologue. */
  readonly trophies: string[] = [];
  /** People recruiters have met, waiting for an answer. */
  readonly candidates: Candidate[] = [];
  /** Promises made to recruits. */
  readonly pledges: Pledge[] = [];
  /** Aliens killed or caught since the prologue. */
  kills = 0;
  /** Everyone who has died for you or walked away, with their records. Newest last. */
  readonly gone: Departed[] = [];
  /** Fights fought against each race. Experience is how your people learn to read them. */
  encounters: Partial<Record<RaceId, number>> = {};
  /** What each race has learned about how you fight. */
  learned: Partial<Record<RaceId, Habits>> = {};
  /** How far each black-market price has been pushed up: 1 is the going rate. */
  market: Record<Traded, number> = { food: 1, medicine: 1, fuel: 1, ammo: 1 };
  /** Guns, armour and kit on the shelves, not counting spare clips, which are in the supplies. */
  armoury: Stores = emptyStores();
  /** Part-used clips emptied back into the stores, in clips. Every whole one is repacked. */
  looseClips = 0;
  /** Days each hydroponic farm has been running, by "base:uid". */
  crops: Record<string, number> = {};
  /** Sightings people have called in, including ones not seen yet (they show from their `at`). */
  readonly calls: Call[] = [];
  readonly vehicles: Vehicle[] = [];
  /** The day being worked through, while the clock runs over several. */
  private today = 0;
  /** Dice for runs and hunger. Swappable so tests can fix them. */
  readonly random = new RandomStream(Math.floor(Math.random() * 2 ** 32));
  rand: () => number = this.random.next;

  /** Latest response stays visible after the battle, even across a reload. */
  localAid = "";
  trust = 0;
  recognitionDay?: number;
  recognitionPending = false;

  get sponsored() { return this.recognitionDay !== undefined; }

  /** Local officials recognise the team once. City recovery remains a separate objective. */
  checkRecognition() {
    if (!this.homeCity || this.sponsored || this.trust < RECOGNITION_TRUST) return;
    this.recognitionDay = this.day;
    this.recognitionPending = true;
    this.funds += GRANT;
  }
  rescuesSinceVolunteer = 0;

  trustLog: TrustEntry[] = [];
  reliefDay = 0;
  community = newCommunity();

  communityReady(area: number): boolean {
    const r = this.recovery[area];
    return !!this.homeCity && !!this.bases.length && !!r?.contacted && !r.warning &&
      (r.open || r.calm >= CALM_DAYS) && !this.openCalls.some(c => areaOf(c) === area) &&
      !this.runs.some(run => run.area === area && (run.call || run.ambush));
  }

  get project() {
    return this.runs.find(run => run.site === "community");
  }

  reserveFor(kind: Aid) {
    if (kind === "food") return this.community.food.reserve * this.mouths * RATION;
    const promised = this.pledges.reduce((n, p) => n + (p.wants === "medicine" ? p.amount : 0), 0);
    const refills = this.staff.filter(p => p.kit?.medkit != null && p.kit.medkit < GEAR.medkit.tool!.uses).length;
    return this.community.medicine.reserve + promised + refills * MEDIKIT_RESTOCK;
  }

  checkDonation(area: number, kind: Aid) {
    if (!this.communityReady(area)) return "Waiting for a safe neighbourhood";
    const wait = this.community[kind].next - this.day;
    if (wait > 0) return "Next delivery in " + wait + "d";
    if (kind === "medicine" && this.staff.some(p => !fitToWork(p))) return "Reserved for the wounded";
    if (this.supplies[kind] - this.reserveFor(kind) < AID[kind].amount) return "Keeping reserves";
    return null;
  }

  donate(area: number, kind: Aid, automatic = false) {
    const reason = this.checkDonation(area, kind);
    if (reason) throw new Error(reason);
    const policy = this.community[kind];
    const { amount, trust } = AID[kind];
    if (automatic && (!policy.auto || policy.surplus < amount)) throw new Error("No production surplus");
    this.supplies[kind] -= amount;
    policy.surplus = Math.max(0, policy.surplus - amount);
    policy.next = this.day + DONATION_DAYS;
    this.recordTrust(AREAS[area], (automatic ? "Auto-donated " : "Donated ") + amount + " " + kind, trust);
  }

  private communityDay(opening: Record<Aid, number>, beforeProduction: Record<Aid, number>) {
    const project = this.project;
    if (project && project.area !== undefined) {
      const area = project.area;
      this.endRun(project);
      if (this.communityReady(area)) {
        this.community.nextProject = this.day + PROJECT_DAYS - 1;
        this.recordTrust(AREAS[area], "Community service · " + COMMUNITY_PROJECTS[area], PROJECT_TRUST);
      } else this.news.push(AREAS[area] + " · Community work postponed due to danger. Worker returned.");
    }
    const target = this.recovery.findIndex((_, i) => this.communityReady(i));
    for (const kind of AID_TYPES) {
      const policy = this.community[kind];
      if (!policy.auto) continue;
      // Only credit new production left after consumption. Purchased or scavenged stock
      // may cover reserves, but cannot create donation credit.
      const stock = this.supplies[kind];
      const net = stock - Math.max(opening[kind], beforeProduction[kind]);
      policy.surplus = Math.max(0, Math.min(stock - this.reserveFor(kind), policy.surplus + net));
      if (target >= 0 && policy.surplus >= AID[kind].amount && !this.checkDonation(target, kind))
        this.donate(target, kind, true);
    }
  }

  private recordTrust(subject: string, detail: string, delta: number) {
    if (!this.homeCity) return;
    const before = standing(this.trust);
    this.trust += delta;
    this.checkRecognition();
    this.trustLog.unshift({ day: this.day, subject, detail, delta, total: this.trust });
    this.trustLog.length = Math.min(12, this.trustLog.length);
    if (before !== standing(this.trust)) this.news.push("Local standing changed to " + standing(this.trust));
    if (this.trust < 0) this.candidates.length = 0;
    this.news.push(`${subject} · ${detail} · Trust ${signed(delta)}`);
  }

  /** A way back even without a fit squad or spare stores. */
  helpNeighbours() {
    if (!this.homeCity || !this.bases.length || this.trust >= 0 || this.day < this.reliefDay) throw new Error("Local relief unavailable");
    this.reliefDay = this.day + 1;
    this.recordTrust("Neighbourhood relief", "Relayed shelter requests to local families", 1);
  }

  canReach(call: Call) {
    const hours = TRAIL_HOURS - (this.time - call.at) / HOUR_MS;
    const car = this.freeCar && this.supplies.fuel >= tripFuel(call.km);
    return hours > travelHours(call.km, car ? "car" : "foot") &&
      this.staff.some(p => this.canScavenge(p) && !dutyClash(p, "hunt")?.locked);
  }

  private observeCalls() {
    if (!this.homeCity) return;
    for (const call of this.calls) {
      if (!call.heard || call.at > this.time || !this.canReach(call)) continue;
      call.reachable = true;
      call.triaged = false;
    }
  }

  missedCall(call: Call) {
    if (this.homeCity) incident(this.threat, areaOf(call), call.kind === "infestation" ? 12 : 7);
    const ignored = call.reachable && !call.triaged;
    this.recordTrust(call.caller + " " + call.place, ignored ? "Reachable call unanswered" :
      call.triaged ? "Team committed to another call" : "No team could reach the scene", ignored ? -NEGLECT : 0);
  }

  private investigate(call: Call) {
    if (!this.homeCity || call.kind !== "investigation") return;
    const next = (areaOf(call) + 1) % AREAS.length;
    for (const area of [areaOf(call), next]) observeArea(this.threat, area, "Investigation", this.day, this.trust);
    this.news.push("Scout trail traced through " + AREAS[areaOf(call)] + " and " + AREAS[next]);
  }

  coldTrail(call: Call, late: boolean) {
    if (!late) this.investigate(call);
    if (this.homeCity) observeArea(this.threat, areaOf(call), "Patrol", this.day, this.trust);
    this.recordTrust(call.caller + " " + call.place, late ? "Dispatched but arrived too late" : "Team attended · Trail already cold", late ? 0 : 1);
  }

  private localSupport(result: MissionImpact, subject: string, call: boolean) {
    if (!this.homeCity || result.outcome === "skipped") return;
    const rescued = result.rescued ?? 0;
    const { delta, detail } = missionTrust(result, call);
    this.recordTrust(subject, detail, delta);
    this.localAid = "";
    if (!rescued || this.trust < 0) return;
    let food = 0, cash = 0, volunteers = 0;
    for (let i = 0; i < rescued; i++) {
      const roll = this.rand();
      if (++this.rescuesSinceVolunteer >= 5 || roll < .2) {
        this.rescuesSinceVolunteer = 0;
        const c = rollCandidate(this.ids.candidate++, this.bases[0]?.id ?? this.ids.base, this.day, this.rand);
        this.candidates.push({ ...c, rescued: true, wants: "none", amount: 0 });
        volunteers++;
      } else if (roll < .6) food += 3;
      else if (roll < .8) cash += 15_000;
    }
    this.supplies.food += food;
    this.funds += cash;
    const gifts = [food && `+${food} food`, cash && `+$${cash / 1000}k`,
      volunteers && `${volunteers} volunteer${volunteers === 1 ? "" : "s"} in Recruitment`].filter(Boolean);
    this.localAid = gifts.join(" · ");
    if (this.localAid) this.news.push(this.localAid);
  }

  /** Records the prologue. A replay never throws away a better result. */
  recordPrologue(r: PrologueRecord): void {
    if (prologueWon(this.prologue) && !prologueWon(r)) return;
    if (this.prologue?.outcome === "captured" && r.outcome === "killed") return;
    const reward = GEAR.plasmaPistol.name;
    if (r.recovered.includes(reward) && !this.prologue?.recovered.includes(reward)) {
      this.stock(["plasmaPistol"]);
      if (this.staff.length) this.quartermaster();
    }
    if (!this.prologue) {
      if (this.homeCity && r.outcome !== "skipped") {
        incident(this.threat, 0, prologueWon(r) ? -18 : 5);
        if (prologueWon(r)) this.recovery[0].contacted = true;
        observeArea(this.threat, 0, "Opening night", this.day, this.trust);
      }
      this.localSupport(r, "Opening night", false);
    }
    this.prologue = r;
  }

  /** Alien tech and remains on hand, from the prologue and since. */
  get recovered(): string[] {
    return [...new Set([...(this.prologue?.recovered ?? []), ...this.trophies])];
  }

  /** A run waiting on the player because it ran into an alien. The clock holds until it's dealt with. */
  get ambush(): Run | undefined {
    return this.runs.find((r) => r.ambush);
  }

  /** Days the food lasts at today's headcount. */
  get foodDays(): number {
    const mouths = this.mouths;
    return mouths ? Math.floor(this.supplies.food / (RATION * mouths)) : Infinity;
  }

  /** Everyone who eats: staff and the families that came with them. */
  get mouths(): number {
    return this.staff.reduce((n, p) => n + 1 + (p.dependants ?? 0), 0);
  }

  // ---------- Armoury ----------

  /** What someone has asked the quartermaster for: their own request, or their role's default. */
  requestOf(p: Person): Request {
    return p.request ?? defaultRequest(p.role);
  }

  /** The stores as the quartermaster sees them. Write them back with `stow` after any change. */
  private quarters(): Quarters {
    return { stores: this.armoury, ammo: this.supplies.ammo, loose: this.looseClips, medicine: this.supplies.medicine, researched: this.research.done };
  }

  private stow(q: Quarters) {
    this.supplies.ammo = q.ammo;
    this.looseClips = q.loose;
    this.supplies.medicine = q.medicine;
  }

  /** Fills everyone's request from the stores, in staff order. People who are out keep what they took. */
  quartermaster(): void {
    const q = this.quarters();
    for (const p of this.staff) {
      p.kit ??= legacyKit(p.role);
      if (!p.away) outfit(p.kit, this.requestOf(p), q);
    }
    this.stow(q);
  }

  /** Changes what someone asks for, and fills it at once if they're home. */
  setRequest(id: number, request: Request): void {
    const p = this.person(id);
    if (!p) return;
    p.request = { ...request };
    this.quartermaster();
  }

  /** Back to the role's default. */
  resetRequest(id: number): void {
    const p = this.person(id);
    if (!p) return;
    delete p.request;
    this.quartermaster();
  }

  /** What's wrong with someone's kit: no gun, no ammo, better kit left on the shelf. */
  kitWarnings(p: Person): string[] {
    return kitWarnings(p.kit ?? noKit(), this.requestOf(p), { ...this.quarters(), stores: { ...this.armoury } });
  }

  /** Warnings about the stores as a whole: alien guns nobody can use until they're researched. */
  armouryWarnings(): string[] {
    return GUNS.filter((g) => this.armoury[g] && !usable(g, this.quarters())).map((g) => `${GEAR[g].name} in the stores: research it before anyone can use it`);
  }

  checkMedikit(): string | null {
    return this.supplies.medicine < MEDIKIT_COST ? `Needs ${MEDIKIT_COST} medicine` : null;
  }

  /** Makes up a medikit out of the medicine stores. */
  makeMedikit(): void {
    const reason = this.checkMedikit();
    if (reason) throw new Error(reason);
    this.supplies.medicine -= MEDIKIT_COST;
    this.armoury.medkit++;
    this.quartermaster();
  }

  /** Puts gear into the stores. */
  stock(items: GearId[]): void {
    for (const g of items) this.armoury[g]++;
  }

  /** Sends one or two people out to find recruits. Works like a run, and can go wrong like one. */
  startRecruiting(team: number[], days: number): Run {
    if (team.length > MAX_RECRUITERS) throw new Error(`No more than ${MAX_RECRUITERS} recruiters at once`);
    const run = this.startRun("streets", team, days);
    run.recruit = true;
    return run;
  }

  hire(role: string): Person {
    if (!this.sponsored || !this.bases.length) throw new Error("Government backing required");
    if (!HIRE_ROLES.includes(role)) throw new Error("Unknown trade");
    if (this.funds < HIRE_COST) throw new Error("Not enough funds");
    const c = rollCandidate(this.ids.candidate++, this.bases[0].id, this.day, this.rand, role);
    this.candidates.push({ ...c, wants: "none", amount: 0, hired: true });
    this.funds -= HIRE_COST;
    return this.accept(c.id);
  }

  /** Why this candidate can't be taken on, or null. */
  checkCandidate(id: number): string | null {
    const c = this.candidates.find((x) => x.id === id);
    if (!c) return "They've gone";
    if (c.wants === "food" && this.supplies.food < c.amount) return `Needs ${c.amount} food you don't have`;
    return null;
  }

  /** Takes a candidate on and makes them the promise they asked for. */
  accept(id: number): Person {
    const reason = this.checkCandidate(id);
    if (reason) throw new Error(reason);
    const c = this.candidates.find((x) => x.id === id)!;
    this.candidates.splice(this.candidates.indexOf(c), 1);
    const base = this.bases.some((b) => b.id === c.base) ? c.base : (this.bases[0]?.id ?? null);
    const p: Person = {
      id: this.ids.person++, name: c.name, role: c.role, gender: c.gender ?? genderFor(c.name), attributes: c.attributes, skills: c.skills, stats: { ...c.stats }, health: c.stats.health, aptitude: c.aptitude, build: c.build,
      base, job: "construction", loyalty: !c.hired && !c.rescued && c.wants === "none" ? DRIFTER_LOYALTY : RECRUIT_LOYALTY,
      kit: c.kit ? { ...c.kit } : arrivalKit(c.role, this.rand),
      record: newRecord(this.day, c.hired ? "Hired through local government" : c.rescued ? "Volunteered after a rescue" : c.wants === "none" ? "Drifted in off the streets" : `Talked into joining (${c.role.toLowerCase()})`),
    };
    const recruiter = c.by === undefined ? undefined : this.person(c.by);
    if (recruiter) {
      this.rec(recruiter).recruited++;
      this.improve(recruiter, RECRUITED, `recruited:${c.id}`);
    }
    if (c.wants === "food") this.supplies.food -= c.amount;
    if (c.wants === "family") p.dependants = c.amount;
    if (c.wants === "medicine") this.pledges.push({ person: p.id, wants: "medicine", amount: c.amount, due: this.day + MEDICINE_DAYS });
    if (c.wants === "revenge") this.pledges.push({ person: p.id, wants: "revenge", amount: 0, due: this.day + LONG_PROMISE_DAYS, kills: this.kills });
    if (c.wants === "bed") this.pledges.push({ person: p.id, wants: "bed", amount: 0, due: this.day + LONG_PROMISE_DAYS });
    this.join(p);
    this.quartermaster();
    for (const b of this.bases) b.layout.setCrew(this.builders(b.id));
    return p;
  }

  turnAway(id: number): void {
    const i = this.candidates.findIndex((x) => x.id === id);
    if (i >= 0) this.candidates.splice(i, 1);
  }

  /** Checks promises: kept ones earn loyalty, broken ones cost it. */
  private keepPromises(day: number) {
    for (const pl of [...this.pledges]) {
      const p = this.person(pl.person);
      if (!p) {
        this.pledges.splice(this.pledges.indexOf(pl), 1);
        continue;
      }
      let kept = false;
      if (pl.wants === "medicine" && this.supplies.medicine >= pl.amount) {
        this.supplies.medicine -= pl.amount;
        kept = true;
      } else if (pl.wants === "revenge") kept = this.kills > (pl.kills ?? 0);
      else if (pl.wants === "bed") kept = this.bases.some((b) => b.layout.stats().capacity.crew > 0);
      if (kept) {
        p.loyalty = Math.min(100, (p.loyalty ?? 100) + KEPT_BONUS);
        this.rec(p).kept++;
        this.news.push(`Promise kept to ${p.name}`);
      } else if (day > pl.due) {
        p.loyalty = Math.max(0, (p.loyalty ?? 100) - BROKEN_PENALTY);
        this.rec(p).broken++;
        this.news.push(`Promise broken: ${p.name} was told ${pl.wants === "medicine" ? "there'd be medicine" : pl.wants === "bed" ? "there'd be a bed" : "they'd get their revenge"}`);
      } else continue;
      this.pledges.splice(this.pledges.indexOf(pl), 1);
    }
  }

  /** People whose loyalty has run out leave, and the bitterest take food with them. Never the last one. */
  private disloyal() {
    for (const p of [...this.staff]) {
      if (p.loyalty === undefined || p.loyalty >= LEAVE_BELOW || p.away || this.staff.length <= 1) continue;
      this.staff.splice(this.staff.indexOf(p), 1);
      let took = "";
      if (p.loyalty < STEAL_BELOW) {
        const food = Math.min(this.supplies.food, 5 * (1 + (p.dependants ?? 0)));
        this.supplies.food -= food;
        if (food) took = `, taking ${food} food`;
      }
      this.news.push(`${p.name} walked out${p.dependants ? " with their family" : ""}${took}`);
      this.depart(p, false, took ? "Walked out, taking food" : "Walked out");
    }
  }

  /** A recruiter's day on the streets: maybe someone worth talking to, maybe someone desperate. */
  private recruitDay(run: Run) {
    const base = this.person(run.team[0])?.base ?? this.bases[0].id;
    for (let i = 0; i < run.team.length; i++) {
      const by = run.team[i];
      const met = (c: Candidate) => {
        c.by = by;
        this.candidates.push(c);
        const p = this.person(by);
        if (!p) return;
        this.rec(p).met++;
        this.improve(p, MET, `met:${c.id}`);
      };
      // A good talker turns up more people, and talks them down from what they first ask.
      const p = this.person(by);
      const odds = p?.attributes ? recruitOdds(profileOf(p)) : 1;
      if (this.rand() < Math.min(0.9, CANDIDATE_CHANCE * odds)) {
        const c = rollCandidate(this.ids.candidate++, base, this.today, this.rand);
        if (p?.attributes && (c.wants === "food" || c.wants === "medicine")) c.amount = Math.max(1, Math.round(c.amount * askShare(profileOf(p))));
        met(c);
      }
      if (this.rand() < Math.min(0.9, DRIFTER_CHANCE * odds)) met(rollDrifter(this.ids.candidate++, base, this.today, this.rand));
    }
  }

  /** A searcher's day: maybe somewhere nobody has stripped yet. */
  private searchDay(run: Run) {
    for (let i = 0; i < run.team.length; i++) {
      if (this.rand() >= this.searchChance) continue;
      // Searchers follow leads for essentials when the known sites are running dry.
      const left = (key: "food" | "scrap") => this.places.reduce((n, p) => n + p.stock[key], 0);
      const priority = !this.homeCity ? undefined : left("food") < Math.max(12, this.mouths * 5) ? "grocery"
        : left("scrap") < 20 ? "industrial" : undefined;
      const place = rollPlace(this.ids.place++, this.rand, priority);
      if (run.area !== undefined) place.area = run.area;
      this.places.push(place);
      run.found = (run.found ?? 0) + 1;
      const p = this.person(run.team[i]);
      if (!p) continue;
      this.rec(p).placesFound++;
      this.improve(p, PLACE_FOUND, `place:${place.id}`);
    }
  }

  /** Sends one or two people to look for new places to scavenge. Works like a run, and can go wrong like one. */
  startSearch(team: number[], days: number, area?: number): Run {
    if (area !== undefined && (!Number.isInteger(area) || !AREAS[area])) throw new Error("Unknown neighbourhood");
    if (team.length > MAX_SEARCHERS) throw new Error(`No more than ${MAX_SEARCHERS} searching at once`);
    const run = this.startRun("search", team, days);
    run.search = true;
    if (this.homeCity) run.area = area ?? areaOf(run);
    return run;
  }

  /** Calls that have come in and haven't been answered or gone cold. */
  get openCalls(): Call[] {
    return this.calls.filter((c) => c.at <= this.time);
  }

  /** A car that's home and free. */
  get freeCar(): Vehicle | undefined {
    return this.vehicles.find((v) => !v.away);
  }

  /** Why this team can't answer the call this way, or null if it can. */
  checkResponse(callId: number, team: number[], by: Travel): string | null {
    const call = this.openCalls.find((c) => c.id === callId);
    if (!call) return "That call has gone cold";
    if (fixedSite(call) && this.time + travelHours(call.km, by) * HOUR_MS >= call.at + TRAIL_HOURS * HOUR_MS)
      return "Too late to reach the site by this route";
    if (by === "car") {
      if (!this.freeCar) return this.vehicles.length ? "Every car is out" : "You have no car";
      if (team.length > CAR_SEATS) return `A car seats ${CAR_SEATS}`;
      if (this.supplies.fuel < tripFuel(call.km)) return `Not enough fuel: ${tripFuel(call.km)} for there and back`;
    }
    return this.checkRun("sighting", team, 1);
  }

  /** Sends a team to a sighting. They get there in hours, and the trail goes cold in hours. */
  respond(callId: number, team: number[], by: Travel): Run {
    const reason = this.checkResponse(callId, team, by);
    if (reason) throw new Error(reason);
    const call = this.calls.find((c) => c.id === callId)!;
    this.observeCalls();
    this.calls.splice(this.calls.indexOf(call), 1);
    const run = this.startRun("sighting", team, 1);
    run.call = call;
    if (this.homeCity) run.area = areaOf(call);
    for (const id of team) this.rec(this.person(id)!).calls++;
    run.where = call.place;
    run.by = by;
    run.arrive = this.time + travelHours(call.km, by) * HOUR_MS;
    if (by === "car") {
      const car = this.freeCar!;
      car.away = run.id;
      run.vehicle = car.id;
      this.supplies.fuel -= tripFuel(call.km);
    }
    for (const other of this.openCalls) if (other.reachable && !this.canReach(other)) other.triaged = true;
    return run;
  }

  /** Days for this team to get a car running. */
  repairDays(team: number[]): number {
    const skill = team.reduce((n, id) => n + (this.person(id) ? buildSkill(this.person(id)!) : 0), 0);
    return skill > 0 ? Math.ceil(CAR_WORK / skill) : Infinity;
  }

  checkRepair(team: number[]): string | null {
    if (this.supplies.scrap < CAR_SCRAP) return `Needs ${CAR_SCRAP} scrap for parts`;
    if (team.length > MAX_MECHANICS) return `No more than ${MAX_MECHANICS} on one car`;
    return this.checkRun("garage", team, 1);
  }

  /** Puts one or two people on fixing up an abandoned car. They're busy until it runs. */
  startRepair(team: number[]): Run {
    const reason = this.checkRepair(team);
    if (reason) throw new Error(reason);
    this.supplies.scrap -= CAR_SCRAP;
    const run = this.startRun("garage", team, 1);
    run.repair = true;
    run.daysLeft = this.repairDays(team);
    return run;
  }

  /** What the next lot of `n` costs on the black market. */
  buyCost(kind: Traded, n: number): number {
    if (this.sponsored) return MARKET_PRICE[kind] * n / 2;
    const by = this.haggler();
    return Math.round((marketCost(kind, n, this.market[kind]) * (by ? priceShare(profileOf(by)) : 1)) / 1000) * 1000;
  }

  /** Whoever at home is best at talking a price down: they do the dealing. */
  haggler(): Person | null {
    let best: Person | null = null;
    for (const p of this.staff) if (!p.away && p.attributes && (!best || talk(profileOf(p)) > talk(profileOf(best)))) best = p;
    return best;
  }

  checkBuy(kind: Traded, n: number): string | null {
    if (!Number.isSafeInteger(n) || n <= 0) return "Invalid quantity";
    return this.buyCost(kind, n) > this.funds ? "Not enough money" : null;
  }

  buy(kind: Traded, n: number): void {
    const reason = this.checkBuy(kind, n);
    if (reason) throw new Error(reason);
    this.funds -= this.buyCost(kind, n);
    this.supplies[kind] += n;
    if (this.sponsored) return;
    const by = this.haggler();
    if (by) this.improve(by, HAGGLED, `haggle:${kind}:${this.market[kind].toFixed(4)}`);
    this.market[kind] *= MARKET_RISE ** n;
  }

  /** Farms that have run long enough bring in food; ones that stop running just wait. */
  private harvest() {
    for (const base of this.bases) {
      for (const it of base.layout.items.values()) {
        const food = ROOMS[it.type].provides.food;
        if (!food || base.layout.status(it.uid) !== "online") continue;
        const key = `${base.id}:${it.uid}`;
        const days = (this.crops[key] = (this.crops[key] ?? 0) + 1);
        if (days === CROP_DAYS) this.news.push(`First crop in at ${base.name}`);
        if (days >= CROP_DAYS) this.supplies.food += food;
      }
    }
  }

  /** Who's free to go out: at a base, not already out, and not too hurt. */
  canScavenge(p: Person): boolean {
    return p.base !== null && !p.away && fitToWork(p);
  }

  /** A known place by id; for a kind of place, the first known one of that kind. */
  findPlace(where: number | SiteId): Place | undefined {
    return this.places.find((p) => (typeof where === "number" ? p.id === where : p.kind === where));
  }

  /**
   * Why this run can't go, or null if it can. `where` is a known place by id (or the first of a
   * kind), or a placeless kind of run: recruiting, searching, a call or the garage.
   */
  checkRun(where: number | SiteId, team: number[], days: number, area?: number): string | null {
    if (where === "community") {
      if (area === undefined || !this.communityReady(area)) return "Choose a safe neighbourhood";
      if (this.project) return "Community work underway";
      if (this.day < this.community.nextProject) return "Next project in " + (this.community.nextProject - this.day) + "d";
      if (team.length !== 1 || days !== 1) return "Choose one worker for one day";
    }
    if (!this.bases.length) return "You need a base to go out from";
    if (this.homeCity && where === "streets") return "Rescue civilians to find volunteers";
    if (!placeless(where) && !this.findPlace(where)) return "Nobody knows a place like that any more";
    if (!team.length) return "Pick who goes";
    if (team.length > MAX_TEAM) return `No more than ${MAX_TEAM} on a run`;
    if (!Number.isInteger(days) || days < 1 || days > MAX_RUN_DAYS) return `Runs last 1 to ${MAX_RUN_DAYS} days`;
    for (const id of team) {
      const p = this.staff.find((x) => x.id === id);
      if (!p || !this.canScavenge(p)) return `${p?.name ?? "Someone"} can't go`;
      const clash = dutyClash(p, dutyOf(this.findPlace(where)?.kind ?? (where as SiteId)));
      if (clash?.locked) return clash.text;
    }
    return null;
  }

  /** Warnings for sending this team on this kind of run: people meant for something else. Locks are refused by `checkRun`. */
  dutyWarnings(where: number | SiteId, team: number[]): string[] {
    const duty = dutyOf(this.findPlace(where)?.kind ?? (where as SiteId));
    return team.flatMap((id) => {
      const p = this.person(id);
      const clash = p && dutyClash(p, duty);
      return clash && !clash.locked ? [clash.text] : [];
    });
  }

  /**
   * Sets what someone is kept for, and how firmly. A lock that rules out their job at home moves
   * them to one it allows, or to rest if it allows none.
   */
  allocate(personId: number, duties: Duty[], hold: Hold): void {
    const p = this.person(personId);
    if (!p) throw new Error("No such person");
    const set = [...new Set(duties)].filter(d => !this.homeCity || d !== "recruit");
    if (hold === "any" || !set.length) {
      delete p.duties;
      delete p.locked;
      return;
    }
    p.duties = set;
    if (hold === "lock") p.locked = true;
    else delete p.locked;
    p.job = allowedJob(p);
    for (const base of this.bases) base.layout.setCrew(this.builders(base.id));
  }

  /** Puts someone on a job at home. A lock refuses jobs outside it; resting is always allowed. */
  setJob(personId: number, job: Job): void {
    const p = this.person(personId);
    if (!p) throw new Error("No such person");
    const duty = jobDuty(job);
    const clash = duty && dutyClash(p, duty);
    if (clash?.locked) throw new Error(clash.text);
    p.job = job;
    for (const base of this.bases) base.layout.setCrew(this.builders(base.id));
  }

  /** Sends people out. They stop their other work until they're back. */
  startRun(where: number | SiteId, team: number[], days: number, area?: number): Run {
    const reason = this.checkRun(where, team, days, area);
    if (reason) throw new Error(reason);
    // Everyone takes what they asked for before they go.
    this.quartermaster();
    const place = placeless(where) ? undefined : this.findPlace(where)!;
    const site = place?.kind ?? (where as SiteId);
    const run: Run = { id: this.ids.run++, site, team: [...new Set(team)], daysLeft: days, loot: emptySupplies() };
    if (place) {
      run.place = place.id;
      run.where = place.name;
    }
    if (site === "community" && area !== undefined) {
      run.area = area;
      run.where = AREAS[area] + " · Community service";
    }
    if (place && this.homeCity) run.area = areaOf(place);
    for (const id of run.team) this.person(id)!.away = run.id;
    this.runs.push(run);
    for (const base of this.bases) base.layout.setCrew(this.builders(base.id));
    return run;
  }

  /** The fight is over: the dead stay behind, the living come home with whatever they kept. */
  resolveAmbush(result: AmbushResult): void {
    const run = this.ambush;
    if (!run) throw new Error("No fight to resolve");
    const alive = new Map(result.people.map((p) => [p.id, p]));
    const dead = run.team.filter((id) => !alive.has(id)).map((id) => this.person(id)!);
    const won = result.outcome === "captured" || result.outcome === "killed";
    const evac = run.call?.kind === "evacuation";
    const relay = run.call?.kind === "raid" && result.commanderDown && result.outcome === "fled" && alive.size > 0;
    if (relay) {
      this.supplies.cells++;
      this.news.push("Command relay recovered · +1 power cell · Remaining aliens still active");
    }
    const deeds = new Map((result.deeds ?? []).map((d) => [d.id, d.deeds]));
    for (const id of run.team) {
      const p = this.person(id);
      if (!p) continue;
      const r = this.rec(p);
      r.fights++;
      if (won) r.won++;
      if (result.outcome === "fled" && !evac && !relay) r.fled++;
      const d = deeds.get(id);
      if (d) addDeeds(r.deeds, d);
      const walked = alive.get(id);
      if (d && walked) this.afterFight(p, d, walked.health / p.stats.health);
    }
    for (const p of dead) {
      this.depart(p, true, evac ? "Lost during evacuation" : `Killed ${run.call ? run.call.place : `on a run to ${runWhere(run)}`}`);
      this.staff.splice(this.staff.indexOf(p), 1);
      // Hold the ground and you can bring their kit home. What was in their gun is gone.
      const k = p.kit;
      if (won && k) this.stock([k.gun, k.armour, k.baton ? "stunBaton" : null, k.medkit !== null ? "medkit" : null].filter((g): g is GearId => !!g));
    }
    for (const [id, r] of alive) {
      const p = this.person(id);
      if (!p) continue;
      p.health = Math.max(1, Math.min(p.stats.health, r.health));
      if (r.kit) p.kit = r.kit;
    }
    run.team = run.team.filter((id) => alive.has(id));
    const spoils = AMBUSH_SPOILS[result.outcome];
    const items = result.recovered ?? (spoils.item ? [spoils.item] : []);
    for (const item of items) if (!this.trophies.includes(item)) this.trophies.push(item);
    // Their guns go on the shelf; the bodies and prisoners are what count as kills.
    const guns = items.map((i) => GUNS.find((g) => GEAR[g].name === i)).filter((g): g is (typeof GUNS)[number] => !!g);
    this.stock(guns);
    this.kills += items.length - guns.length;
    this.salvage(items, guns.length, result.race);
    if (result.race) this.encounters[result.race] = (this.encounters[result.race] ?? 0) + 1;
    if (result.race && result.tally) this.learnFrom(result.race, result.tally, result.outcome, !!result.commanderDown);
    if (items.some((i) => i.includes("ommander"))) this.news.push("You brought down one of their leaders");
    if (items.length && run.call) {
      run.loot.scrap += SIGHTING_SCRAP;
      for (const p of this.staff) if (p.loyalty !== undefined) p.loyalty = Math.min(100, p.loyalty + SIGHTING_LOYALTY);
      this.news.push("Word gets round that you came when called");
    }
    if (dead.length) this.news.push(`Lost on the run: ${dead.map((p) => p.name).join(", ")}`);
    if (this.homeCity && run.area !== undefined) {
      const infestation = run.call?.kind === "infestation";
      const change = evac ? 0 : relay ? -12 : won ? (infestation ? -35 : -22) : infestation ? 12 : 7;
      incident(this.threat, run.area, change);
      if (run.call) this.investigate(run.call);
      if (won) this.recovery[run.area].contacted = true;
      observeArea(this.threat, run.area, "Battle", this.day, this.trust);
    }
    this.localSupport(result, run.call ? run.call.caller + " " + run.call.place : runWhere(run), !!run.call);
    this.endRun(run, spoils.share);
    this.backfill();
  }

  /**
   * What comes off the bodies besides themselves: a Brute's armour plates are alien alloy, and a
   * leader carries a spare power cell.
   */
  private salvage(items: string[], guns: number, race?: RaceId): void {
    const bodies = items.length - guns;
    const leaders = items.filter((i) => i.includes("ommander")).length;
    if (race === "brute") this.supplies.alloy += BRUTE_ALLOY * bodies;
    this.supplies.cells += leaders;
    if (race === "brute" && bodies) this.news.push(`Cut ${BRUTE_ALLOY * bodies} alloy plates off the Brute${bodies === 1 ? "" : "s"}`);
    if (leaders) this.news.push(`Took a spare power cell off their leader`);
  }

  /**
   * How well your people can read a race before a fight: one step for each fight against it,
   * and two more once research has opened up one of their leaders.
   */
  knowledge(race: RaceId): number {
    const leaders = ["commanderAutopsy", "commanderInterrogation"].some((id) => this.research.done.includes(id));
    return (this.encounters[race] ?? 0) + (race === "strider" && this.prologue && prologueWon(this.prologue) ? 1 : 0) + (leaders ? 2 : 0);
  }

  /**
   * The aliens learn from a fight how you fought it. Any that got away spread it faster; losing
   * their commander, or your having worked out how their leaders think, slows it down.
   */
  learnFrom(race: RaceId, tally: Tally, outcome: Outcome, commanderDown: boolean): void {
    const before = this.learned[race] ?? noHabits();
    const researched = ["commanderAutopsy", "commanderInterrogation"].some((id) => this.research.done.includes(id));
    const after = learn(before, observe(tally), { escaped: outcome === "fled" || outcome === "wiped", commanderDown, researched });
    this.learned[race] = after;
    this.news.push(...adaptNews(race, before, after));
  }

  /** Run for it instead of fighting: drop everything, and maybe get hurt getting away. */
  fleeAmbush(): void {
    const run = this.ambush;
    if (!run) throw new Error("No fight to run from");
    if (run.call?.kind === "evacuation") {
      this.recordTrust(run.call.caller + " " + run.call.place, "Left before boarding", 0);
      this.endRun(run, 0);
      return;
    }
    for (const id of run.team) {
      const p = this.person(id)!;
      this.rec(p).ranFrom++;
      if (this.rand() < 0.4) p.health = Math.max(1, p.health - Math.ceil(p.stats.health * (0.2 + this.rand() * 0.2)));
    }
    if (this.homeCity && run.area !== undefined) incident(this.threat, run.area, run.call?.kind === "infestation" ? 12 : 7);
    if (run.call) this.recordTrust(run.call.caller + " " + run.call.place, "Withdrew before engaging", 0);
    this.endRun(run, 0);
  }

  private person(id: number): Person | undefined {
    return this.staff.find((p) => p.id === id);
  }

  /** Takes someone onto the staff, working out everything their attributes give them. */
  private join(p: Person) {
    this.wearInnate(p, settle(p));
    this.staff.push(p);
  }

  /**
   * Armour someone used to have as part of themselves (a police officer's, a guard's, from before
   * armour was only ever worn) becomes something they wear, or goes in the stores if they wear better.
   */
  wearInnate(p: Person, innate: number): void {
    if (innate <= 0) return;
    const item: ArmourId = innate >= GEAR.stabVest.armour! ? "stabVest" : "paddedJacket";
    p.kit ??= legacyKit(p.role);
    if (!p.kit.armour) p.kit.armour = item;
    else if (p.kit.armour !== item) this.stock([item]);
  }

  /**
   * Lets practice teach someone: rolls growth, works out their numbers again, and notes it on their
   * record. `why` keeps each chance's dice its own. Returns what changed.
   */
  private improve(p: Person, practice: Practice, why: string): Change[] {
    if (!p.attributes) settle(p);
    p.ceiling ??= rollCeiling(p.attributes!, growthDice(p.id, -1, "ceiling"));
    return this.changed(p, grow(profileOf(p), p.ceiling, practice, growthDice(p.id, this.day, why)));
  }

  /** Works their numbers out again after a change, and keeps it on their record. */
  private changed(p: Person, cs: Change[]): Change[] {
    if (!cs.length) return cs;
    settle(p);
    const r = this.rec(p);
    r.grown ??= {};
    for (const c of cs) r.grown[c.trait] = (r.grown[c.trait] ?? 0) + c.by;
    this.offerPerk(p);
    return cs;
  }

  /** Once someone has learned enough by doing, offers them three perks that fit, if none is waiting. */
  private offerPerk(p: Person) {
    const have = p.perks ?? [];
    if (p.perkOffer?.length || perksEarned(learnedPoints(this.rec(p))) <= have.length) return;
    const offer = rollOffer(this.rec(p), p.skills!, have, growthDice(p.id, have.length, "perk"));
    if (!offer.length) return;
    p.perkOffer = offer;
    this.news.push(`${p.name} has picked up a knack: choose a perk on the staff screen`);
  }

  /** Takes one of the perks on offer to someone. */
  pickPerk(id: number, perk: PerkId): void {
    const p = this.person(id);
    if (!p?.perkOffer?.includes(perk)) throw new Error("That perk isn't on offer");
    (p.perks ??= []).push(perk);
    p.perkOffer = undefined;
    settle(p);
    this.news.push(`${p.name} took ${PERKS[perk].name}: ${PERKS[perk].does.toLowerCase()}`);
    // Learned enough for another already.
    this.offerPerk(p);
  }

  /** What a fight taught someone who walked away from it, and what it cost them. Tells the player. */
  private afterFight(p: Person, d: Deeds, healthLeft: number) {
    const learned = this.improve(p, fightPractice(d), "fight");
    const lost = this.changed(p, scars(profileOf(p), d, healthLeft, growthDice(p.id, this.day, "scars")));
    if (learned.length) this.news.push(`${p.name} learned from it: ${describeChanges(learned)}`);
    if (lost.length) this.news.push(`${p.name} isn't the same after that: ${describeChanges(lost)}`);
  }

  /** Someone's service record, started now for anyone who somehow has none. */
  rec(p: Person): ServiceRecord {
    return (p.record ??= newRecord(this.day, "With you before records were kept"));
  }

  /** Writes someone into the roll of those who've gone. Call before taking them off the staff. */
  private depart(p: Person, died: boolean, how: string) {
    this.gone.push({ id: p.id, name: p.name, role: p.role, day: this.day, died, how, record: this.rec(p) });
  }

  /** Brings a run home with a share of what it found. */
  private endRun(run: Run, share = 1) {
    const kept = emptySupplies();
    addSupplies(kept, run.loot, share);
    // Arms are sorted onto the armoury shelves.
    const arms = Array.from({ length: kept.arms }, () => rollArms(this.rand));
    this.stock(arms);
    addSupplies(this.supplies, kept);
    this.supplies.arms = 0;
    for (const id of run.team) {
      const p = this.person(id);
      if (!p) continue;
      delete p.away;
      const r = this.rec(p);
      r.runs++;
      if (run.repair) {
        r.carsFixed++;
        this.improve(p, CAR_FIXED, `car:${run.id}`);
      }
    }
    const car = this.vehicles.find((v) => v.id === run.vehicle);
    if (car) delete car.away;
    this.runs.splice(this.runs.indexOf(run), 1);
    this.quartermaster();
    if (!run.team.length || run.site === "community") return;
    if (run.patrol) {
      this.news.push("Back from " + runWhere(run));
      return;
    }
    if (run.repair) {
      const name = carName(this.ids.vehicle - 1);
      this.vehicles.push({ id: this.ids.vehicle++, name });
      this.news.push(`${name[0].toUpperCase()}${name.slice(1)} is running`);
      return;
    }
    if (run.call) {
      this.news.push(`Back from ${run.call.place}${kept.scrap ? `, with ${kept.scrap} scrap off its kit` : ""}`);
      return;
    }
    if (this.homeCity && run.area !== undefined && !run.ambush && run.daysLeft <= 0) {
      observeArea(this.threat, run.area, run.search ? "Scouts" : "Supply team", this.day, this.trust);
      this.news.push(`${AREAS[run.area]} · Estimated threat ${this.assessment(run.area).label}`);
    }
    if (run.recruit) {
      const met = this.candidates.length;
      this.news.push(`Back from the streets${met ? `: ${met} ${met === 1 ? "person wants" : "people want"} to talk` : ", with nobody"}`);
    } else if (run.search) {
      const n = run.found ?? 0;
      this.news.push(`Back from searching${n ? `: ${n} new place${n === 1 ? "" : "s"} to scavenge` : ", with nowhere new"}`);
    } else {
      const found = arms.length ? ` (${arms.map((g) => GEAR[g].name.toLowerCase()).join(", ")})` : "";
      this.news.push(`Back from ${runWhere(run)}: ${describeSupplies(kept)}${found}`);
    }
  }

  private get fallback() {
    return this.homeCity ? { ...LIAISON, name: "Local volunteer" } : LIAISON;
  }

  /** A local steps up if the entire team is lost. */
  private backfill() {
    if (this.staff.length) return;
    this.join({ ...this.fallback, stats: { ...LIAISON.stats }, id: this.ids.person++, base: this.bases[0]?.id ?? null, job: "construction", kit: legacyKit(LIAISON.role), record: newRecord(this.day, this.homeCity ? "Stepped up to keep the shelter going" : "Sent by the council") });
    this.quartermaster();
    this.news.push(this.homeCity ? "A local volunteer has taken over the shelter" : "With nobody left, the council sends a liaison");
  }

  /** How much trouble a team gets into next to an ordinary one, from its best lookout. */
  watch(team: number[]): number {
    let best = -1;
    for (const id of team) {
      const p = this.person(id);
      if (p?.attributes) best = Math.max(best, lookout(profileOf(p)));
    }
    return best < 0 ? 1 : riskShare(best);
  }

  private findShareOf(id: number): number {
    const p = this.person(id);
    return p?.attributes ? findShare(profileOf(p)) : 1;
  }

  /** One day of a run: finds, or trouble. */
  private runDay(run: Run) {
    // Answering a call runs by the hour, not the day; see `travel`.
    if (run.call) return;
    if (run.site === "community") {
      for (const id of run.team) this.rec(this.person(id)!).daysOut++;
      return;
    }
    const size = run.team.length;
    for (const id of run.team) {
      const p = this.person(id);
      if (!p) continue;
      this.rec(p).daysOut++;
      if (!run.recruit && !run.repair) this.improve(p, RUN_DAY, `run:${run.id}`);
    }
    if (run.patrol && run.area !== undefined) {
      const area = run.area;
      if (this.rand() < .15 + this.threat.areas[area].activity / 160) {
        run.ambush = true;
        this.news.push(AREAS[area] + " patrol spotted an alien");
      } else {
        incident(this.threat, area, -6);
        observeArea(this.threat, area, "Patrol", this.day, this.trust);
        this.recovery[area].contacted = true;
        this.endRun(run);
      }
      return;
    }
    if (this.rand() < dayRisk(run.site, size, this.watch(run.team))) {
      // The existing run odds cover all trouble. More activity shifts accidents towards ambushes.
      const accidentShare = run.area === undefined ? .5 : .75 - this.threat.areas[run.area].activity / 200;
      if (this.rand() < accidentShare) {
        // Someone gets hurt: a fall, a fight with other scavengers, a collapse. They come home now.
        const p = this.person(run.team[Math.floor(this.rand() * size)])!;
        p.health = Math.max(1, p.health - Math.ceil(p.stats.health * (0.25 + this.rand() * 0.25)));
        this.rec(p).injuries++;
        this.news.push(`${p.name} was hurt at ${runWhere(run)}`);
        this.endRun(run);
      } else {
        run.ambush = true;
        this.news.push(`The run to ${runWhere(run)} has run into an alien`);
      }
      return;
    }
    if (run.recruit) {
      if (!this.homeCity) this.recruitDay(run);
      if (--run.daysLeft <= 0) this.endRun(run);
      return;
    }
    if (run.repair) {
      if (--run.daysLeft <= 0) this.endRun(run);
      return;
    }
    if (run.search) {
      this.searchDay(run);
      if (--run.daysLeft <= 0) this.endRun(run);
      return;
    }
    // Runs saved before places had stock just went to a kind of place.
    const place = run.place ? this.places.find((p) => p.id === run.place) : this.findPlace(run.site);
    if (place) {
      const loot = dayLoot(place, run.team.map((id) => this.findShareOf(id)), this.rand);
      addSupplies(run.loot, loot);
      // Everyone on the team gets an even share of the credit.
      const total = Object.values(loot).reduce((n, v) => n + v, 0);
      for (const id of run.team) {
        const p = this.person(id);
        if (p) this.rec(p).found += total / size;
      }
    }
    if (!place || isEmpty(place)) {
      if (place) {
        this.places.splice(this.places.indexOf(place), 1);
        this.news.push(`${place.name} is picked clean`);
        run.daysLeft = 0;
      }
      this.endRun(run);
    } else if (--run.daysLeft <= 0) this.endRun(run);
  }

  /** Everyone eats; whoever can't goes hungry, and the long hungry start to leave. */
  private eat() {
    let food = this.supplies.food;
    for (const p of [...this.staff].sort((a, b) => a.id - b.id)) {
      if (food >= RATION) {
        food -= RATION;
        p.hunger = 0;
      } else p.hunger = (p.hunger ?? 0) + 1;
    }
    // Families eat after the workers. When they go without, the one who brought them remembers.
    let unfed = 0;
    for (const p of this.staff) {
      for (let d = 0; d < (p.dependants ?? 0); d++) {
        if (food >= RATION) food -= RATION;
        else {
          unfed++;
          if (d === 0 && p.loyalty !== undefined) p.loyalty = Math.max(0, p.loyalty - FAMILY_HUNGER_PENALTY);
        }
      }
    }
    if (unfed) this.news.push(`${unfed} of the families went hungry`);
    this.supplies.food = food;
    const hungry = this.staff.filter((p) => p.hunger);
    if (hungry.length) this.news.push(`${hungry.length} went hungry today`);
    for (const p of hungry) this.rec(p).hungryDays++;
    for (const p of hungry) {
      if (this.staff.length <= 1 || p.away || (p.hunger ?? 0) < DESERT_AFTER || this.rand() >= DESERT_CHANCE) continue;
      this.depart(p, false, "Left to find food elsewhere");
      this.staff.splice(this.staff.indexOf(p), 1);
      this.news.push(`${p.name} left to find food elsewhere`);
    }
  }

  /**
   * Takes on the people who walked out of the prologue, once. A volunteer keeps the shelter going if nobody survived.
   */
  enlist(people: (Omit<Person, "id" | "base" | "job"> & { deeds?: Deeds })[], fallen: { name: string; role: string; deeds: Deeds }[] = []): void {
    if (this.staff.length) return;
    const base = this.bases[0]?.id ?? null;
    const city = this.prologue?.city;
    const firstNight = (deeds: Deeds | undefined): ServiceRecord => {
      const r = newRecord(this.day, city ? `Walked out of ${city} on the first night` : "There on the first night");
      if (deeds) {
        r.fights = 1;
        if (prologueWon(this.prologue)) r.won = 1;
        if (this.prologue?.outcome === "fled") r.fled = 1;
        addDeeds(r.deeds, deeds);
      }
      return r;
    };
    // One keeps the notes, everyone else digs. The first job is getting underground.
    (people.length ? people : [this.fallback]).forEach((p, i) => {
      const { deeds, ...person } = p as typeof p & { deeds?: Deeds };
      const record = people.length ? firstNight(deeds) : newRecord(this.day, this.homeCity ? "Stepped up to keep the shelter going" : "Sent by the council");
      const joined: Person = { ...person, gender: person.gender ?? genderFor(person.name), stats: { ...p.stats }, id: this.ids.person++, base, job: i === 0 ? "research" : "construction", kit: p.kit ? { ...p.kit } : legacyKit(p.role), record };
      this.join(joined);
      // The first night taught them something too, and may have cost them.
      if (deeds) this.afterFight(joined, deeds, joined.health / joined.stats.health);
    });
    // The ones who didn't make it out are remembered too.
    for (const f of fallen) {
      const record = firstNight(f.deeds);
      record.how = city ? `There in ${city} on the first night` : "There on the first night";
      this.gone.push({ id: 0, name: f.name, role: f.role, day: this.day, died: true, how: city ? `Killed in ${city} on the first night` : "Killed on the first night", record });
    }
    this.quartermaster();
  }

  /** Everyone fit and on construction at a base. */
  builders(baseId: number): Builder[] {
    return this.staff
      .filter((p) => p.base === baseId && p.job === "construction" && !p.away && fitToWork(p))
      .map((p) => ({ id: p.id, skill: buildSkill(p) * workPace(p) }));
  }

  /** Moves someone to another base. They start work there the next day. */
  transfer(personId: number, baseId: number): void {
    const p = this.staff.find((x) => x.id === personId);
    if (!p || !this.bases.some((b) => b.id === baseId)) throw new Error("No such person or base");
    p.base = baseId;
  }

  /** Days until the council's next grant. */
  get nextGrant(): number {
    return GRANT_DAYS - ((this.day - (this.recognitionDay ?? 0)) % GRANT_DAYS);
  }

  /** Whether some base can hold a live alien. */
  get containment(): boolean {
    return this.bases.some((b) => b.layout.stats().capacity.containment > 0);
  }

  /** Working labs across every base. */
  get labs(): number {
    return this.bases.reduce((n, b) => n + Math.floor(b.layout.stats().capacity.science / ROOMS.lab.provides.science!), 0);
  }

  /** What research can draw on: what's been brought home, the rooms, and the stores. */
  lab(): Lab {
    return { recovered: this.recovered, containment: this.containment, labs: this.labs, stores: this.armoury };
  }

  /**
   * Projects you could work on, with what's stopping each. Ones needing things you never got stay
   * hidden, and so does anything not in the game yet; the tech tree shows the lot (`tree`).
   */
  projects(): { project: Project; blocker: string | null; progress: number }[] {
    return this.tree().filter(({ project: p }) => !p.planned && (!p.items || p.items.some((i) => this.recovered.includes(i))));
  }

  /** Every project in the tech tree, with what's stopping each. */
  tree(): { project: Project; blocker: string | null; progress: number }[] {
    const lab = this.lab();
    return PROJECTS.map((p) => ({ project: p, blocker: blocker(p, this.research, lab), progress: this.research.progress[p.id] ?? 0 }));
  }

  /**
   * Picks what everyone on research works on. Reverse-engineering takes its item off the shelf the
   * first time it's started, and it doesn't come back.
   */
  setResearch(id: string | null): void {
    const p = id ? project(id) : null;
    if (p && blocker(p, this.research, this.lab())) throw new Error("Can't research that yet");
    if (p?.consumes && !this.research.stripped?.includes(p.id)) {
      this.armoury[p.consumes]--;
      (this.research.stripped ??= []).push(p.id);
      this.news.push(`${GEAR[p.consumes].name} taken apart for ${p.name.toLowerCase()}`);
    }
    this.research.active = id;
  }

  /** Captured guns whose heat our people have learned to vent. */
  vented(): GunId[] {
    return Object.entries(VENTS).filter(([id]) => this.research.done.includes(id)).map(([, g]) => g as GunId);
  }

  /** Research points a day from everyone on it, labs and research bases making it go faster. */
  researchRate(): number {
    let rate = 0;
    for (const p of this.staff) rate += this.researchBy(p);
    return rate;
  }

  /** Research points a day from one person: nothing unless they're on it, at a base, and fit. */
  researchBy(p: Person): number {
    if (p.job !== "research" || p.base === null || p.away || !fitToWork(p)) return 0;
    const base = this.bases.find((b) => b.id === p.base);
    if (!base) return 0;
    const lab = base.layout.stats().capacity.science > 0 ? LAB_BONUS : 0;
    const sp = base.layout.specialism();
    return p.aptitude * workPace(p) * (1 + lab + (sp.role === "research" ? sp.bonus / 100 : 0));
  }

  /** Days until the active project is done at today's rate, or null if it isn't moving. */
  researchEta(): number | null {
    const id = this.research.active;
    const rate = this.researchRate();
    if (!id || rate <= 0) return null;
    return Math.ceil((project(id).points - (this.research.progress[id] ?? 0)) / rate);
  }

  /** One day of everyone's work: healing, research and the building sites. `day` is the day it ends on. */
  private workDay(day: number): Completion[] {
    this.today = day;
    const opening = { food: this.supplies.food, medicine: this.supplies.medicine };
    // What everyone at home spends the day on, before anything changes it.
    for (const p of this.staff) {
      if (p.away) continue;
      const r = this.rec(p);
      const job: Job = fitToWork(p) ? p.job : "rest";
      r.days[job] = (r.days[job] ?? 0) + 1;
      if (job === "construction" && p.base !== null) this.improve(p, scale(DAY_PRACTICE.construction, workPace(p)), "construction");
    }
    // Hunger prevents healing. Neighbours feed one patient until somebody can scavenge.
    if (this.homeCity && this.staff.length && !this.staff.some(p => p.away || fitToWork(p)) && this.supplies.food < RATION) {
      this.supplies.food = RATION;
      this.news.push("Neighbours brought a meal for an injured survivor");
    }
    this.eat();
    dailyCare(this.staff, this.supplies, (nurse, p) => this.improve(nurse, NURSED, `nursed:${p.id}`));
    this.keepPromises(day);
    this.disloyal();
    for (let i = this.candidates.length - 1; i >= 0; i--) if (this.candidates[i].until < day) this.candidates.splice(i, 1);
    for (const run of [...this.runs]) if (!run.ambush) this.runDay(run);
    const id = this.research.active;
    const armed = id ? GUNS.filter((g) => GEAR[g].research === id) : [];
    if (id) {
      for (const p of this.staff) {
        const by = this.researchBy(p);
        if (!by) continue;
        this.rec(p).research += by;
        this.improve(p, scale(DAY_PRACTICE.research, workPace(p)), "research");
      }
      const done = (this.research.progress[id] ?? 0) + this.researchRate();
      this.research.progress[id] = done;
      if (done >= project(id).points) {
        this.research.done.push(id);
        this.research.active = null;
        this.news.push(`Research complete: ${project(id).name}`);
        const grants = project(id).grants;
        if (grants) for (const [k, n] of Object.entries(grants) as [Material, number][]) this.supplies[k] += n;
        // Alien guns on the shelf can be handed out now.
        if (armed.some((g) => this.armoury[g])) this.quartermaster();
      }
    }
    const done: Completion[] = [];
    for (const base of this.bases) {
      base.layout.setCrew(this.builders(base.id));
      for (const item of base.layout.workDay()) done.push({ base, item });
    }
    const beforeProduction = { food: this.supplies.food, medicine: this.supplies.medicine };
    this.harvest();
    if (this.homeCity && this.bases.length && this.trust >= WALK_IN_TRUST && day % 7 === 0 && this.rand() < (this.trust >= RECOGNITION_TRUST ? .6 : .35)) {
      const visitor = rollCandidate(this.ids.candidate++, this.bases[0].id, day, this.rand);
      this.candidates.push(visitor);
      this.news.push(`${visitor.name} heard about your work and wants to join. Check Recruitment.`);
    }
    if (this.homeCity && this.bases.length) {
      activityDay(this.threat, day, this.trust);
      this.recovery.forEach((r, area) => {
        if (!this.runs.some(run => run.area === area && run.ambush))
          recoveryDay(area, r, this.threat.areas[area].activity, this.supplies, this.news);
      });
      this.communityDay(opening, beforeProduction);
    }
    if (this.bases.length && this.rand() < CALL_CHANCE) {
      const base = this.bases[Math.floor(this.rand() * this.bases.length)];
      const call = rollCall(this.ids.call++, base.id, this.time + this.rand() * DAY_MS, this.rand);
      if (this.homeCity) {
        call.area = incidentArea(this.threat, call.id);
        call.kind = missionFor(this.threat.seed, call.id);
      }
      this.calls.push(call);
    }
    for (const k of Object.keys(this.market) as Traded[]) this.market[k] = 1 + (this.market[k] - 1) * MARKET_EASE;
    const sinceGrant = day - (this.recognitionDay ?? 0);
    if ((!this.homeCity || this.sponsored) && sinceGrant > 0 && sinceGrant % GRANT_DAYS === 0) {
      this.funds += GRANT;
      this.news.push(`${this.sponsored ? "Local government" : "The council"} sends $${(GRANT / 1e6).toFixed(1)}M`);
    }
    return done;
  }

  /** Whole days since the campaign began. Construction moves on at each day boundary. */
  get day(): number {
    return Math.floor((this.time - CAMPAIGN_START) / DAY_MS);
  }

  /** Anywhere near a city counts as that city (even a click that lands in its harbour); otherwise open land. */
  survey(ll: LatLon, land: boolean): Survey {
    const near = nearestCity(ll);
    const site: Site | null = near.km <= CITY_RADIUS_KM ? "city" : land ? "remote" : null;
    const city = site === "city" ? near.city : undefined;
    if (city) ll = city;
    const cost = site && this.bases.length ? FOUNDING_COST[site] : 0;
    const out = (reason: string | null): Survey => ({ site, city, cost, reason });
    if (this.homeCity && this.bases.length) return out(this.sponsored ? "Local funding covers your home base. New sites need a separate agreement." : "Only one base can operate during the city phase");
    if (this.homeCity && city?.name !== this.homeCity.name) return out(`Establish your base in ${this.homeCity.name}`);
    if (!site) return out("Bases need dry land");
    if (this.bases.length >= MAX_BASES) return out(`Command can't run more than ${MAX_BASES} bases`);
    if (!this.bases.length && site !== "city") return out("The first base has to be hidden in a city");
    const crowded = this.bases.find((b) => distanceKm(ll, b) < MIN_SPACING_KM);
    if (crowded) return out(`Too close to ${crowded.name}`);
    if (cost > this.funds) return out("Not enough funds");
    return out(null);
  }

  found(ll: LatLon, land: boolean): BaseRecord {
    const s = this.survey(ll, land);
    if (s.reason) throw new Error(s.reason);
    const seed = hashText(s.city?.name ?? `${ll.lat.toFixed(1)},${ll.lon.toFixed(1)}`);
    const layout = BaseLayout.starter(s.site!, seed);
    layout.day = this.day;
    this.funds -= s.cost;
    // A covert base sits under the city itself.
    if (s.city) ll = { lat: s.city.lat, lon: s.city.lon };
    const id = this.ids.base++;
    const base: BaseRecord = {
      id,
      name: `Base ${CALLSIGNS[(id - 1) % CALLSIGNS.length]}`,
      lat: ll.lat,
      lon: ll.lon,
      site: s.site!,
      city: s.city?.name,
      layout,
    };
    this.bases.push(base);
    // The first base takes in everyone who has been waiting for a roof.
    for (const p of this.staff) if (p.base === null) p.base = id;
    return base;
  }

  /** Lends the shared purse to a base while you build in it. Call `settle` after every change. */
  open(base: BaseRecord): BaseLayout {
    base.layout.funds = this.funds;
    base.layout.scrap = this.supplies.scrap;
    base.layout.setCrew(this.builders(base.id));
    return base.layout;
  }

  settle(base: BaseRecord): void {
    this.funds = base.layout.funds;
    this.supplies.scrap = base.layout.scrap;
  }

  /** Set only when a UI time advance stops to show a newly received call. */
  callNotice?: Call;

  /** Runs the clock to a new time; construction in every base moves on a day at a time. */
  advanceTo(time: number, stopOnCall = false): Completion[] {
    this.callNotice = undefined;
    const done: Completion[] = [];
    // Everything waits while a run is in a fight.
    while (this.time < time && !this.ambush) {
      const boundary = CAMPAIGN_START + (this.day + 1) * DAY_MS;
      this.observeCalls();
      let notice: Call | undefined;
      if (stopOnCall) for (const c of this.calls) {
        if (!c.heard && (!notice || c.at < notice.at)) notice = c;
      }
      const step = Math.min(time, boundary, notice ? Math.max(this.time, notice.at) : Infinity);
      const interrupted = advanceTravel(this, step, run => this.endRun(run));
      if (interrupted && this.time < boundary) break;
      this.time = step;
      if (step === boundary) done.push(...this.workDay(this.day));
      this.observeCalls();
      if (stopOnCall && this.recognitionPending) break;
      if (notice?.heard) {
        this.callNotice = notice;
        break;
      }
    }
    for (const base of this.bases) base.layout.setCrew(this.builders(base.id));
    return done;
  }

  advanceDays(days: number, stopOnCall = false): Completion[] {
    // Land just after the day boundary so a partial day already elapsed isn't lost or double counted.
    const target = CAMPAIGN_START + (this.day + days) * DAY_MS;
    return this.advanceTo(Math.max(target, this.time), stopOnCall);
  }

  /** Where a team's fight happens: the city their base hides under, or the nearest one. */
  fightCity(team: number[]): City {
    return cityOf(this.bases.find((b) => b.id === this.person(team[0])?.base) ?? this.bases[0]);
  }

  /** Radar cover of each base, for drawing on the globe. */
  radar(): { lat: number; lon: number; nmi: number }[] {
    return this.bases.map((b) => ({ lat: b.lat, lon: b.lon, nmi: b.layout.stats().radar })).filter((r) => r.nmi > 0);
  }

  save(): SavedCampaign {
    return toSave(this);
  }

  static load(data: SavedCampaign): Campaign {
    const c = new Campaign();
    restore(c, data);
    return c;
  }
}
