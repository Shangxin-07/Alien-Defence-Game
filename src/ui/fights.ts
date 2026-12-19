import { briefFor } from "../missions";
import { AREAS } from "../campaign/threat";
import { missionTrust, signed } from "../campaign/trust";
import type { Gender } from "../tactical/gender";
import { kitAfter, describeKit, noKit } from "../campaign/armoury";
import { SITES, runWhere } from "../campaign/scavenge";
import { HOUR_MS } from "../campaign/sightings";
import { CombatResult, Gear, closeCombat, openCombat } from "../tactical/screen";
import type { Deeds } from "../tactical/deeds";
import type { City } from "../geoscape/cities";
import { daylightAt, solarTime } from "../geoscape/geo";
import { adaptReads, adaptSquad } from "../tactical/adapt";
import { readSquad } from "../tactical/aliens";
import { assignFaces, FACES } from "../tactical/portraits";
import { opening } from "../tactical/opening";
import { guidedPrologue, roleArmour, rollForce, startAmbush, startPrologue } from "../tactical/prologue";
import type { Profile } from "../tactical/attributes";
import type { Stats } from "../tactical/rules";
import { $, escape } from "./dom";
import type { Ui } from "./panel";

/** What the fights need from the geoscape screen: a way off the globe and back. */
export interface FightHost extends Ui {
  /** True while the globe is on screen, not a base or a battle. */
  readonly onGlobe: boolean;
  /** Hides the globe while a battle takes over. */
  leaveGlobe(): void;
  /** Brings the globe back once a battle closes. */
  returnToGlobe(): void;
  /** Announces any news the campaign has gathered. */
  news(): void;
  /** Closes any open panel, so a fight isn't hidden behind one. */
  closePanels(): void;
  /** Marks a site on the globe and flies there, to suggest it for a base. */
  suggestSite(city: City): void;
}

/**
 * The dialog for a run that's met an alien: fight or run. The clock waits until the player chooses.
 * Returns `check`, which puts it on screen whenever a run is in trouble.
 */
export function ambushDialog(host: FightHost): { check(): void } {
  const box = $("ambushModal");

  function check() {
    const { campaign } = host;
    const run = campaign.ambush;
    if (!run || !host.onGlobe) {
      box.hidden = true;
      return;
    }
    if (!box.hidden) return;
    host.closePanels();
    const vented = campaign.vented();
    const team = run.team.map((id) => ({ ...campaign.staff.find((p) => p.id === id)!, vented }));
    if (run.fightSeed === undefined) {
      run.fightSeed = Math.floor(campaign.rand() * 2 ** 31);
      host.persist();
    }
    const force = rollForce(run.fightSeed, !!run.call, run.call?.kind);
    const learned = campaign.learned[force.race];
    adaptSquad(force.squad, learned);
    const many = force.squad.members.length > 1;
    const reads = [...readSquad(force.squad, campaign.knowledge(force.race)), ...adaptReads(learned)];
    $("ambushTitle").textContent = run.call ? briefFor(run.call).name : "Contact";
    const intro = run.call
      ? `The team answering the call got there, ${escape(run.call.place)}, and ${many ? "they're" : "it's"} still there.`
      : run.patrol ? `The ${escape(runWhere(run))} has spotted an alien.`
      : `The run to ${escape(runWhere(run))} has run into an alien, alone and close.`;
    const evac = run.call?.kind === "evacuation";
    $("ambushFight").textContent = evac ? "Begin rescue" : "Fight";
    $("ambushFlee").textContent = evac ? "Leave now" : "Run for it";
    const odds = run.call?.kind && run.call.kind !== "sighting" ? briefFor(run.call).objective : run.call
      ? `Fight and you might bring home ${many ? "bodies or prisoners" : "a body or a prisoner"}, and what's left of the kit. Pull back and someone may get hurt getting away.`
      : run.patrol ? "Clear the street to help residents rebuild. Pulling back risks injuries and leaves the alien loose."
      : "Fight it and you might bring home a body or a prisoner as well as the supplies. Run and you drop everything, and someone may get hurt getting away.";
    const city = campaign.fightCity(run.team);
    const light = daylightAt(city, campaign.time);
    if (run.area !== undefined) reads.unshift(`${AREAS[run.area]} · Estimated activity ${campaign.assessment(run.area).label}`);
    reads.unshift(`${solarTime(city.lon, campaign.time)} local in ${city.name} · ${light}`);
    $("ambushBody").innerHTML = `<p>${intro}</p>
      <ul class="reads">${reads.map((r) => `<li>${escape(r)}</li>`).join("")}</ul>
      <ul>${team.map((p) => `<li><b>${escape(p.name)}</b> <span class="dim">${escape(p.role)}, ${p.health}/${p.stats.health} HP, ${escape(describeKit(p.kit ?? noKit()))}</span>${campaign.kitWarnings(p).length ? `<div class="warn">⚠ ${escape(campaign.kitWarnings(p).join("; "))}</div>` : ""}</li>`).join("")}</ul>
      <p class="dim">${odds}</p>`;
    box.hidden = false;
  }

  $("ambushFlee").addEventListener("click", () => {
    host.campaign.fleeAmbush();
    host.persist();
    box.hidden = true;
    host.news();
    host.refresh();
  });

  $("ambushFight").addEventListener("click", () => {
    const { campaign } = host;
    const run = campaign.ambush;
    if (!run) return;
    box.hidden = true;
    const city = campaign.fightCity(run.team);
    const vented = campaign.vented();
    const team = run.team.map((id) => ({ ...campaign.staff.find((p) => p.id === id)!, vented }));
    host.leaveGlobe();
    const sighting = run.call ? { kind: run.call.kind, caller: run.call.caller, place: run.call.place, hours: (run.arrive! - run.call.at) / HOUR_MS } : undefined;
    const seed = run.fightSeed ?? Math.floor(campaign.rand() * 2 ** 31);
    const race = rollForce(seed, !!run.call, run.call?.kind).race;
    const knowledge = campaign.knowledge(race);
    // The fight is fought in whatever light the globe shows there right now.
    const light = daylightAt(city, campaign.time);
    const fight = startAmbush(city, seed, team, run.patrol ? runWhere(run) : SITES[run.site].name, sighting, knowledge, campaign.learned[race], light, solarTime(city.lon, campaign.time));
    openCombat({
      cityMode: !!campaign.homeCity,
      prologue: fight,
      training: campaign.guide.opening,
      saveTraining: () => host.persist(),
      trustPreview: r => preview(r, !!run.call, run.call?.regional || run.call?.country ? city.name : "Local"),
      knowledge,
      finish: (r) => {
        campaign.resolveAmbush({
          rescued: r.rescued, civilianDeaths: r.civilianDeaths, turns: r.turns,
          outcome: r.outcome,
          recovered: r.recovered,
          race,
          people: r.people.map((p) => ({ id: p.id, health: p.health, kit: kitAfter(campaign.staff.find((s) => s.id === p.id)?.kit ?? noKit(), p.gear) })),
          tally: r.tally,
          commanderDown: r.commanderDown,
          deeds: [...r.people, ...r.fallen].map((p) => ({ id: p.id, deeds: p.deeds })),
        });
        closeCombat();
        host.returnToGlobe();
        host.persist();
        host.news();
        host.refresh();
      },
      retry: () => {},
      skip: () => {},
    });
  });

  return { check };
}

