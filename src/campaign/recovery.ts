import type { Supply, Supplies } from "./scavenge";
import { AREAS } from "./threat";

export const CALM_DAYS = 3;
export const REPAIR_COST = 3;
export const DELIVERY_DAYS = 7;

interface Service {
  name: string;
  supply: Supply;
  quantity: number;
  story: string;
}

/** Same area order as the city schematic. */
export const SERVICES: Service[] = [
  { name: "Community kitchen", supply: "food", quantity: 5, story: "Families cook together in the school hall and set aside meals for the shelter." },
  { name: "Fuel depot", supply: "fuel", quantity: 3, story: "Drivers can reach the pumps again and share fuel from the reserve tanks." },
  { name: "Health clinic", supply: "medicine", quantity: 2, story: "The nurses reopen the treatment rooms and pack medical supplies for your team." },
  { name: "Trade co-op", supply: "chemicals", quantity: 2, story: "Shopkeepers trade across the market again and source chemicals for the workshop." },
  { name: "Salvage yard", supply: "scrap", quantity: 3, story: "The river crews strip damaged machinery and bring usable parts to the base." },
  { name: "Watch post", supply: "ammo", quantity: 2, story: "Local wardens hold the bridge and share spare ammunition from the station." },
];

export interface Recovery {
  contacted: boolean;
  calm: number;
  repaired: boolean;
  open: boolean;
  warning: boolean;
  worked: number;
  deliveries: number;
}

export function newRecovery(): Recovery[] {
  return AREAS.map(() => ({ contacted: false, calm: 0, repaired: false, open: false, warning: false, worked: 0, deliveries: 0 }));
}

export function serviceStatus(r: Recovery) {
  if (r.open) return r.warning ? "At risk" : "Open";
  if (r.calm >= CALM_DAYS) return "Ready";
  if (r.calm) return "Recovering";
  if (r.repaired) return "Suspended";
  return r.contacted ? "Exposed" : "Cut off";
}

/** Residents report observable progress, never the hidden activity score. A service that
 * is already running can weather more danger than people preparing to reopen one. */
export function recoveryDay(area: number, r: Recovery, activity: number, stores: Supplies, news: string[]) {
  if (!r.contacted) return;
  const service = SERVICES[area];
  const site = AREAS[area] + " · " + service.name;
  if (!r.open) {
    const wasReady = r.calm === CALM_DAYS;
    r.calm = activity <= 35 ? Math.min(CALM_DAYS, r.calm + 1) : 0;
    if (wasReady && !r.calm) news.push(site + " · Repairs postponed as activity returns");
    if (!wasReady && r.calm === CALM_DAYS) {
      if (r.repaired) {
        r.open = true;
        news.push(site + " has resumed work");
      } else news.push(site + " ready for repairs in City recovery");
    }
    return;
  }
  if (activity >= 55) {
    if (!r.warning) {
      r.warning = true;
      news.push(site + " at risk · Patrol today to protect it");
    } else {
      r.open = false;
      r.warning = false;
      r.calm = 0;
      news.push(site + " suspended · Restore calm to reopen it");
    }
    return;
  }
  if (r.warning) news.push(site + " is safe to operate again");
  r.warning = false;
  if (++r.worked === DELIVERY_DAYS) {
    r.worked = 0;
    r.deliveries++;
    stores[service.supply] += service.quantity;
    news.push(`${site} delivered ${service.quantity} ${service.supply}`);
  }
}
