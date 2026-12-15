import { nursing } from "../tactical/attributes";
import { GEAR, MEDIKIT_RESTOCK } from "./armoury";
import { MEDICINE_HEAL, Supplies } from "./scavenge";
import { Person, fitToWork, profileOf } from "./staff";

/** Apply daily healing before spending remaining medicine on supplies. */
export function dailyCare(staff: Person[], supplies: Supplies, onNursed: (nurse: Person, patient: Person) => void) {
  // Whoever at home knows most about medicine looks after the wounded.
  const nurse = staff.filter((p) => !p.away && fitToWork(p) && p.skills).sort((a, b) => b.skills!.medicine - a.skills!.medicine)[0];
  for (const p of staff) {
    if (p.hunger) continue;
    let heal = 1;
    // Medicine goes to whoever is too hurt to work, while it lasts.
    if (!fitToWork(p) && !p.away && supplies.medicine > 0) {
      supplies.medicine--;
      heal += nurse ? nursing(profileOf(nurse)) : MEDICINE_HEAL - 1;
      if (nurse) onNursed(nurse, p);
    }
    p.health = Math.min(p.stats.health, p.health + heal);
  }
  // Used medikits get restocked at home, after the wounded have had their share.
  for (const p of staff) {
    const k = p.kit;
    if (p.away || !k || k.medkit === null || k.medkit >= GEAR.medkit.tool!.uses || supplies.medicine < MEDIKIT_RESTOCK) continue;
    supplies.medicine -= MEDIKIT_RESTOCK;
    k.medkit = GEAR.medkit.tool!.uses;
  }
}
