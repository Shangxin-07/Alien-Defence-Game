import type { BaseLayout } from "./layout";
import type { RoomId } from "./rooms";

export interface Resident {
  id: number;
  name: string;
  duty: "building" | "research" | "recovery" | "rest" | "standby";
}

export type Occupancy = Map<number, Resident[]>;

/** The work plan owns construction assignments. Other duties only have a base,
 * so distribute them across suitable online rooms without changing the roster. */
export function stationStaff(layout: BaseLayout, residents: Resident[]): Occupancy {
  const rooms: Occupancy = new Map();
  const sites = new Map<number,number>();
  for (const [uid, job] of layout.plan()) for (const id of job.crew) sites.set(id,uid);
  const online = [...layout.items.values()].filter(i => i.type === "frontBuilding" || layout.status(i.uid) === "online");
  const preferences: Record<Resident["duty"], RoomId[]> = {
    building: ["workshop","stores"],
    research: ["lab"],
    recovery: ["medbay","quarters"],
    rest: ["quarters"],
    standby: ["quarters","workshop"],
  };
  for (const person of residents) {
    let uid = sites.get(person.id);
    if (uid === undefined) {
      const choices: RoomId[] = [...preferences[person.duty],"accessPoint","frontBuilding","lift","stairs"];
      for (const type of choices) {
        const candidates = online.filter(i => i.type === type);
        if (!candidates.length) continue;
        const count = (id: number) => rooms.get(id)?.length ?? 0;
        uid = candidates.reduce((a,b) => count(a.uid) <= count(b.uid) ? a : b).uid;
        break;
      }
    }
    if (uid === undefined) continue;
    const occupants = rooms.get(uid) ?? [];
    occupants.push(person.duty === "building" && !sites.has(person.id) ? {...person,duty:"standby"} : person);
    rooms.set(uid,occupants);
  }
  return rooms;
}
