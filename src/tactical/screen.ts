import { Alert, firstAlert, incidents, topics } from "./alerts";
import { current, facingTarget, firstMove, Opening, pointPerson, record, rescueMove, speaker, Step, steps } from "./opening";
import { helpOpen, showHelp } from "../ui/help";
import { tips, Tip, tipOrder, suggest } from "./coach";
import { District, DISTRICTS } from "./district";
import { arrivalIntel, budgetColor } from "./intel";
import { bearing, Soundscape } from "./sound";
import { weather } from "./atmosphere";
import { furnitureAt } from "./models";
import type { Gender } from "./gender";
import { Deeds, emptyDeeds, fightLine } from "./deeds";
import type { Profile } from "./attributes";
import "./tactical.css";
import { Color, PerspectiveCamera, Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { DOCTRINES, Doctrine, MAX_ROUNDS, REWIND_WINDOW, RISK_SPREAD, RoundRecord, Timeline, oddsText, playRound, simulate } from "./autoplay";
import { Battle, BattleEvent, Outcome, Tally, Unit, alive, canFire, conscious, usesHeat } from "./battle";
import { TacticalCamera } from "./camera";
import { Point, levelName, lvl, samePoint } from "./map";
import { flyover, trackRun, ACTION_CAMS, ACTION_CAM_LABEL, ActionCam, Moment, MomentContext, momentFor } from "./moments";
import { mulberry32 } from "./random";
import { alienPortrait, assignFaces } from "./portraits";
import { RACES } from "./aliens";
import { OUTCOME_TEXT, Prologue, SPOILS, battleSpoils, briefing, lightRead, unitLook, unitShape } from "./prologue";
import { FireMode, KNEEL_TU, TURN_TU, LIFT_TU, STAIRS_TU, STAND_TU, Stats, tuCost } from "./rules";
import { TOUGH_NAMES, hpLeft, materialAt } from "./terrain";
import { LEVEL_Y, TacticalView } from "./view";
import { $, escape, toast as showToast, token } from "../ui/dom";

/** What someone came out of a fight carrying. */
export type Gear = Pick<Unit, "weapon" | "ammo" | "clips" | "tools">;

export interface CombatResult {
  rescued: number;
  civilianDeaths: number;
  outcome: Outcome;
  recovered: string[];
  survivors: number;
  /** Who walked out, as they are now. */
  people: { id: number; name: string; role: string; gender?: Gender; profile?: Profile; stats: Stats; health: number; gear: Gear; deeds: Deeds }[];
  /** Who didn't, and what they'd done before they fell. */
  fallen: { id: number; name: string; role: string; deeds: Deeds }[];
  turns: number;
  /** How your people fought, for the aliens to learn from. */
  tally: Tally;
  /** Whether the alien giving the orders went down. */
  commanderDown: boolean;
}

/** What the combat screen needs from the game around it. */
export interface CombatHost {
  prologue: Prologue;
  cityMode?: boolean;
  training?: Opening;
  saveTraining?(): void;
  trustPreview?(result: CombatResult): string;
  changeDistrict?(district: District): void;
  /** The player read the results and wants to carry on. */
  finish(result: CombatResult): void;
  /** Retry the opening night. */
  retry(): void;
  /** Straight to the geoscape from the briefing. */
  skip(): void;
  /** How well your people know this enemy: the risk estimate is only as good as that. */
  knowledge?: number;
}

type Mode = "move" | FireMode | "stun" | "heal" | "face";

const root = $("combatScreen");

// ---------- Scene ----------
const canvas = $("battlefield") as HTMLCanvasElement;
$("contactCard").addEventListener("click", () => nextContact());
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(new Color(token("--void")));
const scene = new Scene();
const camera = new PerspectiveCamera(40, 1, 0.1, 300);
const view = new TacticalView(scene);
const cam = new TacticalCamera(camera, canvas);

function preference(id: string, fallback: boolean, change: (on: boolean) => void) {
  const button = $(id);
  const key = "alien-defence." + id;
  let on = fallback;
  try { on = (localStorage.getItem(key) ?? String(on)) === "true"; } catch { /* private browsing */ }
  const paint = () => button.setAttribute("aria-pressed", String(on));
  paint();
  button.addEventListener("click", () => {
    on = !on;
    paint();
    try { localStorage.setItem(key, String(on)); } catch { /* session only */ }
    change(on);
  });
  return () => on;
}

let sound: Soundscape | undefined;
function stopSound() {
  sound?.close();
  sound = undefined;
}
function startSound() {
  if (!host || !soundOn() || sound || typeof AudioContext === "undefined") return;
  const p = host.prologue;
  try {
    sound = new Soundscape(weather(p.biome, p.seed));
    sound.pause(document.hidden);
  } catch { stopSound(); }
}
const gridOn = preference("combatGrid", false, on => view.showGrid(on));
const intelOn = preference("intel", true, on => {
  $("intelKey").hidden = !on || busy();
  if (!busy()) { refreshReach(); preview(); }
});
$("intelKey").hidden = !intelOn();
const soundOn = preference("combatSound", true, on => on ? startSound() : stopSound());
document.addEventListener("visibilitychange", () => sound?.pause(document.hidden));
function beginCombat() {
  startSound();
  view.aftermath.blood = options.blood;
  startSweep(true, () => {
    begun = true;
    cameraStart = cam.touched;
    refreshHud();
    view.select(selected);
    refreshReach();
    banner("Turn 1");
    if (battle && host?.training && coaching) presentAdvice(firstAlert(host.training,incidents(battle,[],0)));
  });
}
function pan(p: Point, hidden = false) {
  const w = view.world(p);
  return bearing(w.x - cam.focus.x, w.z - cam.focus.z, cam.yaw, hidden);
}

// ---------- State ----------
let host: CombatHost | null = null;
let battle: Battle | null = null;
let selected: Unit | null = null;
/** Each of your people's portrait, by unit id. */
let faces = new Map<number, string>();
/** Aliens whose contact card has been shown this fight. */
const met = new Set<number>();
let mode: Mode = "move";
let hover: Point | null = null;
let reach: ReturnType<Battle["reach"]> | null = null;
let lastPointer: "mouse" | "touch" = "mouse";
const queue: BattleEvent[] = [];
let wait = 0;
let playing = false;
/** Every round so far, for taking command back. */
let timeline = new Timeline();
/** Autoplay, while it's running. */
let auto: { doctrine: Doctrine } | null = null;
/** Playback speed while watching autoplay. */
let speed = 1;
let autoRand = mulberry32(1);
/** Bumped to cancel a risk estimate that's still being worked out. */
let estimating = 0;

const ray = new Raycaster();
const ndc = new Vector2();
const ground = new Plane(new Vector3(0, 1, 0), 0);
const hit = new Vector3();
/** The tile under the pointer, on the level being looked at. */
function pickTile(e: PointerEvent): Point | null {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  ground.constant = -view.level * LEVEL_Y;
  if (!ray.ray.intersectPlane(ground, hit)) return null;
  return view.tileAt(hit.x, hit.z);
}

const same = (a: Point | null, b: Point | null) => !!a && !!b && samePoint(a, b);
const busy = () => !!sweep || playing || !!auto || !battle || !!battle.outcome || battle.side !== "human" || !$("combatModal").hidden;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const visibleAlienAt = (p: Point) => {
  const u = battle?.unitAt(p);
  return u && u.side === "alien" && battle!.isSeen(u) ? u : undefined;
};

// ---------- Levels ----------
/** Looks at one level of the map: it and everything below it show, the floors above are lifted off. */
function showLevel(z: number) {
  if (!battle) return;
  view.setLevel(z);
  cam.setHeight(view.level * LEVEL_Y);
  refreshLevels();
  // While a move plays out, the units are mid-animation: only the floors change.
  if (playing) return;
  view.sync(battle);
  view.select(selected);
  hover = null;
  refreshReach();
  preview();
}

let reportIndex = 0;
const reports: Point[] = [];
function evacReadout(b: Battle) {
  const people = b.rescue?.people ?? [];
  const safe = people.filter(c => c.status === "safe").length;
  const moving = people.filter(c => c.status === "guided").length;
  const deaths = people.filter(c => c.status === "dead").length;
  const danger = people.filter(c => c.threatened).length;
  if (b.rescue?.departure) {
    const outside = b.humans.filter(u => alive(u) && !b.returnsHome(u)).length;
    const unknown = people.length - safe - deaths - (b.outcome ? 0 : moving);
    const time = b.outcome ? "" : `Bus · Turn ${b.turn}/${b.rescue.departure} · ${outside} outside · `;
    return time + `${safe} aboard · ${deaths} dead · ${unknown} missing` +
      (!b.outcome ? ` · ${moving} moving` + (danger ? ` · ${danger} in danger` : "") : "");
  }
  return `Evacuated ${safe}/${people.length}${deaths ? " · " + deaths + " dead" : ""}${danger ? " · " + danger + " in danger" : ""}${moving ? " · " + moving + " en route" : ""}`;
}

function refreshEvac(b: Battle) {
  const button = $("evacSite") as HTMLButtonElement;
  const people = b.rescue?.people ?? [];
  button.hidden = !people.length;
  const complete = people.every(c => c.status === "safe");
  button.textContent = (complete ? "✓ " : "◇ ") + evacReadout(b);
  button.classList.toggle("complete", complete);
  if (b.rescue?.departure) {
    $("abandon").textContent = "Extract team";
    button.classList.toggle("bad", b.turn >= b.rescue.departure - 1);
  } else {
    button.classList.remove("bad");
    if (!$("abandon").classList.contains("bad")) $("abandon").textContent =
      host?.prologue.mission?.kind === "raid" && b.aliens.some(a => a.mind?.rank === "leader" && !conscious(a)) ? "Extract relay" : "Run for it";
  }
}

$("evacSite").addEventListener("click", () => {
  if (!battle?.rescue || busy()) return;
  seenTips.add("reports");
  coach();
  const site = battle.rescue;
  const stops = site.people.flatMap((c,i) => c.status === "safe" || c.status === "dead" ? [] : [{
    p: c.status === "guided" || battle!.visible[battle!.map.idx(c.x,c.y,lvl(c))] ? c : reports[i],
    text: c.threatened ? "In danger · Reach them or stop the alien this turn" : c.status === "guided" ? "On the way to pickup" : c.injured ? "Injured civilian · face the diamond and move alongside" : "Civilian report · search nearby",
  }]);
  stops.push({ p: site.pickup, text: "Pickup point · civilians return here" });
  const stop = stops[reportIndex++ % stops.length];
  showLevel(lvl(stop.p));
  const w = view.world(stop.p);
  cam.lookAt(w.x,w.z);
  view.markReport(stop.p);
  toast(stop.text);
});

const districtName = (p: Prologue) => DISTRICTS[p.battle.map.district].name;

function fieldHelp(p: Prologue, briefing = false) {
  const district = DISTRICTS[p.battle.map.district];
  const debug = briefing && !p.mission && host?.changeDistrict;
  const scenarios = debug ? Object.entries(DISTRICTS).map(([id,d]) =>
    `<option value="${id}" ${id === p.battle.map.district ? "selected" : ""}>${d.name}</option>`).join("") : "";
  const history = host?.training?.encounters ?? [];
  const pages = [...history, ...(p.mission ? topics : tipOrder).filter(k => !history.some(h => h === k))].map(k =>
    `<details ${!briefing && activeTip === k ? "open" : ""}><summary>${history.some(h => h === k) ? "✓ " : ""}${tips[k][0]}</summary><p>${tips[k][3]}</p></details>`
  ).join("");
  showHelp("Field help", `
    <p><b>${district.name}</b> · ${district.brief}</p>
    <p>Select a portrait to control a survivor. The star marks the leader. Losing them shakes the team.</p>
    ${p.mission ? "<p>Kill or stun hostiles to bring them back for study. You can withdraw before the fight ends.</p>" : "<p>Escape together, kill the hunter or stun it with the baton to take it alive. It heals slowly and senses you through walls within 12 tiles.</p>"}
    ${p.battle.rescue?.departure ? "<p><b>Convoy pickup</b> · Move alongside amber diamonds to guide civilians. Injured civilians move more slowly. They board at the end of each turn. Only people aboard count when you leave. Select the bus count to cycle reports. Rescuers must be conscious, on the same level and within three tiles in clear sight of pickup. Extract team leaves immediately.</p>" : `<p><b>Optional rescue</b> · Move next to an amber diamond to help. Civilians return to the turquoise pickup marker each round. Select Evacuated to cycle reports. If a civilian is in danger, help them or stop the adjacent alien before ending your turn. Clearing all aliens saves everyone still alive. If you withdraw, only civilians who reached pickup are safe.</p>`}
    <details class="howto"><summary>How it plays</summary>
       <ul>
         <li>Drag or use WASD to pan. Q and E rotate the view. Scroll or pinch to zoom. Esc cancels targeting.</li>
         <li>Everything costs <b>time units</b> (TU): 4 a step, 6 diagonally, more through doors and rubble. Shots cost a share of your full TU.</li>
         <li>TU you don't spend stay with you through the alien's turn. Anyone who sees it move and is quicker on the draw (reactions × TU left) fires on reflex. So does it.</li>
         <li>${escape(lightRead(p.light))}</li>
         <li>Right-click to face a tile, or use Turn (F). Right-drag rotates the camera. The gold arc shows facing.</li>
         <li>Save TU for protects one action per soldier while walking and turning. Tick +4 to turn to allow a full about-face after moving. Other actions can still spend those TU.</li>
         <li>Kneeling steadies your aim. Cover between you and a target soaks up shots; so does cover between it and you.</li>
         <li>Shots break things. Pistols only smash glass and crates; rifles and shotguns get through doors, trees and cars; only plasma brings down a wall. Aim at a wall or car to see what's left of it. Stairs, lifts and floors never break.</li>
         <li>Big hits leave you bleeding until a medikit stops it. Seeing friends die drains morale; frightened people freeze.</li>
       </ul>
    </details>
    ${sceneOptions()}
    ${debug ? '<details><summary>Debug · Scenario testing</summary><label>District <select id="districtChoice">' + scenarios + '</select></label><p>Changing district rebuilds the streets and cover before the fight.</p></details>' : ""}
    <h3>Combat advice</h3>${pages}`);
  $("helpContent").querySelector("details[open]")?.scrollIntoView({block:"nearest"});
  bindSceneOptions();
  const choice = document.getElementById("districtChoice") as HTMLSelectElement | null;
  choice?.addEventListener("change", () => {
    ($("contextHelp") as HTMLDialogElement).close();
    host?.changeDistrict?.(choice.value as District);
  });
}

/** The level name, and which way there are aliens in view that this level hides. */
function refreshLevels() {
  if (!battle) return;
  refreshEvac(battle);
  const z = view.level;
  ($("lvDown") as HTMLButtonElement).disabled = z <= battle.map.bottom;
  ($("lvUp") as HTMLButtonElement).disabled = z >= battle.map.top;
  const seen = battle.aliens.filter((a) => conscious(a) && battle!.isSeen(a));
  $("lvName").textContent = levelName(z) + (seen.some(a => lvl(a) !== z) ?
    " · " + [...new Set(seen.filter(a => lvl(a) !== z).map(a => (lvl(a) > z ? "↑" : "↓") + Math.abs(lvl(a)-z)))].join(" ") : "");
  $("lvUp").classList.toggle("alert", seen.some((a) => lvl(a) > z));
  $("lvDown").classList.toggle("alert", seen.some((a) => lvl(a) < z));
}

// ---------- Selecting and previewing ----------
function select(u: Unit | null) {
  view.showPath([], true);
  selected = u && conscious(u) ? u : null;
  planned = null;
  if (selected && stepNow()) learn("select");
  mode = "move";
  refreshReach();
  if (selected && lvl(selected) !== view.level) showLevel(lvl(selected));
  view.select(selected);
  if (selected) cam.lookAt(view.world(selected).x, view.world(selected).z);
  refreshHud();
}

const reserveMode = $("reserveMode") as HTMLSelectElement;
const reserveTurn = $("reserveTurn") as HTMLInputElement;
const savedActions = new Map<number, { mode: FireMode; turn: boolean }>();
const actionNames = { snap: "Snap", aimed: "Aimed", auto: "Auto" };
let unrestricted: ReturnType<Battle["reach"]> | null = null;

function savedTU(u: Unit, walking = true) {
  const plan = savedActions.get(u.id);
  if (!battle || !plan || !u.weapon?.modes[plan.mode]) return 0;
  return battle.shotTu(u, plan.mode) + (walking && plan.turn ? 4 * TURN_TU : 0);
}

function updateReserve(u: Unit | null, b: Battle) {
  const plan = u && savedActions.get(u.id);
  reserveMode.replaceChildren(new Option("Off", ""));
  if (u) for (const m of Object.keys(actionNames) as FireMode[]) {
    if (u.weapon?.modes[m]) reserveMode.add(new Option(actionNames[m] + " · " + b.shotTu(u, m), m));
  }
  reserveMode.value = plan?.mode ?? "";
  reserveMode.disabled = busy() || reserveMode.options.length === 1;
  reserveTurn.checked = !!plan?.turn;
  reserveTurn.disabled = !plan || busy();
  const held = u ? savedTU(u) : 0;
  $("reserveStatus").textContent = !u ? "" : !held ? "Right-click to turn" :
    held > u.tu ? (held - u.tu) + " TU short" : held + " saved · " + (u.tu - held) + " free";
  $("barTu").parentElement!.style.setProperty("--saved", u ? Math.min(held, u.tu) / u.stats.tu * 100 + "%" : "0%");
}

function changeReserve() {
  if (!selected || busy()) return;
  const choice = reserveMode.value as FireMode | "";
  if (choice) { seenTips.add("reserve"); if (stepNow()) learn("reserve"); }
  if (choice) savedActions.set(selected.id, { mode: choice, turn: reserveTurn.checked });
  else savedActions.delete(selected.id);
  refreshReach();
  refreshHud();
  preview();
}
reserveMode.addEventListener("change", changeReserve);
reserveTurn.addEventListener("change", changeReserve);

function refreshReach() {
  unrestricted = selected && battle ? battle.reach(selected) : null;
  reach = selected && battle && savedTU(selected) ? battle.reach(selected, savedTU(selected)) : unrestricted;
  $("intelKey").hidden = !intelOn() || !reach || mode !== "move";
  if (!reach || mode !== "move" || !selected || !battle) return view.showReach([]);
  const tiles: number[] = [];
  reach.cost.forEach((c, i) => {
    if (c > 0 && Number.isFinite(c)) tiles.push(i);
  });
  const u = selected;
  const budget = u.tu - (u.kneeling ? STAND_TU : 0);
  const reserve = battle.reactionBudget(u);
  const cost = reach.cost;
  view.showReach(tiles, intelOn() ? i => budgetColor(budget - cost[i], u.stats.tu, reserve) : undefined);
  $("reserveTu").textContent = reserve === null ? "Reflex unavailable" : "Reflex ≥ " + reserve + " TU + turn";
}

function nextUnit() {
  if (!battle) return;
  const squad = battle.humans.filter(conscious);
  if (!squad.length) return;
  const start = selected ? squad.indexOf(selected) : -1;
  for (let k = 1; k <= squad.length; k++) {
    const u = squad[(start + k) % squad.length];
    if (u.tu >= 4) return select(u);
  }
  select(squad[(start + 1) % squad.length]);
}

function setMode(m: Mode) {
  mode = mode === m ? "move" : m;
  refreshReach();
  preview();
  refreshHud();
}

/** What would happen if you clicked the tile under the pointer. */
function preview() {
  view.showPath([], true);
  if (!battle || !selected || busy()) return hint(defaultHint());
  view.showFacing(selected.facing);
  if (!hover) return hint(defaultHint());
  const tap = lastPointer === "mouse" ? "Click" : "Tap again";
  if (mode === "move") {
    const alien = visibleAlienAt(hover);
    if (alien) return hint(`<b>${escape(alien.name)}</b> ${lastPointer === "mouse" ? "Click" : "Tap"} it to line up your best shot.`);
    const own = battle.unitAt(hover);
    if (own && own.side === "human") return hint(`<b>${escape(own.name)}</b> <span class="dim">${escape(own.role)}</span>`);
    if (!reach) return hint(defaultHint());
    const i = battle.map.idx(hover.x, hover.y, lvl(hover));
    const civilian = battle.rescue?.people.find(c => c.status !== "dead" && c.status !== "safe" && samePoint(c,hover!) && (c.status === "guided" || battle!.visible[i]));
    if (civilian) return hint(civilian.status === "guided" ? "Civilian heading to pickup." :
      `<b>${civilian.injured ? "Injured civilian" : "Civilian"}</b> · Move beside them to help.`);
    const c = reach.cost[i];
    const last = intelOn() && battle.aliens.some(a => {
      const p = battle!.lastSeen.get(a.id);
      return conscious(a) && !battle!.isSeen(a) && p && samePoint(p, hover!);
    }) ? "<b>Last sighting</b> · " : "";
    const solid = structure(i);
    if (!Number.isFinite(c) && Number.isFinite(unrestricted?.cost[i])) {
      return hint(`<b>Saving ${savedTU(selected)} TU</b> · Choose a closer tile or change Save TU for.`);
    }
    if (!Number.isFinite(c)) return hint(last + (solid ? `${solid} <span class="dim">· pick a fire mode to shoot at it.</span>` : `<span class="bad">Can't get there this turn.</span>`));
    // With a mouse the route waits until the pointer has rested on a tile a while; a tap shows it at once.
    if (lastPointer === "mouse" && !routeReady && stepNow() !== "move") return hint(`${last}<b>Move</b> <span class="dim">${routeDelay ? "Hold still to plot the route." : ""} Click to go.</span>`);
    const path = battle.map.route(reach.prev, hover);
    view.showPath(path, true);
    const stand = selected.kneeling ? STAND_TU : 0;
    const via = battle.map.thing[i];
    const climb = via === "stairs" ? ` Stairs: ${STAIRS_TU} TU a storey.` : via === "lift" ? ` Lift: ${LIFT_TU} TU a storey.` : "";
    const left = selected.tu - c - stand;
    let detail = "";
    if (intelOn()) {
      const { at, cover, contacts } = arrivalIntel(battle, selected, path);
      view.showIntel(at, cover, contacts.filter(a => lvl(a) <= view.level));
      const reserve = battle.reactionBudget(selected);
      if (reserve !== null && left < reserve) detail += " Below reflex cost.";
      if (cover.length) detail += " Cover on " + cover.length + (cover.length === 1 ? " side." : " sides.");
      if (battle.alienSeen) detail += " Contacts in sight from here: " + contacts.length + ".";
    }
    const confirm = stepNow() === "move" ? (same(planned,hover) ? "Select again" : "Select to preview, then again") : tap;
    return hint(`${last}<b>Move</b> ${c + stand} TU <span class="dim">(${left} left)${stand ? ", stands up first" : ""}.${climb}${detail} ${confirm} to go.</span>`);
  }
  if (mode === "face") {
    const { facing, reason, cost } = battle.previewTurn(selected, hover, savedTU(selected, false));
    if (!reason) view.showFacing(facing, true);
    return hint(reason ?? `<b>Turn</b> ${cost} TU · ${selected.tu - cost} left. ${tap} to face here.`);
  }
  if (mode === "stun") {
    const t = visibleAlienAt(hover);
    if (!t) return hint(`<span class="dim">Stun baton: pick the alien when you're next to it.</span>`);
    const p = battle.previewStun(selected.id, t);
    return hint(p.reason ? `<span class="bad">${p.reason}</span>` : `<b>Stun</b> ${pct(p.chance)} to hit · ${p.tu} TU. ${tap} to swing.`);
  }
  if (mode === "heal") {
    const t = battle.unitAt(hover);
    if (!t || t.side !== "human") return hint(`<span class="dim">Medikit: pick yourself or someone next to you.</span>`);
    const p = battle.previewHeal(selected.id, t);
    return hint(p.reason ? `<span class="bad">${p.reason}</span>` : `<b>Medikit</b> on ${escape(t.name)} · ${p.tu} TU. ${tap} to treat.`);
  }
  const p = battle.previewShot(selected.id, hover, mode);
  const label = mode === "auto" ? "Auto fire" : mode === "aimed" ? "Aimed shot" : "Snap shot";
  if (p.reason) return hint(`<b>${label}</b> <span class="bad">${p.reason}</span>`);
  const solid = !battle.unitAt(hover) && structure(battle.map.idx(hover.x, hover.y, lvl(hover)), selected.weapon?.breach);
  const target = visibleAlienAt(hover) ? "" : solid ? ` at ${solid} ·` : ` <span class="dim">at empty ground</span>`;
  const per = mode === "auto" ? " per round" : "";
  hint(`<b>${label}</b>${target} ${pct(p.chance)}${per} · ${p.tu} TU${p.cover ? ` <span class="dim">· cover in the way</span>` : ""}. ${tap} to fire.`);
}

/**
 * What stands on a tile and how much of it is left, for the hint line: "Wall 64/100, masonry". With a
 * weapon's breach, says whether that gun can hurt it at all.
 */
function structure(i: number, breach?: number): string {
  const m = materialAt(battle!.map, i);
  if (!m) return "";
  const left = hpLeft(battle!.map, i)!;
  const note = breach === undefined ? "" : breach < m.tough ? ` <span class="bad">too tough for this gun</span>` : ` <span class="dim">can break it</span>`;
  const kind = furnitureAt(battle!.map, i);
  const car = battle!.map.vehicle(i);
  const name = car && car[0] === battle!.map.responseVehicle && battle!.map.look[i] === "car"
    ? "Ambulance" : kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : m.name;
  return `<b>${name}</b> ${left}/${m.hp} <span class="dim">${TOUGH_NAMES[m.tough]}</span>${note}`;
}

function defaultHint(): string {
  if (!battle) return "";
  if (auto && battle?.rescue?.departure) return `<span class="dim">Autoplay is guiding civilians back to the bus.</span>`;
  if (auto) return `<span class="dim">Autoplay is fighting ${DOCTRINES[auto.doctrine].name.toLowerCase()}ly.</span>`;
  if (battle.side !== "human") return `<span class="dim">Alien activity…</span>`;
  if (!selected) return `<span class="dim">Pick one of your people.</span>`;
  if (mode === "face") return "Choose a direction to face. Each 45° costs 1 TU.";
  if (mode !== "move") return `<span class="dim">Pick a target. Esc or the same button cancels.</span>`;
  return `<span class="dim">${lastPointer === "mouse" ? "Click" : "Tap"} a tile to move.</span>`;
}

let hintHtml = "";
function hint(html: string) {
  if (html === hintHtml) return;
  hintHtml = html;
  $("combatHint").innerHTML = html;
}

// ---------- Route preview delay ----------
/** Seconds the pointer must rest on a tile before its route is plotted; 0 means never. */
const ROUTE_KEY = "alien-defence.routeDelay";
const ROUTE_OFF = 7;
let routeDelay = 2;
try {
  const saved = Number(localStorage.getItem(ROUTE_KEY));
  if (saved >= 1 && saved <= ROUTE_OFF) routeDelay = saved === ROUTE_OFF ? 0 : saved;
} catch {
  // Settings are a convenience only.
}
let routeReady = false;
let routeTimer = 0;
function restartRouteTimer() {
  routeReady = false;
  clearTimeout(routeTimer);
  if (!routeDelay) return;
  routeTimer = window.setTimeout(() => {
    routeReady = true;
    preview();
  }, routeDelay * 1000);
}
{
  const slider = $("routeDelay") as HTMLInputElement;
  const label = $("routeDelayValue");
  const show = () => (label.textContent = routeDelay ? `${routeDelay} s` : "Off");
  slider.value = String(routeDelay || ROUTE_OFF);
  show();
  slider.addEventListener("input", () => {
    const v = Number(slider.value);
    routeDelay = v === ROUTE_OFF ? 0 : v;
    show();
    try {
      localStorage.setItem(ROUTE_KEY, String(v));
    } catch {
      // Not saved; fine.
    }
    restartRouteTimer();
  });
}

canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || cam.isDragging) return;
  lastPointer = "mouse";
  const t = pickTile(e);
  if (same(t, hover)) return;
  hover = t;
  restartRouteTimer();
  preview();
});

