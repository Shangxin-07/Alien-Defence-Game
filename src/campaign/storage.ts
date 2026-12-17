import { validatePolitics } from "./politics";
import { Campaign } from "./campaign";
import { SAVE_VERSION } from "./save";
import { project } from "./tech";

const OLD_KEY = "alien-defence.campaign.v1";
export const SAVE_KEY = "alien-defence.campaign.v" + SAVE_VERSION;
export const BACKUP_KEY = SAVE_KEY + ".backup";

export function decodeSave(raw: string): Campaign {
  const data = JSON.parse(raw);
  if (data?.version !== SAVE_VERSION || !Number.isFinite(data.time) || !Number.isFinite(new Date(data.time).getTime())
    || !Number.isFinite(data.funds) || !Number.isSafeInteger(data.nextId) || !Array.isArray(data.bases)) {
    throw new Error("Invalid campaign");
  }
  const c = Campaign.load(data);
  if ((data.homeCity !== undefined && !c.homeCity) ||
      (c.prologue && c.prologue.city !== c.homeCity?.name) ||
      (c.bases.length && (!c.homeCity || c.bases.length > 2 || c.bases[0].city !== c.homeCity.name))) {
    throw new Error("Invalid home city");
  }
  validatePolitics(c);
  const branch = c.bases[1];
  if (branch && (!c.town || !c.region.agreement || branch.id === c.bases[0].id || branch.site !== "remote" ||
      Math.abs(branch.lat - c.town.lat) > 1e-6 || Math.abs(branch.lon - c.town.lon) > 1e-6)) throw new Error("Invalid regional base");
  if (c.research.active && !project(c.research.active)) throw new Error("Unknown project");
  for (const b of c.bases) {
    if (!Number.isFinite(b.lat) || !Number.isFinite(b.lon) || typeof b.name !== "string") throw new Error("Invalid base");
    b.layout.stats();
  }
  if (![c.ids.person, c.ids.run, c.ids.base].every(id => Number.isSafeInteger(id) && id > 0) ||
      c.bases.some(b => !Number.isSafeInteger(b.id) || b.id < 1 || b.id >= c.ids.base))
    throw new Error("Invalid campaign counters");
  if (c.runs.filter(r => r.call?.regional).length > 1 || c.calls.some(call => call.regional))
    throw new Error("Invalid regional dispatch");
  const staff = new Map(c.staff.map(p => [p.id, p]));
  const deployed = new Set<number>();
  const runs = new Set<number>();
  if (staff.size !== c.staff.length) throw new Error("Duplicate personnel");
  for (const p of c.staff) {
    if (!Number.isSafeInteger(p.id) || p.id < 1 || p.id >= c.ids.person ||
        (c.bases.length && !c.bases.some(b => b.id === p.base))) throw new Error("Invalid staff assignment");
  }
  for (const r of c.runs) {
    if (!Number.isSafeInteger(r.id) || r.id < 1 || r.id >= c.ids.run || runs.has(r.id) ||
        !Array.isArray(r.team) || !r.team.length) throw new Error("Invalid team");
    if (r.transferTo !== undefined && (r.team.length !== 1 || r.call || r.ambush || r.arrived ||
        r.site !== "sighting" || !Number.isFinite(r.arrive) || !branch ||
        !c.bases.some(b => b.id === r.transferTo) || staff.get(r.team[0])?.base === r.transferTo))
      throw new Error("Invalid transfer");
    runs.add(r.id);
    for (const id of r.team) {
      const p = staff.get(id);
      if (!p || deployed.has(id) || p.away !== r.id || (r.call && p.base !== r.call.base))
        throw new Error("Invalid team assignment");
      deployed.add(id);
    }
  }
  if (c.staff.some(p => p.away !== undefined && !deployed.has(p.id))) throw new Error("Missing deployment");
  return c;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Keep unreadable data intact until the player explicitly replaces it. */
export class CampaignStorage {
  private original: string | null = null;
  private protected = true;
  warning = "";

  constructor(private storage: () => Store) {}

  load(): Campaign {
    try {
      const store = this.storage();
      // Retire only the pre-city war and its recovery slot, leaving preferences intact.
      store.removeItem(OLD_KEY);
      store.removeItem(OLD_KEY + ".backup");
      this.original = store.getItem(SAVE_KEY);
      const campaign = this.original === null ? new Campaign() : decodeSave(this.original);
      this.protected = false;
      return campaign;
    } catch {
      this.warning = "Cannot load this save. Autosave is off. Open Saves to recover or export your data.";
      return new Campaign();
    }
  }

  save(campaign: Campaign, replace = false): boolean {
    if (this.protected && !replace) return false;
    try {
      const store = this.storage();
      const previous = store.getItem(SAVE_KEY);
      if (previous !== this.original) {
        this.protected = true;
        this.warning = "Save changed in another tab. Autosave stopped. Export this session or reload.";
        return false;
      }
      const raw = JSON.stringify(campaign.save());
      if (previous !== raw) {
        if (previous !== null && !this.protected) store.setItem(BACKUP_KEY, previous);
        store.setItem(SAVE_KEY, raw);
      }
      this.original = raw;
      this.protected = false;
      this.warning = "";
      return true;
    } catch {
      this.warning = "Could not save. Export this session from Saves before leaving.";
      return false;
    }
  }

  current(): string | null {
    return this.original;
  }

  backup(): string | null {
    return this.storage().getItem(BACKUP_KEY);
  }
}
