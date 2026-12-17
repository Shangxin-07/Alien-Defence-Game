import type { Campaign } from "./campaign";
import type { Person } from "./staff";
import { profileOf } from "./staff";
import { priceShare, talk } from "../tactical/attributes";
import { MARKET_PRICE, SCRAP_SALE, Traded, marketCost } from "./scavenge";
import { ROOMS } from "../base/rooms";

export const CROP_DAYS = 12;

export function harvest(c: Campaign) {
  for (const base of c.bases) {
    for (const it of base.layout.items.values()) {
      const food = ROOMS[it.type].provides.food;
      if (!food || base.layout.status(it.uid) !== "online") continue;
      const key = `${base.id}:${it.uid}`;
      const days = (c.crops[key] = (c.crops[key] ?? 0) + 1);
      if (days === CROP_DAYS) c.news.push(`First crop in at ${base.name}`);
      if (days >= CROP_DAYS) c.supplies.food += food;
    }
  }
}

export function buyCost(c: Campaign, kind: Traded, n: number): number {
  if (c.sponsored) return MARKET_PRICE[kind] * n / 2;
  const by = c.haggler();
  return Math.round((marketCost(kind, n, c.market[kind]) * (by ? priceShare(profileOf(by)) : 1)) / 1000) * 1000;
}

export function haggler(c: Campaign): Person | null {
  let best: Person | null = null;
  for (const p of c.staff) if (!p.away && p.attributes && (!best || talk(profileOf(p)) > talk(profileOf(best)))) best = p;
  return best;
}

export function sellScrap(c: Campaign, n: number) {
  if (!Number.isSafeInteger(n) || n <= 0 || n > c.supplies.scrap) throw new Error("Invalid scrap sale");
  c.supplies.scrap -= n;
  c.funds += n * SCRAP_SALE;
}
