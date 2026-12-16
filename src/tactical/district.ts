/** A district shapes the streets and interiors. Climate still comes from the globe. */
export const DISTRICTS = {
  homes: { name: "Residential quarter", wall: "#b28670", floor: "#996d51", prop: "bed", brief: "Look for connecting yards between the houses." },
  market: { name: "Market street", wall: "#d0a363", floor: "#958a75", prop: "produce stand", brief: "Long aisles lead from the striped shopfronts to the back of the stores." },
  works: { name: "Industrial estate", wall: "#748598", floor: "#6b737a", prop: "compressor", brief: "Machines and freight divide the open factory halls." },
  hospital: { name: "Hospital campus", wall: "#a2ccc5", floor: "#8facb5", prop: "hospital bed", brief: "Rows of beds line the wards. Follow the green crosses." },
  rural: { name: "Farm outskirts", wall: "#aa553b", floor: "#946739", prop: "hay bale", brief: "The farmhouses give way to rows of crops and hay bales." },
  lab: { name: "Research campus", wall: "#8994ba", floor: "#4a6178", prop: "sample tank", brief: "Blue containment tanks mark the research suites." },
  crash: { name: "Impact zone", wall: "#847485", floor: "#605861", prop: "hull fragment", brief: "Scorched streets surround the broken hull at the junction." },
} as const;
export type District = keyof typeof DISTRICTS;

export function districtFor(place: string, seed: number): District {
  if (/hospital|clinic|pharmac|infirmary/i.test(place)) return "hospital";
  if (/lab\b|research|university/i.test(place)) return "lab";
  if (/farm|pasture|orchard|field|rural/i.test(place)) return "rural";
  if (/crash|impact|wreck|crater/i.test(place)) return "crash";
  if (/factory|industrial|warehouse|garage|depot|works|yard/i.test(place)) return "works";
  if (/supermarket|market|shop|store|mall|grocer/i.test(place)) return "market";
  if (/home|house|flat|residential/i.test(place)) return "homes";
  const districts = Object.keys(DISTRICTS) as District[];
  return districts[(seed >>> 0) % districts.length];
}