function turnTo(t: Point) {
  if (!battle || !selected || busy()) return;
  const held = savedTU(selected, false);
  const { reason } = battle.previewTurn(selected, t, held);
  if (reason) return toast(reason, true);
  mode = "move";
  seenTips.add("facing");
  if (stepNow()) learn("facing");
  act(battle.face(selected.id, t, held));
}

cam.onTurn = e => {
  if (busy() || !selected) return;
  const t = pickTile(e);
  if (t) turnTo(t);
};

cam.onClick = (e) => {
  lastPointer = e.pointerType === "mouse" ? "mouse" : "touch";
  if (busy() || !battle) return;
  const t = pickTile(e);
  // Touch has no hover: the first tap previews, a second on the same tile acts.
  const confirmed = lastPointer === "mouse" || same(t, hover);
  hover = t;
  if (!t) return preview();
  if (mode === "face") return confirmed ? turnTo(t) : preview();
  const there = battle.unitAt(t);
  if (there && there.side === "human" && conscious(there) && mode !== "heal" && there !== selected) {
    select(there);
    return preview();
  }
  if (!selected) return preview();
  if (mode === "move" && visibleAlienAt(t)) {
    // Clicking the alien picks the best shot you can afford.
    const aimed = battle.previewShot(selected.id, t, "aimed");
    setMode(aimed.reason ? "snap" : "aimed");
    return;
  }
  if (mode === "move" && stepNow() === "move" && !same(t,planned)) {
    planned = t;
    return preview();
  }
  if (!confirmed) return preview();
  const id = selected.id;
  if (mode === "move") {
    const i = battle.map.idx(t.x, t.y, lvl(t));
    if (!reach || !Number.isFinite(reach.cost[i])) {
      const blocked = new Set(battle.units.filter(u => u !== selected && alive(u) && (u.side === "human" || battle!.isSeen(u)))
        .map(u => battle!.map.idx(u.x,u.y,lvl(u))));
      const route = battle.map.reach(selected, Infinity, blocked);
      const cost = route.cost[i] + (selected.kneeling ? STAND_TU : 0);
      if (Number.isFinite(unrestricted?.cost[i])) return toast(`Move costs ${cost} TU · ${selected.tu - savedTU(selected)} free · ${savedTU(selected)} reserved`, true);
      if (cost > selected.tu && Number.isFinite(cost)) return toast(`Move costs ${cost} TU · ${selected.tu} available. Choose a nearer tile.`, true);
      const clear = battle.map.reach(selected, Infinity, new Set());
      const path = battle.map.route(clear.prev, t);
      const ally = battle.humans.find(u => u !== selected && alive(u) && path.some(step => samePoint(step, u)));
      return toast(ally ? ally.name + " is on the route. Move them first." : "No clear route. Check doors, floors and obstacles.", true);
    }
    if (samePoint(selected, t)) return;
    const before = selected.tu;
    const guided = stepNow();
    const events = battle.move(id, t, savedTU(selected));
    if (events.some(e => e.kind === "move" && e.unit === id)) {
      seenTips.add("move");
      lastMove = before - selected.tu;
      if (guided) {
        learn("move");
        if (battle.rescue?.people.some(c => c.status === "guided" || c.status === "safe")) learn("rescue");
      }
    }
    act(events);
  } else if (mode === "stun") {
    const a = visibleAlienAt(t);
    const p = a && battle.previewStun(id, a);
    if (!a || !p || p.reason) return toast(p?.reason ?? "Pick the alien", true);
    seenTips.add("contact");
    act(battle.stun(id, a.id));
  } else if (mode === "heal") {
    const u = battle.unitAt(t);
    const p = u && battle.previewHeal(id, u);
    if (!u || !p || p.reason) return toast(p?.reason ?? "Pick someone to treat", true);
    act(battle.heal(id, u.id));
  } else {
    const p = battle.previewShot(id, t, mode);
    if (p.reason) return toast(p.reason, true);
    seenTips.add("contact");
    act(battle.shoot(id, t, mode));
  }
  mode = "move";
};

