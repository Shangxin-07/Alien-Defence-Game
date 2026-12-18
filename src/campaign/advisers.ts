import { farewell } from "./bonds";
import type { Campaign } from "./campaign";
import { fitToWork, Person } from "./staff";
import type { ServiceRecord } from "./record";
import type { Attributes, Skills } from "../tactical/attributes";
import type { PerkId } from "../tactical/perks";
import { hashText } from "../tactical/random";
import type { Duty } from "./allocation";

export const voices = ["Practical", "Reassuring", "Dry", "Methodical"] as const;
export type Voice = typeof voices[number];
export const voiceOf = (p: Person): Voice => p.voice ?? voices[hashText(p.name + "/" + p.id) % voices.length];

interface Subject {
  title: string;
  roles: string[];
  skill: keyof Skills;
  trait: keyof Attributes;
  perks: PerkId[];
  duty?: Duty;
  practice: (r: ServiceRecord) => number;
  help: string;
  lines: [string,string,string,string];
}

export const topics = {
  combat: {
    title: "Combat", roles: ["Police officer","Army reservist","Soldier","Security guard"],
    skill: "firearms", trait: "per", perks: ["marksman","quickDraw","steady","brawler"], duty: "hunt",
    practice: r => r.fights * 2 + r.won + r.deeds.kills,
    help: "Reserve TU for a shot before moving. Right-click a tile to face it. Turning costs TU too.",
    lines: ["Watch the door. I'll take the windows.", "Keep someone where you can see them. Nobody should be out there alone.",
      "I've yet to meet a bullet that respects a brave speech.", "Check your firing lane, then your way back."]
  },
  building: {
    title: "Construction", roles: ["Builder","Electrician","Mechanic","Army reservist","Police officer"],
    skill: "engineering", trait: "str", perks: ["greaseMonkey"], duty: "construction",
    practice: r => (r.days.construction ?? 0) + 4*r.carsFixed,
    help: "Assign builders in Staff & research. Deployed workers stop building. In the base, left-click to confirm or right-click to cancel.",
    lines: ["Give me a clear route in and a pair of hands.", "We'll get there one room at a time.",
      "Apparently the walls won't put themselves up. I checked.", "Check access and power before laying out the next room."]
  },
  medical: {
    title: "Medical", roles: ["Paramedic","Medic","Nurse","Doctor"],
    skill: "medicine", trait: "int", perks: ["fieldMedic","bedside"],
    practice: r => 4*r.deeds.heals + 2*r.deeds.bleedsStopped + (r.treatments ?? 0)*2,
    help: "Below half health, people need recovery time. Keep food and medicine in stores. Hunger prevents healing.",
    lines: ["Stop the bleeding first. We'll sort the rest back here.", "There's a place here for everyone who needs to rest.",
      "If they say it's just a scratch, check twice.", "Count the wounded before you promise medicine elsewhere."]
  },
  supplies: {
    title: "Food & supplies", roles: ["Shop worker","Paramedic","Medic","Nurse","Liaison"],
    skill: "scrounging", trait: "int", perks: ["scavenger","silverTongue"], duty: "scavenge",
    practice: r => r.found/8 + r.runs,
    help: "Check food days in City command. Dependants eat too. Send a supply run or buy food through Scavenging before stocks run out.",
    lines: ["Count mouths before you count tins.", "Let's keep a little aside for the next family through the door.",
      "The back of the cupboard is still the back of the cupboard.", "Compare the daily ration count with the next harvest."]
  },
  equipment: {
    title: "Quartermaster", roles: ["Paramedic","Medic","Nurse","Army reservist","Police officer","Soldier","Shop worker"],
    skill: "engineering", trait: "per", perks: ["fieldMedic","greaseMonkey","scavenger"], duty: "garage",
    practice: r => 2*r.carsFixed + r.runs + r.deeds.heals,
    help: "Use Armoury to request equipment and make medikits. Check each person's actual loadout before dispatch. Deployed teams keep their kit.",
    lines: ["Check every magazine before anyone leaves.", "I'll help you go through the bags before we head out.",
      "An empty pistol makes a very expensive paperweight.", "A request on the list doesn't mean the item is on the shelf."]
  },
  research: {
    title: "Research", roles: ["Chemist","Teacher","Electrician","Scientist"],
    skill: "science", trait: "int", perks: ["bookworm"], duty: "research",
    practice: r => r.research + (r.days.research ?? 0)/2,
    help: "Choose a project and assign researchers in Staff & research. Check the Tech tree for missing prerequisites.",
    lines: ["Keep the samples. We'll need them.", "Even the things we can't explain yet are worth writing down.",
      "Nobody packed the alien instruction manual.", "Record what we recovered before choosing the next experiment."]
  },
  scouting: {
    title: "Scavenging", roles: ["Mechanic","Drifter","Security guard","Police officer"],
    skill: "scrounging", trait: "per", perks: ["pathfinder","scavenger"], duty: "search",
    practice: r => r.daysOut + 3*r.placesFound,
    help: "Scout for new sites in Scavenging. A good lookout reduces risk. Longer trips keep the team away from other calls.",
    lines: ["Plan the return trip before you leave.", "Leave someone here to listen for calls while we're out.",
      "A promising warehouse can still be an empty warehouse.", "Check the team's risk estimate before adding another day."]
  },
  community: {
    title: "Community", roles: ["Teacher","Liaison","Nurse","Shop worker"],
    skill: "persuasion", trait: "cha", perks: ["silverTongue","bedside"],
    practice: r => 2*r.calls + 3*r.recruited + 2*r.kept,
    help: "Respond to calls and rescue civilians to earn trust. Use Community service in safe neighbourhoods. At 40 local trust the government offers support.",
    lines: ["Show up when people call.", "Even when we can't save everyone, it matters that we tried.",
      "Funny how people remember who turned up.", "Check the trust log after a mission to see what changed."]
  },
  intelligence: {
    title: "Intelligence", roles: ["Police officer","Security guard","Army reservist","Teacher"],
    skill: "science", trait: "per", perks: ["pathfinder","steady"], duty: "search",
    practice: r => r.deeds.spotted*2 + r.placesFound*2 + r.calls,
    help: "Threat reports are estimates. Check the age of the evidence. Patrols and supply runs can refresh local intelligence.",
    lines: ["Get a second report before committing the team.", "If you're unsure, we can send someone to check.",
      "Yesterday's quiet street was quiet yesterday.", "Compare the source and date of each report."]
  },
  diplomacy: {
    title: "Diplomacy", roles: ["Liaison","Teacher","Shop worker"],
    skill: "persuasion", trait: "wil", perks: ["silverTongue","ironNerve"],
    practice: r => r.kept*3 + r.calls + r.won,
    help: "After recognition, scout from the Political map. Foreign entry requires a regional agreement, at least 20 home trust and permission from the country.",
    lines: ["Get permission before the team sets out.", "Start by asking the people there what they need.",
      "One invitation doesn't give us the keys to the country.", "Check when the invitation expires before dispatch."]
  },
} satisfies Record<string, Subject>;

