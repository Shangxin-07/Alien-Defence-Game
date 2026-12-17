export const AID = {
  food: { amount: 5, trust: 1 },
  medicine: { amount: 2, trust: 2 },
};
export type Aid = keyof typeof AID;
export const AID_TYPES = Object.keys(AID) as Aid[];
export const DONATION_DAYS = 7;
export const PROJECT_DAYS = 3;
export const PROJECT_TRUST = 2;
export const PROJECTS = [
  "Repair the school roof", "Restore street lighting", "Rebuild the ambulance entrance",
  "Repair market stalls", "Clear debris from the quay", "Reinforce the footbridge",
];

function policy(reserve: number) {
  return { auto: false, reserve, next: 0, surplus: 0 };
}
export function newCommunity() {
  return { nextProject: 0, food: policy(7), medicine: policy(5) };
}
export type Community = ReturnType<typeof newCommunity>;

export function validateCommunity(state: Community) {
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!valid(state.nextProject) || AID_TYPES.some(k => {
    const p = state[k];
    return !p || typeof p.auto !== "boolean" || !valid(p.next) || !valid(p.surplus) ||
      !valid(p.reserve) || p.reserve < 1 || p.reserve > 99;
  })) throw new Error("Invalid community service settings");
}