// ---------- Playing out what happened ----------
function act(events: BattleEvent[]) {
  if (!events.length) return;
  // The player's hands are off the camera as this starts; if they grab it, it's theirs again.
  if (!queue.length) {
    camTouch = cam.touched;
    skipped = false;
    tracking = null;
  }
  if (battle) {
    pendingAdvice = auto || !coaching || !host?.training ? undefined :
      firstAlert(host.training, incidents(battle,events,previousPanics));
    previousPanics = battle.tally.panics;
    advice = undefined;
  }
  queue.push(...events);
  playing = true;
  view.showPath([], true);
  view.showReach([]);
  $("intelKey").hidden = true;
  hint("");
  refreshHud();
}

/** Applies one event to the screen; returns how long to dwell on it. */
function apply(e: BattleEvent): number {
  const b = battle!;
  switch (e.kind) {
    case "move": {
      const u = b.unit(e.unit);
      const race = u.side === "alien" ? u.mind?.race ?? "strider" : undefined;
      if (e.seen || b.humans.some(h => conscious(h) && Math.hypot(h.x-e.to.x, h.y-e.to.y, 4*(lvl(h)-lvl(e.to))) <= 9)) {
        sound?.step(b.map.groundAt(e.to.x, e.to.y, lvl(e.to)), pan(e.to, !e.seen), race, !e.seen);
      }
      if (e.seen) view.tracks(e.to,e.facing,!!e.injured);
      view.stepTo(e.unit, e.to, e.facing);
      if (u.side === "alien") {
        view.setVisible(e.unit, e.seen);
        if (!e.seen) return 0.01;
      }
      // Follow your own people up and down the stairs.
      if (u === selected && lvl(e.to) !== view.level) showLevel(lvl(e.to));
      if (u === selected) view.select({ ...u, facing: e.facing, x: e.to.x, y: e.to.y, z: e.to.z });
      const w = view.world(e.to);
      if (!skipped && cam.touched === camTouch && (u === selected || actionCam !== "off")) {
        if (tracking === e.unit) {
          cam.frame(w.x,w.z,13);
          if (camBefore && u === selected) Object.assign(camBefore,{x:w.x,z:w.z,level:view.level});
        } else cam.lookAt(w.x, w.z);
      }
      return 0.15;
    }
    case "face":
      view.face(e.unit, e.facing);
      if (selected?.id === e.unit) view.showFacing(e.facing);
      return 0.04;
    case "kneel":
      view.pose(b.unit(e.unit));
      return 0.12;
    case "door":
      sound?.effect("door", pan(e.at, !b.visible[b.map.idx(e.at.x, e.at.y, lvl(e.at))]));
      view.openDoor(e.at);
      return 0;
    case "wreck": {
      if (e.broke) sound?.effect(e.was === "Window" ? "glass" : "collapse", pan(e.at, !e.seen));
      if (e.seen) view.notice(e.at);
      view.wreck(e);
      if (e.broke || e.amount) view.fog(b);
      if (!e.seen) return 0;
      floater(view.world(e.at), e.amount ? `−${e.amount}` : "no effect", "terrain");
      return e.broke ? 0.3 : 0.1;
    }
    case "shot": {
      sound?.effect(e.plasma ? "pulse" : "impact", pan(e.from, !e.seen));
      view.notice(e.to);
      view.tracer(e.from, e.to, e.plasma, !e.seen);
      if (e.seen) view.setVisible(e.unit, true);
      return 0.42;
    }
    case "damage": {
      const u = b.unit(e.unit);
      const pos = view.unitPos(u.id);
      if (pos && (u.side === "human" || b.isSeen(u) || e.dead || e.out)) {
        floater(pos, e.stun ? `STUN ${e.amount}` : e.amount ? `−${e.amount}` : "0", e.stun ? "stun" : u.side);
      }
      if (e.amount > 0) view.hit(u.id);
      if (e.dead || e.out) view.pose(u);
      return 0.35;
    }
    case "civilian":
      view.civilianStep(e,b.rescue?.people[e.index]?.injured);
      return e.visible ? .15 : 0;
    case "say":
      log(e.text, e.tone);
      return 0;
    case "spot": {
      // Show where it is, whichever floor that is.
      const a = b.unit(e.unit);
      if (!skipped && actionCam !== "off" && cam.touched === camTouch && lvl(a) !== view.level) showLevel(lvl(a));
      view.setVisible(e.unit, true);
      const pos = view.unitPos(e.unit);
      if (pos && !skipped && actionCam !== "off" && cam.touched === camTouch) {
        if (!met.has(e.unit) && !reduced) cam.frame(pos.x,pos.z,9);
        else cam.lookAt(pos.x,pos.z);
      }
      if (!met.has(e.unit)) {
        sound?.contact(a.mind?.race ?? "strider", pan(a));
        met.add(e.unit);
        contactCard(a);
      }
      return 0.6;
    }
    case "turn":
      banner(e.side === "alien" ? "Alien activity" : e.number === b.rescue?.departure ? "Last turn · Return to pickup" : `Turn ${e.number}`);
      if (e.side === "human") {
        view.aftermath.beginRound(e.number);
        $("turnNo").textContent = String(e.number);
      }
      return e.side === "alien" ? 0.8 : 0.5;
    case "end":
      return 0.8;
  }
}

