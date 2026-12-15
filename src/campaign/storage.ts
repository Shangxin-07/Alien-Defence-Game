import { Campaign } from "./campaign";
import { project } from "./tech";

export const SAVE_KEY = "alien-defence.campaign.v1";
export const BACKUP_KEY = SAVE_KEY + ".backup";

export function decodeSave(raw: string): Campaign {
  const data = JSON.parse(raw);
  if (data?.version !== 1 || !Number.isFinite(data.time) || !Number.isFinite(new Date(data.time).getTime())
    || !Number.isFinite(data.funds) || !Number.isSafeInteger(data.nextId) || !Array.isArray(data.bases)) {
    throw new Error("Invalid campaign");
  }
  const c = Campaign.load(data);
  if (c.research.active && !project(c.research.active)) throw new Error("Unknown project");
  for (const b of c.bases) {
    if (!Number.isFinite(b.lat) || !Number.isFinite(b.lon) || typeof b.name !== "string") throw new Error("Invalid base");
    b.layout.stats();
  }
  for (const r of c.runs) {
    if (!r.team.length || r.team.some(id => !c.staff.some(p => p.id === id))) throw new Error("Invalid team");
  }
  return c;
}

type Store = Pick<Storage, "getItem" | "setItem">;

/** Keep unreadable data intact until the player explicitly replaces it. */
export class CampaignStorage {
  private original: string | null = null;
  private protected = true;
  warning = "";

  constructor(private storage: () => Store) {}

  load(): Campaign {
    try {
      this.original = this.storage().getItem(SAVE_KEY);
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