export type Topic = keyof typeof topics;
export const subjects = Object.keys(topics) as Topic[];
export function knowledge(p: Person, topic: Topic) {
  const t: Subject = topics[topic];
  const background = t.roles.includes(p.role) ? 22 : 0;
  const practice = Math.min(55, Math.floor(p.record ? t.practice(p.record) : 0));
  const assignment = t.duty && (p.job === t.duty || p.duties?.includes(t.duty)) ? 6 : 0;
  const perks = t.perks.filter(k => p.perks?.includes(k)).length * 8;
  const skill = Math.round((p.skills?.[t.skill] ?? 0)*.5 + (p.attributes?.[t.trait] ?? 40)*.2);
  const total = background + practice + assignment + perks + skill;
  return { total, background, practice, assignment, perks, skill,
    level: total >= 72 ? "Expert" : total >= 45 ? "Professional" : total >= 24 ? "Practised" : "Learning" };
}

interface Post { lead?: number; pinned?: number; speaker?: number }
interface Handover { day: number; topic: Topic; message: string; speaker?: number }
export interface Advisers {
  posts: Partial<Record<Topic,Post>>;
  log: Handover[];
  unread: number;
  muted: boolean;
}
export const newAdvisers = (): Advisers => ({ posts: {}, log: [], unread: 0, muted: false });
const active = (p: Person) => !p.away && fitToWork(p);
export function roster(c: Campaign, topic: Topic) {
  const post = c.advisers.posts[topic];
  const ranked = c.staff.map(p => ({ p, score: knowledge(p, topic).total }))
    .sort((a,b) => b.score-a.score || a.p.id-b.p.id);
  const incumbent = ranked.find(x => x.p.id === post?.lead);
  const lead = c.staff.find(p => p.id === post?.pinned) ??
    (incumbent && incumbent.score + 5 >= ranked[0].score ? incumbent : ranked[0])?.p;
  const deputy = ranked.find(x => x.p !== lead && active(x.p))?.p;
  return { lead, deputy, speaker: lead && active(lead) ? lead : deputy };
}

export function syncAdvisers(c: Campaign) {
  const state = c.advisers;
  for (const topic of subjects) {
    const old = state.posts[topic];
    const {lead,speaker} = roster(c, topic);
    const pinned = old?.pinned === lead?.id ? old?.pinned : undefined;
    if (old && (old.lead !== lead?.id || old.speaker !== speaker?.id)) {
      const lost = c.gone.find(g => g.id === old.lead);
      const previous = c.staff.find(p => p.id === old.lead);
      const name = speaker?.name ?? "Field notes";
      const message = lost?.died ? (speaker ? name + " · “" + farewell(c,speaker.id,lost) + "”" :
        lost.name + " didn’t come back. Their notes are still here.") :
        lost ? lost.name + " left. " + name + " takes over." :
        !speaker ? "Nobody is available. Field notes are open." :
        speaker !== lead ? name + " is covering for " + lead!.name + "." :
        old.lead === lead.id ? name + " is back on duty." :
        previous ? name + " takes over from " + previous.name + "." : name + " takes the lead.";
      state.log.unshift({ day: c.day, topic, message, speaker: speaker?.id });
      state.log.length = Math.min(40,state.log.length);
      state.unread = Math.min(state.log.length, state.unread + 1);
    }
    state.posts[topic] = { lead: lead?.id, speaker: speaker?.id, pinned };
  }
}

export function appoint(c: Campaign, topic: Topic, id?: number) {
  if (id !== undefined && !c.staff.some(p => p.id === id)) throw Error("Unknown adviser");
  const post = c.advisers.posts[topic] ??= {};
  post.pinned = id;
  syncAdvisers(c);
}

export function briefing(topic: Topic, person?: Person) {
  const t = topics[topic];
  return { line: person ? t.lines[voices.indexOf(voiceOf(person))] : "From the shelter handbook", help: t.help };
}