function pump(dt: number) {
  if (wait > 0) {
    wait -= dt;
    return;
  }
  while (queue.length) {
    const e = queue[0];
    // First swing the camera over, if this is worth seeing, and let it get there.
    if (!staged) {
      const lead = stage(e);
      if (lead > 0) {
        wait = lead;
        return;
      }
    }
    queue.shift();
    const m = staged!.moment;
    staged = null;
    const first = e.kind === "spot" && !met.has(e.unit);
    wait = apply(e);
    if (m && !skipped) {
      const pivotal = first || (e.kind === "damage" && (e.dead || e.out)) || (e.kind === "wreck" && e.broke);
      if (pivotal && options.slow) slowTime = .32;
      if (options.shake && (e.kind === "wreck" || (e.kind === "damage" && e.amount > 0))) shakeTime = .18;
      if (first) wait += .45;
    }
    if (e.kind === "shot") lastShot = e;
    else if (e.kind === "move" || e.kind === "turn") lastShot = null;
    if (m) {
      wait += m.hold;
      if (m.caption) cinema(m.caption, m.tone, wait);
    }
    if (wait > 0) return;
  }
  if (!playing) return;
  playing = false;
  $("skipCinema").hidden = true;
  settle();
}

// ---------- The action camera ----------
const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
const options = { flyovers: !reduced, slow: false, shake: !reduced, blood: false };
for (const key of Object.keys(options) as (keyof typeof options)[]) {
  try {
    const value = localStorage.getItem("alien-defence.scene."+key);
    if (value !== null) options[key] = value === "true";
  } catch { /* session only */ }
}
function sceneOptions() {
  const labels = { flyovers: "Flyovers", slow: "Slow motion", shake: "Camera shake", blood: "Blood trails" };
  const inputs = (Object.keys(labels) as (keyof typeof labels)[]).map(key => {
    return `<label><input type="checkbox" id="scene-${key}" ${options[key] ? "checked" : ""}>${labels[key]}</label>`;
  });
  return `<details class="howto"><summary>Camera &amp; battlefield effects</summary>
    <div class="scene-options">${inputs.join("")}</div>
    <p class="dim">Press Esc to skip a camera sequence. C cycles all action, key moments and off. Fire and smoke are visual only.</p></details>`;
}

function bindSceneOptions() {
  for (const key of Object.keys(options) as (keyof typeof options)[]) {
    const input = $("scene-"+key) as HTMLInputElement;
    input.onchange = () => {
      options[key] = input.checked;
      try { localStorage.setItem("alien-defence.scene."+key,String(input.checked)); } catch { /* session only */ }
    };
  }
}

type Sweep = {
  x: number; z: number; distance: number; yaw: number; touch: number;
  opening: boolean; elapsed: number; done: () => void;
};
let sweep: Sweep | null = null;
let skipped = false;
let tracking: number | null = null;
let slowTime = 0, shakeTime = 0;

function startSweep(opening: boolean, done: () => void) {
  if (!options.flyovers || actionCam === "off" || (!opening && skipped)) return done();
  sweep = { x: cam.targetFocus.x, z: cam.targetFocus.z, distance: cam.targetDistance, yaw: cam.targetYaw,
    touch: cam.touched, opening, elapsed: 0, done };
  refreshHud();
  view.showReach([]);
  view.showPath([],true);
  view.select(null);
  cinema(opening ? $("missionPlace").textContent! : "Mission complete", undefined, 3);
  $("skipCinema").hidden = false;
  advanceSweep(0);
}

function advanceSweep(dt: number) {
  const s = sweep!;
  if (s.touch !== cam.touched) return finishSweep(false);
  s.elapsed += dt;
  const t = Math.min(1,s.elapsed/(s.opening ? 2.45 : 2.8));
  const frame = flyover(s.x,s.z,s.distance,s.yaw,t,s.opening);
  cam.lookAt(frame.x,frame.z,true);
  cam.distance = cam.targetDistance = frame.distance;
  cam.yaw = cam.targetYaw = frame.yaw;
  if (t === 1) finishSweep(false);
}

function finishSweep(snap: boolean) {
  const s = sweep!;
  sweep = null;
  if (snap && s.opening) {
    cam.lookAt(s.x,s.z,true);
    cam.distance = cam.targetDistance = s.distance;
    cam.yaw = cam.targetYaw = s.yaw;
  }
  endCinema();
  $("skipCinema").hidden = true;
  s.done();
}

function skipCinema() {
  if (sweep) return finishSweep(true);
  if (!playing) return;
  skipped = true;
  tracking = null;
  slowTime = shakeTime = 0;
  wait = staged ? 0 : Math.min(wait,.15);
  if (staged) staged.moment = null;
  endCinema();
  $("skipCinema").hidden = true;
  restoreCamera();
}
$("skipCinema").addEventListener("click",skipCinema);

const ACTION_KEY = "alien-defence.actionCam";
let actionCam: ActionCam = "all";
try {
  const saved = localStorage.getItem(ACTION_KEY) as ActionCam | null;
  if (saved && ACTION_CAMS.includes(saved)) actionCam = saved;
} catch {
  // Settings are a convenience only.
}
/** The event at the front of the queue once the camera has been sent to it, and what it deserved. */
let staged: { moment: Moment | null } | null = null;
let lastShot: Extract<BattleEvent, { kind: "shot" }> | null = null;
/** Where the view was before the action camera took it, to hand it back afterwards. */
let camBefore: { x: number; z: number; distance: number; level: number } | null = null;
/** The camera's touch count when this playback started. */
let camTouch = 0;
/** How close the camera comes in for a death or contact. */
const CLOSE_DISTANCE = 10;

const momentCtx: MomentContext = {
  side: (id) => battle!.unit(id).side,
  name: (id) => battle!.unit(id).name,
  // What the screen is showing now: the rules may already be a round ahead.
  seen: (id) => battle!.unit(id).side === "human" || view.isShown(id),
};

/** Sends the camera to an event if it deserves it; returns how long to give it to get there. */
function stage(e: BattleEvent): number {
  const enabled = !skipped && cam.touched === camTouch && actionCam !== "off";
  const moment = enabled ? momentFor(e, momentCtx, actionCam, lastShot) : null;
  if (e.kind !== "move" && e.kind !== "face" && e.kind !== "door") tracking = null;
  if (enabled && !reduced && actionCam === "all" && e.kind === "move" && e.seen &&
      tracking !== e.unit && trackRun(queue,e.unit)) {
    tracking = e.unit;
    camBefore ??= { x:cam.targetFocus.x, z:cam.targetFocus.z, distance:cam.targetDistance, level:view.level };
  }
  if (moment || tracking !== null) $("skipCinema").hidden = false;
  staged = { moment };
  if (!moment || cam.touched !== camTouch) return 0;
  const pts: Vector3[] = [];
  for (const a of moment.at) {
    const p = typeof a === "number" ? view.unitPos(a) : view.world(a);
    if (p) pts.push(p.clone());
  }
  if (!pts.length) return 0;
  camBefore ??= { x: cam.targetFocus.x, z: cam.targetFocus.z, distance: cam.targetDistance, level: view.level };
  // Look at the floor where it ends: where the shot lands, or who fell.
  const level = Math.round(pts[pts.length - 1].y / LEVEL_Y);
  if (level !== view.level) showLevel(level);
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const span = Math.max(x1 - x0, z1 - z0);
  const distance = e.kind === "spot" && !met.has(e.unit) && !reduced ? 15 : moment.close ? CLOSE_DISTANCE : Math.min(40, Math.max(12, span * 1.25 + 8));
  const x = (x0 + x1) / 2;
  const z = (z0 + z1) / 2;
  const far = Math.hypot(x - cam.focus.x, z - cam.focus.z) > 2 || Math.abs(distance - cam.distance) > 4;
  cam.frame(x, z, distance);
  return far ? 0.45 : 0;
}

/** Gives the view back as the player left it, unless they took it themselves meanwhile. */
function restoreCamera() {
  const was = camBefore;
  camBefore = null;
  if (!was || cam.touched !== camTouch) return;
  cam.frame(was.x, was.z, was.distance);
  if (was.level !== view.level) showLevel(was.level);
}

let cinemaTimer = 0;
/** Bars across the screen and a line of text while the camera lingers on something. */
function cinema(text: string, tone: "good" | "bad" | undefined, seconds: number) {
  const cap = $("momentCap");
  cap.textContent = text;
  cap.className = `momentcap${tone ? ` ${tone}` : ""}`;
  cap.hidden = false;
  $("cinema").classList.add("on");
  clearTimeout(cinemaTimer);
  cinemaTimer = window.setTimeout(endCinema, (sweep ? seconds : (seconds + slowTime) / (auto ? speed : 1)) * 1000);
}
/** Drops whatever was still to be shown, and the action camera's hold on the view. */
function clearQueue() {
  sweep = null;
  tracking = null;
  slowTime = shakeTime = 0;
  $("skipCinema").hidden = true;
  queue.length = 0;
  staged = null;
  lastShot = null;
  camBefore = null;
  endCinema();
}
function endCinema() {
  clearTimeout(cinemaTimer);
  $("momentCap").hidden = true;
  $("cinema").classList.remove("on");
}

function showActionCam() {
  const btn = $("camAction");
  btn.textContent = ACTION_CAM_LABEL[actionCam].split(" ")[0];
  btn.classList.toggle("off", actionCam === "off");
  btn.title = `Action camera: ${ACTION_CAM_LABEL[actionCam].toLowerCase()} (C to change). Swings over to kills, contact and shots as they happen.`;
}
function cycleActionCam() {
  actionCam = ACTION_CAMS[(ACTION_CAMS.indexOf(actionCam) + 1) % ACTION_CAMS.length];
  showActionCam();
  if (actionCam === "off") skipCinema();
  toast(`Action camera: ${ACTION_CAM_LABEL[actionCam].toLowerCase()}`);
  try {
    localStorage.setItem(ACTION_KEY, actionCam);
  } catch {
    // Not saved; fine.
  }
}
showActionCam();
$("camAction").addEventListener("click", cycleActionCam);

/** After the dust settles: snap the view to the rules and pick up where you were. */
function settle() {
  const b = battle!;
  view.sync(b);
  sound?.mood(b.aliens.some(a => conscious(a) && b.isSeen(a)), !!selected && b.map.groundAt(selected.x, selected.y, lvl(selected)) === "floor");
  refreshLevels();
  const outcome = b.outcome;
  if (outcome) {
    refreshAuto();
    return startSweep(false, () => results(outcome));
  }
  if (auto) {
    // Watching autoplay, the view stays where the action was, but pulls back out again.
    if (camBefore && cam.touched === camTouch) cam.frame(cam.targetFocus.x, cam.targetFocus.z, camBefore.distance);
    camBefore = null;
    return autoRound();
  }
  restoreCamera();
  if (!selected || !conscious(selected)) {
    selected = null;
    nextUnit();
  } else {
    refreshReach();
    view.select(selected);
  }
  refreshHud();
  preview();
  presentAdvice(pendingAdvice);
  pendingAdvice = undefined;
}

// ---------- HUD ----------
const seenTips = new Set<Tip>();
let coaching = true;
let activeTip: Tip = "reports";
// The guided turn teaches actions. After it, the smaller reactive coach takes over.
let begun = false, cameraStart = 0, lastMove = 0;
let marker: Point | undefined;
let planned: Point | null = null;
let lastStep: Step | undefined;

function stepNow() {
  const b = battle, o = host?.training;
  if (!o || advice || host?.prologue.mission || !begun || !b || b.turn !== 1 || b.outcome || b.alienSeen ||
      b.humans.some(u => !conscious(u) || u.wounds)) return;
  return current(o);
}

function learn(step: Step, skip = false) {
  const o = host?.training;
  if (!o || !begun || !record(o,step,skip)) return;
  host?.saveTraining?.();
}

function centreLesson() {
  const p = marker ?? selected;
  if (!p) return;
  if (lvl(p) !== view.level) showLevel(lvl(p));
  const v = view.world(p);
  cam.lookAt(v.x,v.z);
}