function preview(result: CombatResult, call: boolean, place = "Local") {
  const impact = missionTrust(result, call);
  return `${place} trust ${signed(impact.delta)} · ${impact.detail}`;
}

/** The opening battle: one night in a city, hunted by a single alien. Whoever gets out becomes your first staff. */
export function playPrologue(host: FightHost): void {
  const { campaign } = host;
  // Replaying the prologue should not overwrite the campaign’s tutorial history.
  const training = campaign.prologue ? opening({mode: campaign.guide.opening.mode}) : campaign.guide.opening;
  const seed = training.seed ??= Math.floor(campaign.rand() * 2 ** 31);
  const generate = training.mode === "guided" ? guidedPrologue : startPrologue;
  if (!campaign.prologue) host.persist();
  const city = campaign.homeCity;
  if (!city) throw new Error("Choose a city before the prologue");
  host.leaveGlobe();
  const back = () => {
    host.persist();
    closeCombat();
    host.returnToGlobe();
    host.news();
    host.refresh();
  };
  let prologue = generate(city, seed);
  // They keep what they walked out with: whatever is left in their guns, their medikit, and what they were wearing.
  // Research and building come from their attributes; the campaign works those out when they join.
  const enlist = (people: { id: number; name: string; role: string; gender?: Gender; profile?: Profile; stats: Stats; health: number; gear: Gear; deeds?: Deeds }[], fallen: CombatResult["fallen"] = []) => {
    const faces = assignFaces(prologue.battle.humans);
    campaign.enlist(
      people.map((p) => ({
        name: p.name, role: p.role, gender: p.gender, portraitId: FACES.indexOf(faces.get(p.id)!), ...p.profile, stats: { ...p.stats, armour: 0 }, health: p.health,
        kit: { ...kitAfter(noKit(), p.gear), armour: roleArmour(p.role) },
        aptitude: 1, build: 1,
        deeds: p.deeds,
      })),
      fallen.map(p => ({ ...p, portraitId: FACES.indexOf(faces.get(p.id)!) })),
    );
  };
  openCombat({
    prologue,
    training,
    saveTraining: () => { if (!campaign.prologue) host.persist(); },
    cityMode: !!campaign.homeCity,
    trustPreview: r => campaign.prologue ? "Replay · Trust unchanged" : preview(r, false),
    changeDistrict(district) {
      prologue = generate(city, seed, district);
      openCombat({ ...this, prologue });
    },
    finish: (r) => {
      campaign.recordPrologue({ city: city.name, rescued: r.rescued, civilianDeaths: r.civilianDeaths, outcome: r.outcome, recovered: r.recovered, survivors: r.survivors, turns: r.turns });
      enlist(r.people, r.fallen);
      if (r.recovered.length) host.toast(`Recovered: ${r.recovered.join(", ")}`);
      back();
    },
    retry: () => {
      closeCombat();
      delete training.seed;
      playPrologue(host);
    },
    skip: () => {
      if (!campaign.prologue) campaign.recordPrologue({ city: city.name, outcome: "skipped", recovered: [], survivors: 0, turns: 0 });
      // Skipped, so nobody fought: their records start clean.
      enlist(prologue.battle.humans.map((u) => ({ ...u, gear: u, deeds: undefined })));
      back();
    },
  });
}