function drawLesson(step?: Step) {
  const card = $("firstNight");
  card.hidden = !step;
  root.classList.toggle("guided", !!step);
  $("lessonMark").hidden = true;
  marker = undefined;
  if (lastStep !== step) planned = null;
  const changed = lastStep !== step;
  lastStep = step;
  const b = battle, u = selected;
  if (!step || !b || !u) return;
  const portrait = (person: Unit) => "#roster [data-person='" + person.id + "']";
  const lead = speaker(b,"Police officer")!;
  const medic = speaker(b,"Paramedic")!;
  const guard = speaker(b,"Security guard")!;
  const soldier = speaker(b,"Army reservist")!;
  let source = lead, title = "", line = "", action = "", focus = "";
  const target = (p?: Point) => { marker = p; };
  switch (step) {
    case "select": {
      const first = pointPerson(b) ?? lead;
      title = "Meet the team";
      line = "Four of us left. Let’s stay together.";
      action = "Select " + first.name + " using the highlighted portrait.";
      focus = portrait(first);
      break;
    }
    case "camera":
      source = guard;
      title = "Look around";
      line = "Anyone see a way out?";
      action = "Drag to pan, rotate with Q or E, or zoom with the wheel or a pinch. Try one.";
      focus = "#camRight";
      break;
    case "move": {
      source = u;
      title = "Take a step";
      line = "Let’s keep the doorway clear.";
      const first = firstMove(b,u,savedTU(u));
      const alternate = !first && pointPerson(b);
      if (alternate && alternate !== u) {
        action = "Select " + alternate.name + " for a clear route.";
        focus = portrait(alternate);
      } else {
        target(first);
        action = first ? "Select the gold ring to preview the route and its time cost. Select it again to walk." :
          "Choose a reachable tile. Select it twice to walk, or switch portraits.";
      }
      break;
    }
    case "reserve":
      source = soldier;
      title = "Keep a shot ready";
      line = lastMove ? "That move cost " + lastMove + " time units (TU). Save enough to fire." : "Each of us has our own time units (TU).";
      action = "Choose Snap under Save TU for. Walking and turning will protect that shot.";
      focus = "#reserveMode";
      break;
    case "facing": {
      title = "Watch the approach";
      line = "We can only see what’s in front of us.";
      const p = facingTarget(b,u,savedTU(u,false));
      target(p);
      action = p ? "Right-click the ring, or use Turn and select it. Watch the gold arc and the ground that lights up." :
        "Select a teammate with time left, then turn them towards a doorway.";
      focus = "[data-mode=face]";
      break;
    }
    case "rescue": {
      source = medic;
      title = "Help a neighbour";
      line = "Someone’s hurt. Get alongside them and they’ll head for pickup.";
      const helper = [medic,u,...b.humans].find(v => rescueMove(b,v,savedTU(v)));
      if (helper && u !== helper) {
        focus = portrait(helper);
        action = "Select " + helper.name + " to reach the injured civilian.";
      } else if (helper) {
        target(rescueMove(b,u,savedTU(u)));
        action = "Move onto the ring beside the civilian. Turquoise means they’re on their way.";
      } else {
        focus = "#evacSite";
        action = "Use Evacuated to locate civilians. Clear a path or skip this step if no one can reach them.";
      }
      break;
    }
    case "cover":
      source = guard;
      title = "Take cover";
      line = "Keep something solid between us and the street.";
      action = "Position a survivor by cover and choose Kneel for steadier aim. It costs 4 TU.";
      focus = "#kneel";
      break;
    case "end":
      source = soldier;
      title = "Hand over the turn";
      line = "We can fire on reflex if we see it and have enough time left.";
      action = "Position the rest of the team, then End turn. You’ll have full control next round.";
      focus = "#endTurn";
      break;
  }
  if (focus) root.querySelector(focus)?.classList.add("teachFocus");
  if (step === "reserve") root.querySelector("#barTu")?.parentElement?.classList.add("teachFocus");
  $("nightFocus").hidden = !marker;
  if (changed && step === "camera") cameraStart = cam.touched;
  if ((changed && (marker || step === "move")) || (step === "rescue" && marker)) centreLesson();
  $("nightPrompt").innerHTML = `<div class="nightAuthor"><img src="${faces.get(source.id) ?? ""}" alt=""><span>${escape(source.name)} · ${escape(source.role)}<strong>${steps.indexOf(step)+1}/${steps.length} &nbsp; ${title}</strong></span></div><p>“${escape(line)}”</p><b>${escape(action)}</b>`;
}

$("nightFocus").onclick = centreLesson;
$("nightReview").onclick = () => {
  if (!host || busy()) return;
  const step = stepNow();
  if (step) activeTip = step === "select" ? "controls" : step;
  fieldHelp(host.prologue);
};
$("nightSkip").onclick = () => {
  const step = stepNow();
  if (!step || busy()) return;
  learn(step,true);
  coach();
};
$("nightStop").onclick = () => {
  if (!host?.training || busy()) return;
  host.training.mode = "independent";
  host.saveTraining?.();
  coaching = false;
  coach();
};

function updateLesson() {
  if ($("firstNight").hidden || busy()) return;
  if (stepNow() === "camera" && !cam.isDragging && cam.touched !== cameraStart) {
    learn("camera");
    coach();
  }
  const mark = $("lessonMark");
  mark.hidden = !marker || lvl(marker) !== view.level;
  if (marker && !mark.hidden) {
    const p = view.world(marker,.05).project(camera);
    mark.style.left = (p.x + 1) * 50 + "%";
    mark.style.top = (1 - p.y) * 50 + "%";
  }
}

let previousPanics = 0;
let pendingAdvice: Alert | undefined, advice: Alert | undefined;

function presentAdvice(a?: Alert) {
  const o = host?.training;
  if (!a || !o || !battle || busy() || !begun || !coaching || helpOpen()) return;
  advice = a;
  seenTips.add(a.key);
  o.encounters.push(a.key);
  host?.saveTraining?.();
  coach();
  if (o.mode !== "guided") return;
  const [title,role] = tips[a.key];
  const source = speaker(battle,role);
  const byline = source ? faceImg(source) + escape(source.name) + " · " + escape(source.role) : "Field notes";
  const target = a.select;
  modal(title, `<div class="squadlist">${byline}</div><p>“${escape(a.line)}”</p><p>${escape(a.action)}</p>`, [
    {label:"Tips only", run:() => {
      o.mode = "advisory";
      host?.saveTraining?.();
      refreshHud();
    }},
    {label:"Field help", keepOpen:true, run:() => fieldHelp(host!.prologue)},
    ...(target && target !== selected ? [{label:"Select " + target.name, run:() => select(target)}] : []),
    {label:"Continue", go:true, run:refreshHud},
  ]);
}

function coach() {
  root.querySelectorAll(".teachFocus").forEach(el => el.classList.remove("teachFocus"));
  const guided = stepNow();
  drawLesson(busy() ? undefined : guided);
  const b = battle;
  $("coach").hidden = !b || !!b.outcome || !!guided;
  if (!b || $("coach").hidden) return;
  const mission = !!host?.prologue.mission;
  const quiet = mission && !advice && (coaching || host?.training?.mode === "independent");
  $("coachHide").hidden = quiet;
  $("coachTip").hidden = $("coachNext").hidden = quiet || !coaching;
  $("coachHide").textContent = coaching ? "Hide" : "Show tips";
  if (quiet || !coaching || playing) return;
  if (advice) {
    activeTip = advice.key;
    const [title,role,control] = tips[activeTip];
    const author = speaker(b,role);
    $("coachTip").innerHTML = `<strong>${title}</strong><small>${author ? escape(author.name) : "Field notes"}</small>${escape(advice.line)} ${escape(advice.action)}`;
    $("coachNext").textContent = "Dismiss";
    const target = advice.select;
    const focus = target && selected !== target ? "#roster [data-person='" + target.id + "']" : control;
    if (focus) root.querySelector(focus)?.classList.add("teachFocus");
    return;
  }
  const people = b.rescue?.people ?? [];
  if (people.some(p => p.status === "guided" || p.status === "safe")) {
    seenTips.add("rescue");
    seenTips.add("reports");
  }
  activeTip = suggest({
    turn: b.turn, rescue: people.some(p => p.status !== "safe" && p.status !== "dead"),
    danger: people.some(p => p.threatened && p.status !== "dead"),
    bleeding: b.humans.some(p => alive(p) && !!p.wounds),
    fallen: b.humans.some(p => !alive(p)),
    contact: b.aliens.some(a => conscious(a) && b.isSeen(a)),
    empty: !!selected?.weapon && !usesHeat(selected) && !selected.ammo,
  }, seenTips);
  const [title,role,control,body] = tips[activeTip];
  const author = speaker(b,role);
  $("coachTip").innerHTML = `<strong>${title}</strong><small>${author ? escape(author.name) : "Field notes"}</small>${body}`;
  if (control) root.querySelector(control)?.classList.add("teachFocus");
  $("coachNext").textContent = activeTip === "hunt" ? "Review" : "Next tip";
}
$("coachNext").onclick = () => {
  advice = undefined;
  if (activeTip === "hunt") seenTips.clear();
  else seenTips.add(activeTip);
  coach();
};
$("coachHide").onclick = () => { coaching = !coaching; coach(); };
$("coachHelp").onclick = () => {
  if (busy()) return;
  if (host) fieldHelp(host.prologue);
};
function refreshHud() {
  const b = battle;
  if (!b) return;
  const roster = $("roster");
  roster.replaceChildren();
  for (const u of b.humans) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.person = String(u.id);
    btn.className = `member${u === selected ? " on" : ""}${alive(u) ? "" : " dead"}`;
    btn.disabled = !conscious(u);
    btn.innerHTML = `<img class="swatch" alt=""><span class="nm"></span><span class="meta"></span>`;
    const face = btn.querySelector(".swatch") as HTMLImageElement;
    face.src = faces.get(u.id) ?? "";
    face.style.borderColor = unitLook(u);
    btn.querySelector(".nm")!.textContent = u.id === b.humanLeader ? `★ ${u.name}` : u.name;
    btn.querySelector(".meta")!.textContent = alive(u) ? `TU ${u.tu} · HP ${u.health}${u.wounds ? " · bleeding" : ""}${u.kneeling ? " · kneeling" : ""}${lvl(u) ? ` · ${levelName(lvl(u)).toLowerCase()}` : ""}` : "Killed";
    btn.addEventListener("click", () => !busy() && select(u));
    roster.appendChild(btn);
  }
  const u = selected;
  $("unitName").textContent = u?.name ?? "—";
  const portrait = $("unitFace") as HTMLImageElement;
  portrait.hidden = !u;
  if (u) portrait.src = faces.get(u.id) ?? "";
  portrait.classList.toggle("dead", !!u && !alive(u));
  $("unitRole").textContent = u?.role ?? "";
  const gun = (w: Unit) =>
    !w.weapon ? "Unarmed" : usesHeat(w) ? `${w.weapon.name} ${w.overheated ? "OVERHEATED" : `heat ${Math.round(w.heat ?? 0)}%`}` : `${w.weapon.name} ${w.ammo}/${w.weapon.ammo} · ${w.clips ?? 0} clip${w.clips === 1 ? "" : "s"}`;
  const gear = u ? [gun(u), ...u.tools.map((t) => (t.tool.kind === "medkit" ? `${t.tool.name} ×${t.uses}` : t.tool.name))].filter(Boolean) : [];
  $("unitGear").textContent = gear.join(" · ");
  updateReserve(u, b);
  bar("Tu", u?.tu ?? 0, u?.stats.tu ?? 1);
  bar("Hp", u?.health ?? 0, u?.stats.health ?? 1, u?.wounds ? `bleeding ${u.wounds}` : "");
  bar("Mo", u?.morale ?? 0, 100);
  $("unitStats").textContent = u
    ? `Accuracy ${u.stats.accuracy} · Reactions ${u.stats.reactions} · Bravery ${u.stats.bravery} · Melee ${u.stats.melee} · Armour ${u.stats.armour}`
    : "";
  for (const btn of $("actions").querySelectorAll<HTMLButtonElement>("button[data-mode]")) {
    const m = btn.dataset.mode as Mode;
    btn.setAttribute("aria-pressed", String(mode === m));
    let enabled = !!u && !busy();
    let label = btn.textContent!.split(" ")[0];
    if (u && (m === "snap" || m === "aimed" || m === "auto")) {
      const sm = u.weapon?.modes[m];
      enabled &&= !!sm && canFire(u);
      btn.hidden = !sm;
      if (sm) label += ` ${b.shotTu(u, m)}`;
    } else if (u && (m === "stun" || m === "heal")) {
      const tool = u.tools.find((t) => t.tool.kind === (m === "stun" ? "stun" : "medkit"));
      btn.hidden = !tool;
      if (tool) label += ` ${tuCost(u.stats.tu, tool.tool.tuPct)}`;
      enabled &&= !!tool && tool.uses > 0;
    }
    btn.textContent = label;
    btn.disabled = !enabled;
  }
  const reload = $("reload") as HTMLButtonElement;
  const rl = u ? battle!.previewReload(u.id) : null;
  reload.hidden = !u?.weapon || usesHeat(u);
  reload.textContent = `Reload ${rl?.tu ?? ""}`;
  reload.disabled = !rl || !!rl.reason || busy();
  reload.title = rl?.reason ? `Reload (R): ${rl.reason}` : "Reload (R): swap in a fresh clip. What's left in the old one is dropped.";
  const kneel = $("kneel") as HTMLButtonElement;
  kneel.textContent = u?.kneeling ? `Stand ${STAND_TU}` : `Kneel ${KNEEL_TU}`;
  kneel.disabled = !u || busy() || u.tu < (u.kneeling ? STAND_TU : KNEEL_TU);
  ($("endTurn") as HTMLButtonElement).disabled = busy();
  // The hint floats just above the unit panel, whatever its height.
  document.documentElement.style.setProperty("--panel-h", `${$("combatScreen").querySelector<HTMLElement>(".unitpanel")!.offsetHeight}px`);
  ($("nextUnit") as HTMLButtonElement).disabled = busy();
  coach();
}

/** Aliens seen for the first time and waiting for their card, oldest first. */
const contacts: Unit[] = [];
/** The alien's picture, the first time each one is seen in a fight. It stays up until closed. */
function contactCard(a: Unit) {
  contacts.push(a);
  if (contacts.length === 1) showContact();
}
function showContact() {
  const card = $("contactCard");
  const a = contacts[0];
  if (!a) {
    card.hidden = true;
    return;
  }
  const race = RACES[a.mind?.race ?? "strider"];
  const leader = a.mind?.rank === "leader";
  (card.querySelector("img") as HTMLImageElement).src = alienPortrait(a);
  card.querySelector(".nm")!.textContent = leader ? `${race.name} commander` : race.name;
  card.querySelector(".blurb")!.textContent = leader ? "The one giving the orders. Bring it down and the rest come apart for a while." : race.blurb;
  card.querySelector(".more")!.textContent = contacts.length > 1 ? `${contacts.length - 1} more` : "";
  card.hidden = false;
  card.classList.remove("on");
  void card.offsetWidth;
  card.classList.add("on");
}
/** Closes the card on screen, and shows the next one if more were seen. */
function nextContact() {
  contacts.shift();
  showContact();
}
function hideContact() {
  contacts.length = 0;
  $("contactCard").hidden = true;
}

function bar(key: string, value: number, max: number, note = "") {
  ($(`bar${key}`) as HTMLElement).style.width = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
  $(`val${key}`).textContent = `${value}/${max}${note ? ` ${note}` : ""}`;
}

function log(text: string, tone?: "bad" | "good") {
  const li = document.createElement("li");
  li.textContent = text;
  if (tone) li.className = tone;
  const ol = $("combatLog");
  ol.appendChild(li);
  while (ol.children.length > 7) ol.firstElementChild!.remove();
}

let bannerTimer = 0;
function banner(text: string) {
  const b = $("turnBanner");
  b.textContent = text;
  b.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => (b.hidden = true), 1100);
}

const toast = (text: string, bad = false) => showToast(text, bad, 2200);

// Floating damage numbers.
const floaters: { el: HTMLDivElement; pos: Vector3; life: number }[] = [];
function floater(pos: Vector3, text: string, kind: string) {
  const el = document.createElement("div");
  el.className = `floater ${kind}`;
  el.textContent = text;
  $("combatLabels").appendChild(el);
  // Above whoever it's about, on whichever floor they're on.
  floaters.push({ el, pos: pos.clone().setY(pos.y + 1.8), life: 1.3 });
}
const proj = new Vector3();
function placeFloaters(dt: number) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  for (let k = floaters.length - 1; k >= 0; k--) {
    const f = floaters[k];
    f.life -= dt;
    f.pos.y += dt * 0.6;
    if (f.life <= 0) {
      f.el.remove();
      floaters.splice(k, 1);
      continue;
    }
    proj.copy(f.pos).project(camera);
    f.el.style.transform = `translate(${((proj.x + 1) / 2) * w}px, ${((1 - proj.y) / 2) * h}px) translate(-50%, -50%)`;
    f.el.style.opacity = String(Math.min(1, f.life * 2));
  }
}

// ---------- Briefing and results ----------
function modal(title: string, body: string, buttons: { label: string; go?: boolean; keepOpen?: boolean; run: () => void }[]) {
  $("modalTitle").textContent = title;
  $("modalBody").innerHTML = body;
  const box = $("modalButtons");
  box.replaceChildren();
  for (const b of buttons) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = b.label;
    if (b.go) el.className = "go";
    el.addEventListener("click", () => {
      if (!b.keepOpen) $("combatModal").hidden = true;
      b.run();
    });
    box.appendChild(el);
  }
  $("combatModal").hidden = false;
  (box.querySelector(".go") as HTMLElement | null)?.focus();
}

/** A small portrait for the squad lists in the briefing and results. */
const faceImg = (u: Unit) => (faces.has(u.id) ? `<img class="face${alive(u) ? "" : " dead"}" src="${faces.get(u.id)}" alt="">` : "");

function brief(p: Prologue) {
  const help = { label: "Field help", keepOpen: true, run: () => fieldHelp(p,true) };
  if (p.mission) {
    const m = p.mission;
    const team = p.battle.humans.map((u) => `<li>${faceImg(u)}<b>${escape(u.name)}</b>${u.id === p.battle.humanLeader ? " ★ leads" : ""} <span class="dim">${escape(u.role)}, ${escape(u.weapon?.name.toLowerCase() ?? "unarmed")}, ${u.health}/${u.stats.health} HP</span></li>`);
    modal(
      m.title,
      `${m.intro.map((t) => `<p>${escape(t)}</p>`).join("")}
       <p class="dim">${districtName(p)} · ${p.light}</p>
       ${m.reads?.length ? `<h2>What we can tell</h2><ul class="reads">${m.reads.map((r) => `<li>${escape(r)}</li>`).join("")}</ul>` : ""}
       <ul class="squadlist">${team.join("")}</ul>
       <p class="dim">${p.battle.rescue?.departure ? "No penalty for extracting early." : "Fleeing from the battlefield keeps half of what you found."} Anyone who falls here is gone for good.</p>`,
      [help, { label: "Begin", go: true, run: beginCombat }],
    );
    return;
  }
  const squad = p.battle.humans.map((u) => `<li>${faceImg(u)}<b>${escape(u.name)}</b>${u.id === p.battle.humanLeader ? " ★ leads" : ""} <span class="dim">${escape(u.role)}, ${escape(u.weapon?.name.toLowerCase() ?? "unarmed")}${u.tools.length ? `, ${u.tools.map((t) => t.tool.name.toLowerCase()).join(", ")}` : ""}</span></li>`);
  modal(
    `Prologue: ${p.city.name}`,
    `<p>${escape(briefing(p))}</p>
     <p>Three hours ago, something came down at the junction. The last voice on the police radio told everyone to stay indoors.</p>
     <p>Four of you made it into the corner building. Now the radio is silent, and the thing that chased you here is scratching at the door.</p>
     <ul class="squadlist">${squad.join("")}</ul>`,
    [
      help,
      { label: "Saves", keepOpen: true, run: () => $("openSaves").click() },
      { label: "Skip the prologue", run: () => host?.skip() },
      { label: "Begin", go: true, run: beginCombat },
    ],
  );
}

function results(o: Outcome) {
  stopSound();
  const b = battle!;
  auto = null;
  timeline.played(b, b.turn, false);
  refreshAuto();
  const m = host?.prologue.mission;
  const relay = m?.kind === "raid" && o === "fled" && b.aliens.some(a => a.mind?.rank === "leader" && !conscious(a));
  const survivors = b.humans.filter(u => b.returnsHome(u));
  const t = relay ? { title: "Command disrupted", text: "Relay recovered · +1 power cell. Activity falls, but aliens remain." }
    : b.rescue?.departure && o === "fled" && b.rescue.people.some(c => c.status === "safe")
    ? { title: "Evacuation complete", text: "The convoy is clear. The district remains at risk." }
    : (m?.outcomes ?? OUTCOME_TEXT)[o];
  if (!settled) {
    const all = m?.countSpoils ? battleSpoils(b, o) : (m?.spoils ?? SPOILS)[o];
    // Autoplay doesn't search the dead as carefully as you would.
    const share = timeline.autoRounds / Math.max(1, timeline.rounds.length);
    const left = all.map((r) => r.includes("orpse") && Math.random() < LEFT_BEHIND * share);
    settled = { recovered: all.filter((_, i) => !left[i]), lost: all.filter((_, i) => left[i]) };
  }
  const { recovered, lost } = settled;
  const people = survivors.map((u) => ({
    id: u.id, name: u.name, role: u.role, gender: u.gender, profile: u.profile, stats: { ...u.stats }, health: Math.max(1, u.health),
    gear: { weapon: u.weapon, ammo: u.ammo, clips: u.clips ?? 0, tools: u.tools.map((t) => ({ ...t })) },
    deeds: { ...(u.deeds ?? emptyDeeds()) },
  }));
  const fallen = b.humans.filter((u) => !b.returnsHome(u)).map((u) => ({ id: u.id, name: u.name, role: u.role, deeds: { ...(u.deeds ?? emptyDeeds()) } }));
  const commanderDown = b.aliens.some((a) => a.mind?.rank === "leader" && !conscious(a));
  const rescued = b.rescue?.people.filter(c => c.status === "safe").length ?? 0;
  const civilianDeaths = b.rescue?.people.filter(c => c.status === "dead").length ?? 0;
  const result: CombatResult = { rescued, civilianDeaths, outcome: o, recovered, survivors: survivors.length, turns: b.turn, people, fallen, tally: { ...b.tally }, commanderDown };
  const won = o === "captured" || o === "killed";
  const trust = host?.trustPreview?.(result);
  const rescueLine = (b.rescue ? `<p><b>${evacReadout(b)}</b> · ${b.rescue.departure ? survivors.length + "/" + b.humans.length + " rescuers returned" : "Optional rescue"}</p>` : "") +
    (trust ? `<p>${escape(trust)}</p>` : "");
  const lookBack = rewindable() ? [{ label: "Look back", run: () => openTimeline() }] : [];
  const roll = b.humans
    .map((u) => {
      const line = u.deeds ? fightLine(u.deeds) : "";
      return `<li>${faceImg(u)}${escape(u.name)} <span class="${b.returnsHome(u) ? "dim" : "bad"}">${b.returnsHome(u) ? `${u.health}/${u.stats.health} HP` : alive(u) ? "left behind" : "killed"}</span>${line ? `<div class="dim">${escape(line)}</div>` : ""}</li>`;
    })
    .join("");
  if (m) {
    modal(
      t.title,
      `<p>${t.text}</p>${rescueLine}
       ${recovered.length ? `<h2>Recovered</h2><ul class="spoillist">${tally(recovered).map((r) => `<li>${r}</li>`).join("")}</ul>` : ""}
       ${lost.length ? `<p class="dim">Left behind in the confusion: ${tally(lost).join(", ").toLowerCase()}. Autoplay doesn't search the dead the way you would.</p>` : ""}
       <h2>The team</h2><ul class="squadlist">${roll}</ul>
       ${lookBack.length ? `<p class="dim">You can still look back over the timeline and take command from an earlier round. It costs more the further back you go.</p>` : ""}`,
      [...lookBack, { label: host?.cityMode ? "Back to the city" : "Back to the geoscape", go: true, run: () => host?.finish(result) }],
    );
    return;
  }
  modal(
    t.title,
    `<p>${o === "fled" && rescued ? "You got out without the alien. The people you helped know what happened tonight." : t.text}</p>${rescueLine}
     ${recovered.length ? `<h2>Recovered</h2><ul class="spoillist">${recovered.map((r) => `<li>${r}</li>`).join("")}</ul>` : ""}
     <h2>Survivors</h2><ul class="squadlist">${roll}</ul>
     <p class="dim">${won ? `The resistance begins here in ${escape(host!.prologue.city.name)}. The survivors are ready to get to work.` : "You need somewhere safe to regroup. Establish your first shelter in the city."}</p>`,
    won
      ? [{ label: host?.cityMode ? "Continue to the city" : "Continue to the geoscape", go: true, run: () => host?.finish(result) }]
      : [
          { label: "Continue to the city", run: () => host?.finish(result) },
          { label: "Try again", go: true, run: () => host?.retry() },
        ],
  );
}

/** "Alien corpse ×2" rather than the same line twice. */
function tally(items: string[]): string[] {
  const n = new Map<string, number>();
  for (const i of items) n.set(i, (n.get(i) ?? 0) + 1);
  return [...n].map(([i, k]) => (k > 1 ? `${i} ×${k}` : i));
}

// ---------- Autoplay and the timeline ----------
/** At most this share of the bodies is left behind in a fight autoplay played all of. */
const LEFT_BEHIND = 0.3;
/** Simulated fights behind the risk estimate. */
const RISK_RUNS = 20;
const BRUTAL_KEY = "alien-defence.brutal";
const DOCTRINE_KEY = "alien-defence.doctrine";
let brutal = false;
try {
  brutal = localStorage.getItem(BRUTAL_KEY) === "1";
  const d = localStorage.getItem(DOCTRINE_KEY);
  if (d && d in DOCTRINES) ($("doctrine") as HTMLSelectElement).value = d;
} catch {
  // Settings are a convenience only.
}
($("brutal") as HTMLInputElement).checked = brutal;
/** What the end of the fight brought home, worked out once so looking back and returning can't re-roll it. */
let settled: { recovered: string[]; lost: string[] } | null = null;

const doctrine = () => ($("doctrine") as HTMLSelectElement).value as Doctrine;

/** Whether any round can still be taken back. */
function rewindable(): boolean {
  const b = battle;
  return !!b && timeline.rounds.some((r) => {
    const p = timeline.price(b, r.round);
    return !p.reason && p.undone > 0;
  });
}

function refreshAuto() {
  const b = battle;
  if (!b) return;
  $("autoBar").hidden = !auto;
  if (auto) $("autoState").textContent = b.rescue?.departure ? "Autoplay · Rescue" : `Autoplay · ${DOCTRINES[auto.doctrine].name}`;
  ($("autoSpeed") as HTMLButtonElement).textContent = `×${speed}`;
  ($("takeOver") as HTMLButtonElement).disabled = !auto || !!b.outcome;
  ($("autoSkip") as HTMLButtonElement).disabled = !auto || !!b.outcome;
  const locked = timeline.locked(b);
  ($("autoplay") as HTMLButtonElement).disabled = !!auto || playing || !!b.outcome || locked || b.side !== "human";
  const left = timeline.lockedUntil - b.turn;
  $("autoNote").textContent = locked
    ? `You took command: play ${left === 1 ? "this round" : `${left} more rounds`} by hand before autoplay can take over again.`
    : brutal
      ? "Brutal: no rewinds. You can only take over from where the fight is now."
      : "";
  ($("brutal") as HTMLInputElement).disabled = timeline.autoRounds > 0;
  renderTimeline();
}

/** Works out the odds from simulated fights, a few at a time so the screen stays alive, then offers the choice. */
function autoBrief(d: Doctrine) {
  return battle?.rescue?.departure ? "Rescue priority · Help nearby civilians and return early if the team spots danger. The convoy can leave before everyone boards." : DOCTRINES[d].blurb;
}
function startAutoplay() {
  const b = battle;
  if (!b || busy() || timeline.locked(b)) return;
  const d = doctrine();
  const token = ++estimating;
  const n = { clean: 0, losses: 0, disaster: 0 };
  const base = Math.floor(Math.random() * 2 ** 31);
  let done = 0;
  const title = b.rescue?.departure ? "Autoplay · Rescue" : `Autoplay: ${DOCTRINES[d].name}`;
  modal(title, `<p>${autoBrief(d)}</p><p class="dim" id="riskProgress">Your people are weighing it up…</p>`, [{ label: "Not now", run: () => estimating++ }]);
  const step = () => {
    if (token !== estimating || $("combatModal").hidden) return;
    n[simulate(b, d, base + done * 7919)]++;
    done++;
    if (done < RISK_RUNS) {
      const bar = document.getElementById("riskProgress");
      if (bar) bar.textContent = `Your people are weighing it up… ${Math.round((done / RISK_RUNS) * 100)}%`;
      window.setTimeout(step, 0);
      return;
    }
    offer(d, { clean: n.clean / RISK_RUNS, losses: n.losses / RISK_RUNS, disaster: n.disaster / RISK_RUNS });
  };
  window.setTimeout(step, 30);
}

function offer(d: Doctrine, odds: { clean: number; losses: number; disaster: number }) {
  const k = host?.knowledge ?? 0;
  const spread = RISK_SPREAD[Math.min(3, Math.max(0, k))];
  const sure =
    k <= 0
      ? "Nobody has fought these before. Treat it as a guess."
      : k < 3
        ? "They've met these before, but not often. Take it with a pinch of salt."
        : "They know this enemy well.";
  modal(
    battle?.rescue?.departure ? "Autoplay · Rescue" : `Autoplay: ${DOCTRINES[d].name}`,
    `<p>${autoBrief(d)}</p>
     <h2>What your people reckon</h2>
     <dl class="risk">
       <dt>${battle?.rescue?.departure ? "Rescues with team intact" : "Clean win"}</dt><dd class="good">${oddsText(odds.clean, spread)}</dd>
       <dt>Someone lost, or no result</dt><dd>${oddsText(odds.losses, spread)}</dd>
       <dt>Disaster</dt><dd class="bad">${oddsText(odds.disaster, spread)}</dd>
     </dl>
     <p class="dim">${sure} Autoplay fights a little worse than you would, and doesn't search the dead as carefully.</p>
     <p class="dim">${
       brutal
         ? "Brutal mode: you can take over at any time, but only from where the fight is now."
         : `You can take over at any time, or open the timeline and take command from any of the last ${REWIND_WINDOW} rounds it played. The dice are re-rolled, and you then play by hand for a while: longer the further back you go. Watching doesn't hold the fight back. It runs a round ahead of what you see.`
     }</p>`,
    [
      { label: "Not now", run: () => {} },
      { label: "Skip to the result", run: () => beginAuto(d, true) },
      { label: "Watch", go: true, run: () => beginAuto(d, false) },
    ],
  );
}

function beginAuto(d: Doctrine, skip: boolean) {
  if (!battle || battle.outcome || timeline.locked(battle)) return;
  auto = { doctrine: d };
  selected = null;
  view.select(null);
  view.showReach([]);
  $("intelKey").hidden = true;
  view.showPath([], true);
  log(battle.rescue?.departure ? "Autoplay starts rescue." : `Autoplay takes over: ${DOCTRINES[d].name.toLowerCase()}.`);
  if (skip) return skipToEnd();
  refreshHud();
  autoRound();
}

/** Autoplay fights one round, and the screen plays it back. The fight is already a round ahead of what you see. */
function autoRound() {
  const b = battle!;
  if (!auto) return;
  if (b.outcome) return results(b.outcome);
  const round = b.turn;
  const events = round > MAX_ROUNDS ? b.abandon() : playRound(b, auto.doctrine, autoRand);
  timeline.played(b, round, true);
  refreshAuto();
  hint(defaultHint());
  act(events);
}

/** Plays the rest out without showing it. */
function skipToEnd() {
  const b = battle!;
  clearQueue();
  wait = 0;
  playing = false;
  while (auto && !b.outcome) {
    const round = b.turn;
    const events = round > MAX_ROUNDS ? b.abandon() : playRound(b, auto.doctrine, autoRand);
    timeline.played(b, round, true);
    for (const e of events) if (e.kind === "say") log(e.text, e.tone);
  }
  rebuildView();
  results(b.outcome!);
}

/** Builds the battlefield in the light the fight is fought in. */
function buildScene() {
  const p = host!.prologue;
  const clear = view.build(battle!.map, p.style, p.lights, p.light, p.biome, p.seed);
  renderer.setClearColor(new Color(clear || token("--void")));
}

/** Throws the scene away and builds it again from the battle, for after a jump in time. */
function rebuildView() {
  const b = battle!;
  view.clearUnits();
  buildScene();
  for (const u of b.units) view.addUnit(u, unitLook(u), unitShape(u));
  view.sync(b);
  $("turnNo").textContent = String(b.turn);
}

/** Stops autoplay where the fight is now. You play this round by hand. */
function takeOver() {
  const b = battle;
  if (!b || !auto || b.outcome) return;
  timeline.rewind(b, b.turn, 0);
  auto = null;
  log(`You take over from round ${b.turn}.`);
  refreshAuto();
  if (!playing) settle();
}

/** Takes command from the start of an earlier round: new dice, and a stretch of playing by hand. */
function rewindTo(round: number) {
  const b = battle;
  if (!b) return;
  const p = timeline.price(b, round);
  if (p.reason) return toast(p.reason, true);
  if (p.undone === 0) return takeOver();
  auto = null;
  clearQueue();
  playing = false;
  wait = 0;
  estimating++;
  settled = null;
  $("combatModal").hidden = true;
  startSound();
  timeline.rewind(b, round, Math.floor(Math.random() * 2 ** 31));
  previousPanics = b.tally.panics;
  advice = pendingAdvice = undefined;
  view.aftermath.rewind(round);
  $("timelinePanel").hidden = true;
  rebuildView();
  $("combatLog").replaceChildren();
  log(`You take command from round ${round}. Play ${p.lockout === 1 ? "this round" : `${p.lockout} rounds`} by hand.`, "bad");
  if (p.morale) log(`"Make your mind up." Everyone loses ${p.morale} morale.`, "bad");
  banner(`Turn ${b.turn}`);
  selected = null;
  nextUnit();
  refreshAuto();
  preview();
}

function openTimeline() {
  if (!battle) return;
  if (battle.outcome) $("combatModal").hidden = true;
  $("timelinePanel").hidden = false;
  $("tlResults").hidden = !battle.outcome;
  renderTimeline(true);
}

function closeTimeline() {
  $("timelinePanel").hidden = true;
  if (battle?.outcome && !playing) results(battle.outcome);
}

const marksHtml = (m: RoundRecord["marks"]) => {
  if (!m) return "";
  const out: string[] = [];
  const mk = (cls: string, sym: string, title: string, n = 1) => out.push(`<span class="mk ${cls}" title="${escape(title)}">${sym.repeat(Math.min(n, 4))}</span>`);
  if (m.contact) mk("contact", "◉", "First contact");
  if (m.wounded.length) mk("wound", "●", `Hurt: ${m.wounded.join(", ")}`, m.wounded.length);
  if (m.killed.length) mk("dead", "✕", `Killed: ${m.killed.join(", ")}`, m.killed.length);
  if (m.aliensDown) mk("down", "▲", `${m.aliensDown} alien${m.aliensDown > 1 ? "s" : ""} down`, m.aliensDown);
  if (m.commanderDown) mk("boss", "★", "Their commander went down");
  if (m.panics) mk("panic", "!", `${m.panics} panicked`, m.panics);
  return out.join(" ") || `<span class="dim">quiet</span>`;
};

function renderTimeline(scroll = false) {
  const b = battle;
  if (!b || $("timelinePanel").hidden) return;
  $("tlNote").textContent = brutal ? "Brutal · No rewinds" : "Rewind window · " + REWIND_WINDOW + " rounds";
  $("rewindRules").textContent = brutal
    ? "Brutal mode: no rewinds. You can only take over from where the fight is now."
    : `Take command from the start of any of the last ${REWIND_WINDOW} rounds autoplay played. The dice are re-rolled, and the price grows with how far back that is from where the fight has got to, which is a round ahead of what you're watching. Rounds you played by hand (✋) can't be taken back.`;
  const ol = $("tlRounds");
  const atEnd = ol.parentElement!.scrollTop + ol.parentElement!.clientHeight >= ol.parentElement!.scrollHeight - 8;
  ol.replaceChildren();
  for (const r of timeline.rounds) {
    const p = timeline.price(b, r.round);
    const now = p.undone === 0;
    const li = document.createElement("li");
    li.tabIndex = 0;
    li.className = [r.marks && !r.auto ? "hand" : "", p.reason ? "out" : "", now ? "free" : ""].filter(Boolean).join(" ");
    const price = now
      ? auto
        ? "Take over now: play this round by hand"
        : "Being played now"
      : p.reason ?? `Play ${p.lockout} rounds by hand${p.morale ? ` · −${p.morale} morale` : ""}`;
    li.innerHTML = `<span class="rn">R${r.round}</span><span class="marks">${now && !r.marks ? `<span class="dim">…</span>` : marksHtml(r.marks)}</span><span class="price">${escape(price)}</span>`;
    const can = now ? !!auto && !b.outcome : !p.reason;
    if (can) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = now ? "Take over" : "Take command";
      if (now) btn.className = "go";
      btn.addEventListener("click", () => rewindTo(r.round));
      li.appendChild(btn);
    }
    const show = () => {
      for (const o of ol.children) o.classList.toggle("on", o === li);
      detail(r);
    };
    li.addEventListener("pointerenter", show);
    li.addEventListener("focus", show);
    ol.appendChild(li);
  }
  if (scroll || atEnd) ol.parentElement!.scrollTop = ol.parentElement!.scrollHeight;
}

/** Your people at the start of a round, next to how they are now. */
function detail(r: RoundRecord) {
  const b = battle!;
  const line = (u: Unit) => `<li>${escape(u.name)} <span class="${alive(u) ? "dim" : "bad"}">${alive(u) ? `${u.health}/${u.stats.health}${u.wounds ? ", bleeding" : ""}` : "killed"}</span></li>`;
  const down = (units: Unit[]) => units.filter((u) => u.side === "alien" && !conscious(u)).length;
  $("tlDetail").innerHTML = `<b>Start of round ${r.round}</b> <span class="dim">${down(r.start.units)} alien${down(r.start.units) === 1 ? "" : "s"} down</span>
    <ul>${r.start.units.filter((u) => u.side === "human").map(line).join("")}</ul>
    <b>${b.outcome ? "How it ended" : "Now"}</b> <span class="dim">${down(b.units)} alien${down(b.units) === 1 ? "" : "s"} down</span>
    <ul>${b.humans.map(line).join("")}</ul>`;
}

$("autoplay").addEventListener("click", startAutoplay);
$("doctrine").addEventListener("change", () => {
  if (auto) auto.doctrine = doctrine();
  try {
    localStorage.setItem(DOCTRINE_KEY, doctrine());
  } catch {
    // Not saved; fine.
  }
  refreshAuto();
});
$("brutal").addEventListener("change", () => {
  brutal = ($("brutal") as HTMLInputElement).checked;
  if (!timeline.autoRounds) timeline.brutal = brutal;
  try {
    localStorage.setItem(BRUTAL_KEY, brutal ? "1" : "0");
  } catch {
    // Not saved; fine.
  }
  refreshAuto();
});
$("autoSpeed").addEventListener("click", () => {
  speed = speed >= 4 ? 1 : speed * 2;
  refreshAuto();
});
$("takeOver").addEventListener("click", takeOver);
$("autoSkip").addEventListener("click", () => auto && skipToEnd());
$("showTimeline").addEventListener("click", openTimeline);
$("autoTimeline").addEventListener("click", openTimeline);
$("closeTimeline").addEventListener("click", closeTimeline);
$("tlResults").addEventListener("click", closeTimeline);

// ---------- Buttons and keys ----------
for (const btn of $("actions").querySelectorAll<HTMLButtonElement>("button[data-mode]")) {
  btn.addEventListener("click", () => !busy() && setMode(btn.dataset.mode as Mode));
}
$("kneel").addEventListener("click", () => {
  if (busy() || !selected) return;
  const events = battle!.kneel(selected.id);
  if (events.some(e => e.kind === "kneel" && e.kneeling)) {
    seenTips.add("cover");
    if (stepNow()) learn("cover");
  }
  act(events);
});
$("reload").addEventListener("click", () => !busy() && selected && act(battle!.reload(selected.id)));
$("nextUnit").addEventListener("click", () => !busy() && nextUnit());
function confirmDeparture(finalTurn: boolean, leave: () => void) {
  const b = battle!;
  const missing = b.humans.filter(u => alive(u) && !b.returnsHome(u)).map(u => escape(u.name));
  modal(finalTurn ? "Last turn · Bus leaving" : "Extract team?",
    `<p>${evacReadout(b)}</p><p>${missing.length ? "Left behind permanently · " + missing.join(", ") : "Every living rescuer is at pickup."}</p>
     <p>${finalTurn ? "Guided civilians have one last move." : "The convoy leaves immediately."} Anyone still en route will be unaccounted for.</p>`,
    [{ label: "Keep playing", go: true, run: () => {} }, { label: "Depart", run: leave }]);
}

$("endTurn").addEventListener("click", () => {
  if (busy()) return;
  const step = stepNow();
  if (step && step !== "end") {
    modal("End the guided turn?", "<p>The hunter will move. You can still use Field help next turn.</p>", [
      { label: "End turn", run: finishRound },
      { label: "Keep learning", go: true, run: refreshHud },
    ]);
    return;
  }
  if (battle!.turn === battle!.rescue?.departure) return confirmDeparture(true, finishRound);
  finishRound();
});
function finishRound() {
  if (stepNow()) {
    learn("end");
    toast("Your team is in your hands now. Field help stays available.");
  }
  mode = "move";
  const round = battle!.turn;
  act(battle!.endTurn());
  timeline.played(battle!, round, false);
  refreshAuto();
}
$("camLeft").addEventListener("click", () => cam.turn(-45));
$("camRight").addEventListener("click", () => cam.turn(45));
$("camIn").addEventListener("click", () => cam.zoomBy(1 / 1.25));
$("camOut").addEventListener("click", () => cam.zoomBy(1.25));
$("lvUp").addEventListener("click", () => showLevel(view.level + 1));
$("lvDown").addEventListener("click", () => showLevel(view.level - 1));

// Two presses to run, since there's no undo.
{
  const b = $("abandon");
  const label = b.textContent!;
  let timer = 0;
  b.addEventListener("click", () => {
    if (busy()) return;
    if (battle!.rescue?.departure) return confirmDeparture(false, () => act(battle!.abandon()));
    if (!timer) {
      b.textContent = b.textContent === "Extract relay" ? "Confirm extraction" : "Press again to flee";
      b.classList.add("bad");
      timer = window.setTimeout(() => {
        timer = 0;
        b.textContent = label;
        b.classList.remove("bad");
      }, 3000);
      return;
    }
    clearTimeout(timer);
    timer = 0;
    b.textContent = label;
    b.classList.remove("bad");
    act(battle!.abandon());
  });
}

// WASD pans while held, relative to the way the view faces.
const PAN_KEYS: Record<string, [keyof TacticalCamera["drive"], number]> = { w: ["forward", 1], s: ["forward", -1], a: ["right", -1], d: ["right", 1] };
const held = new Set<string>();
function steer() {
  cam.drive.forward = (held.has("w") ? 1 : 0) - (held.has("s") ? 1 : 0);
  cam.drive.right = (held.has("d") ? 1 : 0) - (held.has("a") ? 1 : 0);
}
window.addEventListener("keyup", (e) => {
  if (held.delete(e.key.toLowerCase())) steer();
});
window.addEventListener("blur", () => {
  held.clear();
  steer();
});

window.addEventListener("keydown", (e) => {
  if (root.hidden || helpOpen() || e.metaKey || e.ctrlKey || e.altKey || !$("combatModal").hidden) return;
  if (e.target === reserveMode && (e.key.startsWith("Arrow") || e.key === " " || e.key === "Enter")) return;
  const k = e.key.toLowerCase();
  if (k === "escape" && !$("skipCinema").hidden) {
    e.preventDefault();
    skipCinema();
    return;
  }
  if (PAN_KEYS[k]) {
    held.add(k);
    steer();
    e.preventDefault();
    return;
  }
  const modes: Record<string, Mode> = { "1": "snap", "2": "aimed", "3": "auto", b: "stun", h: "heal", f: "face" };
  if (modes[k]) !busy() && setMode(modes[k]);
  else if (k === "k") $("kneel").click();
  else if (k === "r") $("reload").click();
  else if (k === "n" || k === "tab") $("nextUnit").click();
  else if (k === "escape") !busy() && setMode("move");
  else if (k === "i") $("intel").click();
  else if (k === "g") $("combatGrid").click();
  else if (k === "c") cycleActionCam();
  else if (k === "q") cam.turn(-45);
  else if (k === "e") cam.turn(45);
  else if (k === "+" || k === "=") cam.zoomBy(1 / 1.2);
  else if (k === "-") cam.zoomBy(1.2);
  // Same keys as the base view, where "]" and Page Down go deeper.
  else if (k === "pageup" || k === "[") showLevel(view.level + 1);
  else if (k === "pagedown" || k === "]") showLevel(view.level - 1);
  else return;
  e.preventDefault();
});

// ---------- Loop ----------
function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? (2 * Math.atan(Math.tan((22 * Math.PI) / 180) * (h / w)) * 180) / Math.PI : 44;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);

/** Shows the combat screen with a fresh prologue battle and its briefing. */
export function openCombat(h: CombatHost): void {
  stopSound();
  savedActions.clear();
  seenTips.clear();
  activeTip = "reports";
  previousPanics = 0;
  advice = pendingAdvice = undefined;
  begun = false;
  lastMove = 0;
  lastStep = undefined;
  planned = null;
  coaching = h.training?.mode !== "independent";
  drawLesson();
  host = h;
  battle = h.prologue.battle;
  reportIndex = 0;
  reports.length = 0;
  for (const c of battle.rescue?.people ?? []) reports.push({ x: c.x, y: c.y, z: lvl(c) });
  faces = assignFaces(battle.humans);
  met.clear();
  view.aftermath.rewind(1);
  hideContact();
  root.hidden = false;
  resize();
  clearQueue();
  playing = false;
  wait = 0;
  auto = null;
  estimating++;
  settled = null;
  timeline = new Timeline(brutal);
  timeline.begin(battle);
  autoRand = mulberry32(h.prologue.seed ^ 0xa070);
  $("timelinePanel").hidden = true;
  // The first night is played by hand.
  $("autoBox").hidden = !h.prologue.mission;
  $("doctrine").hidden = !!battle.rescue?.departure;
  $("autoplay").textContent = battle.rescue?.departure ? "Autoplay rescue" : "Autoplay";
  $("autoplay").title = battle.rescue?.departure ? "Guide nearby civilians and withdraw early when threatened" : "Let your people fight in this style";
  refreshAuto();
  $("combatLog").replaceChildren();
  $("missionPlace").textContent = `${h.prologue.city.name} · ${DISTRICTS[battle.map.district].name} · ${h.prologue.light}, ${h.prologue.clock}`;
  const several = battle.aliens.length > 1;
  $("missionName").textContent = h.prologue.mission?.title.split(":")[0] ?? "Prologue";
  $("objectiveMain").textContent = several ? "Kill them, or stun them to take them alive." : "Kill the alien, or stun it with the baton to take it alive.";
  $("objectiveNote").textContent = several ? "Bring down the one giving orders and the rest come apart for a while." : "Taken alive, it's worth far more.";
  const kind = h.prologue.mission?.kind;
  if (kind === "evacuation") {
    $("objectiveMain").textContent = "Guide civilians to the bus. No kills needed.";
    $("objectiveNote").textContent = "Finish turn " + battle.rescue!.departure + " on turquoise tiles or extract early.";
  } else if (kind === "raid") {
    $("objectiveMain").textContent = "Disable the crested leader. Extract the relay.";
    $("objectiveNote").textContent = "Clear the squad for full salvage.";
  } else if (kind === "infestation") {
    $("objectiveMain").textContent = "Clear the infestation. Kill or stun the pack.";
  } else if (kind === "investigation") {
    $("objectiveNote").textContent = "Trace the scout's route through two neighbourhoods.";
  }
  $("turnNo").textContent = String(battle.turn);
  view.clearUnits();
  buildScene();
  for (const u of battle.units) view.addUnit(u, unitLook(u), unitShape(u));
  view.setLevel(0);
  view.showGrid(gridOn());
  cam.setHeight(0);
  view.sync(battle);
  refreshLevels();
  cam.bounds = battle.map.w / 2;
  cam.yaw = cam.targetYaw = 30;
  // Portrait screens get closer in, or the people are specks.
  cam.distance = cam.targetDistance = canvas.clientWidth < canvas.clientHeight ? 15 : 18;
  selected = null;
  nextUnit();
  if (selected) {
    const w = view.world(selected);
    cam.lookAt(w.x, w.z, true);
  }
  const many = battle.aliens.length > 1;
  log(h.prologue.mission ? (many ? "They've heard you. Find them before they find you." : "It's heard you. Find it before it finds you.") : "Stay quiet. It's out there.", "bad");
  brief(h.prologue);
}

export function closeCombat(): void {
  stopSound();
  root.hidden = true;
  clearQueue();
  hideContact();
  auto = null;
  estimating++;
  host = null;
  battle = null;
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  requestAnimationFrame(frame);
  if (root.hidden || helpOpen()) return;
  const rate = (auto ? speed : 1) * (slowTime > 0 ? .5 : 1);
  slowTime = Math.max(0,slowTime-dt*rate);
  if (sweep) advanceSweep(dt);
  else if (battle) {
    if (playing && cam.touched !== camTouch && !skipped) skipCinema();
    pump(dt*rate);
  }
  cam.update(dt);
  if (shakeTime > 0) {
    shakeTime = Math.max(0,shakeTime-dt);
    camera.position.x += .29*shakeTime*Math.sin(now*.082);
    camera.position.y += .21*shakeTime*Math.cos(now*.067);
  }
  view.update(dt, camera.position, rate, cam.focus);
  placeFloaters(dt*rate);
  renderer.render(scene, camera);
  updateLesson();
}
requestAnimationFrame(frame);
