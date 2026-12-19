import { markStarted } from "./ui/startupGuard";
import "./styles.css";
import { helpOpen } from "./ui/help";
import { politicalPanel } from "./ui/politics";
import { politicalLayer } from "./geoscape/politicalLayer";
import { byCountry, countryAt, homeCountry } from "./geoscape/countries";
import { nationalRun, sponsors, SUPPORT } from "./campaign/politics";
import { destinationsFor, Plan } from "./campaign/opening";
import { renderCity } from "./ui/city";
import { CampaignStorage } from "./campaign/storage";
import { saveControls } from "./ui/saves";
import { Color, PerspectiveCamera, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { ROOMS } from "./base/rooms";
import { fitToWork } from "./campaign/staff";
import { shelterGuide } from "./ui/shelter";
import { shelterStage } from "./campaign/shelter";
import { closeBase, openBase, refreshLesson } from "./base/screen";
import { BaseRecord, Campaign, Completion, GRANT, GRANT_DAYS } from "./campaign/campaign";
import { BaseMarks } from "./geoscape/baseMarks";
import { BIOMES, BIOME_ORDER, biomeAt } from "./geoscape/biomes";
import { blocAt } from "./geoscape/blocs";
import { CITIES, City } from "./geoscape/cities";
import { GameClock, TIME_SPEEDS, formatClock } from "./geoscape/clock";
import { DEG, LatLon, formatLatLon, nmiToRadians, latLonToVector, lightingAt, subsolarPoint, sunElevation, vectorToLatLon } from "./geoscape/geo";
import { Globe } from "./geoscape/globe";
import { GlobeLabels } from "./geoscape/labels";
import { buildMapTextures } from "./geoscape/mapTextures";
import { OrbitView } from "./geoscape/orbitView";
import { $, addItem, choiceButton, escape, money, toast, token } from "./ui/dom";
import { FightHost, ambushDialog, playPrologue } from "./ui/fights";
import { Panel } from "./ui/panel";
import { allocationPanel } from "./ui/panels/allocation";
import { armouryPanel } from "./ui/panels/armoury";
import { recruitPanel } from "./ui/panels/recruit";
import { scavengePanel } from "./ui/panels/scavenge";
import { sightingsPanel } from "./ui/panels/sightings";
import { deskOptions } from "./campaign/firstWeek";
import { lessonAdvice, nextLesson, syncGuide } from "./campaign/guide";
import { guidePanel } from "./ui/panels/guide";
import { adviserPanel } from "./ui/panels/advisers";
import { staffPanel } from "./ui/panels/staff";
import { communityPanel } from "./ui/panels/community";
import { regionPanel } from "./ui/panels/region";
import { recoveryPanel } from "./ui/panels/recovery";
import { threatPanel } from "./ui/panels/threat";
import { trustPanel } from "./ui/panels/trust";
import { techPanel } from "./ui/panels/tech";
import { MATERIALS, SUPPLY_NAMES, SURVIVAL, Survival } from "./campaign/scavenge";

// The geoscape screen: the globe, the command panel and the clock. The panels it opens live in
// ui/panels/, the fights in ui/fights.ts, and the base and battle screens in base/screen.ts and
// tactical/screen.ts.

const storage = new CampaignStorage(() => localStorage);
let campaign = storage.load();
const saves = saveControls(storage, () => campaign);
const persist = saves.persist;

const screen = $("globeScreen");
const canvas = $("globe") as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(new Color(token("--void")));

const scene = new Scene();
const camera = new PerspectiveCamera(40, 1, 0.05, 100);
const maps = buildMapTextures(renderer, { ocean: token("--ocean"), coast: token("--coast"), grid: token("--grid") });
const globe = new Globe(scene, maps.day, maps.overlay, new Color(token("--amber")), new Color(token("--border")), new Color(token("--coast")));
const labels = new GlobeLabels($("globeLabels"));
const marks = new BaseMarks($("baseMarks"));
const view = new OrbitView(camera, canvas);
const clock = new GameClock(campaign.time, 5);

// ---------- Panels and fights ----------
const host: FightHost = {
  get campaign() {
    return campaign;
  },
  persist,
  refresh,
  toast: (text) => toast(text),
  get onGlobe() {
    return !screen.hidden;
  },
  leaveGlobe() {
    if (clock.rate > 5) setRate(5);
    screen.hidden = true;
    view.enabled = false;
  },
  returnToGlobe() {
    screen.hidden = false;
    view.enabled = !inCity();
    resize();
  },
  news: () => completed([]),
  closePanels: () => panels.forEach((p) => p.hide()),
  suggestSite(city: City) {
    picked = { kind: "site", ll: { lat: city.lat, lon: city.lon } };
    globe.placeMarker(city);
    view.flyTo(city.lat, city.lon);
  },
};

/** The panels opened from the command panel. To add one, see ui/panel.ts. */
const trust = new Panel(trustPanel(host));
const sightings = new Panel(sightingsPanel(host));
const tour = shelterGuide(() => campaign, persist, () => {
  host.closePanels();
  enterBase(campaign.bases[0]);
}, () => {
  if (activeBase) leaveBase(activeBase);
  $("openGuide").click();
  $("guideTraining").click();
});
const scavenging = new Panel(scavengePanel(host,tour.team));
$("openArmoury").addEventListener("click", () => { $("kitLesson").hidden = true; });
const community = new Panel(communityPanel(host));
const recovery = new Panel(recoveryPanel(host, area => {
  recovery.hide();
  community.show(area);
}));
$("openCommunity").addEventListener("click", () => trust.hide());
$("aidReports").onclick = () => {
  community.hide();
  trust.show();
};
const threats = new Panel(threatPanel(host, area => {
  threats.hide();
  scavenging.show("search", area);
  $("areaPicker").scrollIntoView({ block: "center" });
}, id => {
  threats.hide();
  sightings.show(id);
}, area => {
  threats.hide();
  recovery.show(area);
}));
const regional = new Panel(regionPanel(host, () => {
  regional.hide();
  const town = campaign.town!;
  surveying = true;
  picked = campaign.bases[1] ? { kind: "base", id: campaign.bases[1].id } : { kind: "site", ll: town };
  globe.hideMarker();
  refresh();
  resize();
  view.targetDistance = 1.65;
  view.flyTo(town.lat, town.lon);
}, () => {
  regional.hide();
  enterBase(campaign.bases[1]);
}));
const guide = new Panel(guidePanel(host, (target, call, scout, opened) => {
  guide.hide();
  if (target === "Build") return enterBase(campaign.bases[0]);
  if (inCity() && campaign.bases.length) {
    if (target === "Scavenge") return planTrip(scout ? "scout" : "supplies", opened);
    if (target === "Sightings" && !call && campaign.openCalls.length) return planTrip("respond", opened);
  }
  if (target === "Sightings") sightings.show(call);
  else if (target === "Scavenge") scavenging.show(scout ? "search" : campaign.places[0]?.id);
  else $("open" + target).click();
  opened();
}));
const staffWindow = new Panel(staffPanel(host));
const advisers = new Panel(adviserPanel(host, id => {
  advisers.hide();
  staffWindow.show();
  const row = $("staff-" + id);
  row.querySelector("details")!.open = true;
  row.scrollIntoView({ block: "center" });
}));
$("staffAdvisers").onclick = () => { staffWindow.hide(); advisers.show(); };
const panels = [recruitPanel, armouryPanel, allocationPanel, techPanel].map((make) => new Panel(make(host)));
panels.push(staffWindow, advisers, guide, scavenging, sightings, trust, threats, recovery, community, regional);
let surveying = false;
let political = false;
let layer: ReturnType<typeof politicalLayer> | undefined;
const blocOverlay = $("blocOverlay") as HTMLInputElement;
blocOverlay.onchange = () => screen.classList.toggle("withBlocs", blocOverlay.checked);
const politics = politicalPanel(host, land => {
  globe.placeMarker(land.site);
  view.flyTo(land.site.lat, land.site.lon);
}, () => {
  political = false;
  globe.hideMarker();
  refresh();
});
$("openPolitics").onclick = () => {
  if (!campaign.town) return;
  surveying = political = true;
  picked = null;
  if (clock.rate > 5) setRate(5);
  const target = nationalRun(campaign)?.call?.country ?? campaign.politics.survey?.id;
  politics.select(target ? byCountry.get(target)! : homeCountry(campaign.homeCity!));
  resize();
};
let activeBase: BaseRecord | undefined;
let order: { plan: Plan; choose(id: number): void } | undefined;
const inCity = () => !!campaign.homeCity && !surveying;
const geoButtons = document.querySelectorAll<HTMLButtonElement>(".lockedGeo");
for (const button of geoButtons) {
  button.addEventListener("click", () => {
    if (!campaign.sponsored) return toast("You are currently limited to this city.");
    surveying = true;
    const base = activeBase ?? campaign.bases[0];
    if (activeBase) leaveBase(activeBase);
    picked = { kind: "base", id: base.id };
    globe.hideMarker();
    refresh();
    resize();
    view.flyTo(base.lat, base.lon);
  });
}
$("backToCity").onclick = () => {
  surveying = false;
  refresh();
};

function showRecognition() {
  const contact = $("recognition");
  contact.hidden = !campaign.recognitionPending || screen.hidden || !campaign.bases.length || !!campaign.ambush;
  if (contact.hidden) return;
  host.closePanels();
  setRate(0);
  $("contactCity").textContent = campaign.homeCity!.name + " · The city government has contacted your resistance.";
  $("grantTerms").textContent = money(GRANT) + " received · " + money(GRANT) + " every " + GRANT_DAYS + " days";
  $("continueCity").focus();
}
function acknowledgeGrant() {
  campaign.recognitionPending = false;
  surveying = false;
  persist();
  refresh();
}
$("continueCity").onclick = acknowledgeGrant;
$("reviewSupplies").onclick = () => {
  acknowledgeGrant();
  scavenging.show();
};
const ambush = ambushDialog(host);

// ---------- Picking ----------
const survival = $("survival") as HTMLSelectElement;
for (const [key, preset] of Object.entries(SURVIVAL)) survival.add(new Option(preset.label, key));
function previewSurvival() {
  const s = SURVIVAL[survival.value as Survival];
  $("survivalHint").textContent = `${s.food} food · ${s.medicine} medicine · ${s.ammo} clip${s.ammo === 1 ? "" : "s"} before loadout · ${Math.round(s.search * 100)}% daily search chance per scout`;
}
survival.value = "hard";
survival.onchange = previewSurvival;
previewSurvival();
const origin = $("originCity") as HTMLSelectElement;
for (const city of [...CITIES].sort((a,b) => a.name.localeCompare(b.name))) {
  origin.add(new Option(city.name, city.name));
}
const choosingCity = () => !campaign.homeCity && !campaign.bases.length && !campaign.prologue;
origin.onchange = () => {
  const city = CITIES.find(c => c.name === origin.value);
  if (city) host.suggestSite(city);
  else {
    picked = null;
    globe.hideMarker();
  }
  refresh();
};
$("beginCity").onclick = () => {
  const city = CITIES.find(c => c.name === origin.value);
  if (!choosingCity() || !city) return;
  campaign.startCity(city, survival.value as Survival);
  const teaching = ($("teachOpening") as HTMLSelectElement).value;
  campaign.guide.opening.mode = teaching === "independent" || teaching === "advisory" ? teaching : "guided";
  picked = null;
  globe.hideMarker();
  persist();
  playPrologue(host);
};
const ray = new Raycaster();
const ndc = new Vector2();
function pick(e: PointerEvent): LatLon | null {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(globe.surface)[0];
  return hit ? vectorToLatLon(hit.point) : null;
}

function describe(ll: LatLon): { terrain: string; territory: string } {
  if (!maps.isLand(ll.lat, ll.lon)) {
    const waters = blocAt(ll.lat, ll.lon);
    return { terrain: "Ocean", territory: waters ? `${waters.name} waters` : "International waters" };
  }
  return { terrain: BIOMES[biomeAt(ll.lat, ll.lon)].name, territory: blocAt(ll.lat, ll.lon)?.name ?? "Unclaimed" };
}

// What's picked on the globe: a spot to survey, or one of our bases.
type Pick = { kind: "site"; ll: LatLon } | { kind: "base"; id: number } | null;
let picked: Pick = null;

/** A visible city within a finger's width of the pointer, so zoomed-out taps still hit it. */
const cityPos = new Vector3();
function cityNear(e: PointerEvent): LatLon | null {
  const r = canvas.getBoundingClientRect();
  const facing = camera.position.clone().normalize();
  let best: LatLon | null = null;
  let bestPx = 16;
  for (const c of CITIES) {
    if (c.tier === 2 && view.distance > 2.7) continue;
    latLonToVector(c.lat, c.lon, 1, cityPos);
    if (cityPos.dot(facing) < 1 / view.distance + 0.05) continue;
    cityPos.project(camera);
    const px = Math.hypot(((cityPos.x + 1) / 2) * r.width - (e.clientX - r.left), ((1 - cityPos.y) / 2) * r.height - (e.clientY - r.top));
    if (px < bestPx) [best, bestPx] = [{ lat: c.lat, lon: c.lon }, px];
  }
  return best;
}

view.onClick = (e) => {
  if (political) {
    const ll = pick(e);
    const country = ll && countryAt(ll);
    if (country) politics.select(country);
    return;
  }
  const ll = cityNear(e) ?? pick(e);
  if (!ll) return;
  picked = { kind: "site", ll };
  globe.placeMarker(ll);
  refresh();
};
marks.onPick = (id) => {
  if (id === -1 && campaign.town) {
    regional.show();
    return;
  }
  const b = campaign.bases.find((x) => x.id === id);
  if (!b) return;
  picked = { kind: "base", id };
  globe.hideMarker();
  view.flyTo(b.lat, b.lon);
  refresh();
};

canvas.addEventListener("pointermove", (e) => {
  const ll = pick(e);
  $("cursor").textContent = ll ? formatLatLon(ll) : "—";
  const info = ll ? describe(ll) : null;
  $("terrain").textContent = info?.terrain ?? "—";
  $("territory").textContent = info?.territory ?? "—";
});
canvas.addEventListener("pointerleave", () => {
  if (view.isDragging) return;
  for (const id of ["cursor", "terrain", "territory"]) $(id).textContent = "—";
});

// ---------- HUD ----------
$("zoomIn").addEventListener("click", () => view.zoomBy(1 / 1.35));
$("zoomOut").addEventListener("click", () => view.zoomBy(1.35));

const key = $("terrainKey");
for (const id of BIOME_ORDER) {
  const b = BIOMES[id];
  const li = document.createElement("li");
  li.innerHTML = `<i></i><span></span>`;
  (li.firstElementChild as HTMLElement).style.background = b.color;
  li.querySelector("span")!.textContent = b.name;
  li.title = b.tactical;
  key.appendChild(li);
}

const speedBox = $("speeds");
for (const { label, rate } of TIME_SPEEDS) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.setAttribute("aria-pressed", String(rate === clock.rate));
  b.addEventListener("click", () => {
    setRate(rate === 0 && clock.rate === 0 ? 5 : rate);
  });
  speedBox.appendChild(b);
}

const SPIN_KEY = "alien-defence.autoSpin";
const spinBox = $("autoSpin") as HTMLInputElement;
try {
  spinBox.checked = localStorage.getItem(SPIN_KEY) !== "off";
} catch {
  // Storage blocked: keep the default.
}
view.autoSpin = spinBox.checked;
spinBox.addEventListener("change", () => {
  view.autoSpin = spinBox.checked;
  try {
    localStorage.setItem(SPIN_KEY, spinBox.checked ? "on" : "off");
  } catch {
    // Storage blocked: the setting lasts this visit only.
  }
});

function setRate(rate: number) {
  clock.rate = rate;
  speedBox.children[0].textContent = rate === 0 ? "Resume 5s" : "Pause";
  [...speedBox.children].forEach((x, i) => x.setAttribute("aria-pressed", String(TIME_SPEEDS[i].rate === rate)));
}

// ---------- Command panel ----------
const dateText = () => formatClock(campaign.time).date;
const placeOf = (b: BaseRecord) => (b.city ? `${b.city}, covert` : `Remote, ${BIOMES[biomeAt(b.lat, b.lon)].name.toLowerCase()}`);

function baseSummary(b: BaseRecord): string {
  const { building, radar } = b.layout.stats();
  const cover = b.layout.cover();
  const parts = [placeOf(b)];
  if (campaign.bases.length > 1) parts.push(campaign.staff.filter(p => p.base === b.id).length + " staff");
  if (cover !== null) parts.push(`cover ${cover}%`);
  if (radar) parts.push(`radar ${radar} nmi`);
  if (building) parts.push(`${building} building`);
  return parts.join(" · ");
}

function refreshBases() {
  $("globeFunds").textContent = money(campaign.funds);
  $("localAid").hidden = !campaign.localAid;
  $("localAid").textContent = "Last response · " + campaign.localAid;
  const list = $("baseList");
  list.replaceChildren();
  for (const b of campaign.bases) {
    const btn = choiceButton(b.name, baseSummary(b));
    btn.title = `Open ${b.name}`;
    btn.addEventListener("click", () => enterBase(b));
    addItem(list, btn);
  }
  list.hidden = !campaign.bases.length;
  const pro = campaign.prologue;
  const spoils = $("spoils");
  spoils.hidden = !pro?.recovered.length;
  if (pro?.recovered.length) spoils.innerHTML = `<b>Recovered in ${escape(pro.city)}</b><span class="dim">${pro.recovered.map(escape).join(", ")}</span>`;
  const s = campaign.supplies;
  const days = campaign.foodDays;
  $("suppliesRow").hidden = !campaign.bases.length;
  const mats = MATERIALS.filter((m) => s[m]).map((m) => ` · ${s[m]} ${SUPPLY_NAMES[m].toLowerCase()}`).join("");
  $("globeSupplies").textContent = `${s.food} food (${days === Infinity ? "—" : `${days}d`}) · ${s.medicine} med · ${s.scrap} scrap · ${s.fuel} fuel · ${s.ammo} clips${mats}`;
  $("globeSupplies").className = days < 3 ? "bad" : "";
  $("grantStatus").hidden = !campaign.sponsored;
  $("grantStatus").textContent = "Government grant · " + money(GRANT + sponsors(campaign)*SUPPORT) + " in " + campaign.nextGrant + "d";
  if (campaign.homeCity && inCity()) {
    renderCity(campaign, campaign.homeCity, {
      found, enterBase, order, scavenge: (id, area) => scavenging.show(id, area), respond: id => sightings.show(id),
    });
    return;
  }
  const markers = campaign.bases.map((b) => ({ id: b.id, name: b.name, lat: b.lat, lon: b.lon, covert: b.site === "city" }));
  if (campaign.town && !campaign.bases[1]) markers.push({ ...campaign.town, id: -1, covert: false });
  marks.set(
    markers,
    picked?.kind === "base" ? picked.id : null,
  );
  globe.setRadar(campaign.radar().map((r) => ({ lat: r.lat, lon: r.lon, radius: nmiToRadians(r.nmi) })));
}

function refreshSurvey() {
  const box = $("survey");
  if (choosingCity()) {
    const city = picked?.kind === "site" ? campaign.survey(picked.ll, false).city : undefined;
    origin.value = city?.name ?? "";
    ($("beginCity") as HTMLButtonElement).disabled = !city;
    box.hidden = !picked;
    box.textContent = city ? city.name + " · " + formatLatLon(city) : "Choose a marked city to begin.";
    if (city) globe.placeMarker(city);
    $("globeHint").hidden = true;
    return;
  }
  box.hidden = !picked;
  $("globeHint").hidden = !!picked;
  if (!picked) return;
  if (picked.kind === "base") {
    const b = campaign.bases.find((x) => x.id === (picked as { id: number }).id)!;
    box.innerHTML = `<b>${escape(b.name)}</b><div class="dim">${escape(baseSummary(b))}</div>
      <div class="row"><span>Position</span><span>${formatLatLon(b)}</span></div>
      <div class="row"><span>Lighting</span><span>${lightText(b)}</span></div>
      <div class="actions"><button type="button" class="go" id="openBase">Open base</button></div>`;
    $("openBase").addEventListener("click", () => enterBase(b));
    return;
  }
  const ll = picked.ll;
  const s = campaign.survey(ll, maps.isLand(ll.lat, ll.lon));
  // Snap to the city a covert base would hide in.
  const at = s.city ?? ll;
  if (s.city) globe.placeMarker(at);
  const { terrain, territory } = describe(at);
  const kind = !s.site ? "None" : s.site === "city" ? `Covert, under ${s.city!.name}` : `Remote, ${terrain.toLowerCase()}`;
  box.innerHTML = `<b>${campaign.town && ll === campaign.town ? escape(campaign.town.name) + " · Relief site" : "Site survey"}</b>
    <div class="row"><span>Position</span><span>${formatLatLon(at)}</span></div>
    <div class="row"><span>Territory</span><span>${escape(territory)}</span></div>
    <div class="row"><span>Base</span><span>${escape(kind)}</span></div>
    ${s.site ? `<div class="row"><span>Cost</span><span>${s.cost ? money(s.cost) : "Free"}</span></div>` : ""}
    <div class="row"><span>Lighting</span><span>${lightText(at)}</span></div>
    <div class="actions">${s.reason ? `<span class="bad">${escape(s.reason)}</span>` : `<button type="button" class="go" id="foundBase">Found base here</button>`}</div>`;
  if (!s.reason) $("foundBase").addEventListener("click", () => found(ll));
}

function lightText(ll: LatLon): string {
  const light = lightingAt(ll, campaign.time);
  return light === "day" ? `Day, sun ${sunElevation(ll, campaign.time).toFixed(0)}° up` : light === "twilight" ? "Twilight" : "Night";
}

/** Redraws everything on the geoscape that follows the campaign: the command panel, the survey and any open panel. */
function refresh() {
  if (!surveying || !campaign.town) political = false;
  screen.classList.toggle("political", political);
  $("politics").hidden = !political;
  $("openPolitics").hidden = !campaign.town;
  if (political) {
    politics.draw();
    layer ??= politicalLayer();
    globe.setPolitical(layer(campaign.politics, campaign.day, politics.current().id));
  } else globe.setPolitical();
  const local = inCity();
  $("backToCity").hidden = !surveying;
  $("phaseLabel").textContent = campaign.sponsored ? "Reclamation  /  02" : "Local resistance  /  01";
  for (const button of geoButtons) button.setAttribute("aria-disabled", String(!campaign.sponsored));
  screen.classList.toggle("cityMode", local);
  screen.classList.toggle("founding", local && !campaign.bases.length);
  screen.classList.toggle("planning", local && !!order);
  screen.classList.toggle("choosingCity", choosingCity());
  $("origin").hidden = !choosingCity();
  $("replayPrologue").hidden = choosingCity();
  $("cityMap").hidden = !local;
  $("commandTitle").textContent = local ? "City command" : "Geoscape";
  $("commandScope").textContent = campaign.sponsored ? "Reclamation · " + campaign.homeCity!.name : local ? "Survival · " + SURVIVAL[campaign.survival].label : choosingCity() ? "Choose your starting city" : "Global defence network";
  view.enabled = !screen.hidden && !local;
  refreshBases();
  if (!local && !political) refreshSurvey();
  for (const p of panels) p.refresh();
  ambush.check();
  showRecognition();
  lastClock = "";
}

function found(ll: LatLon) {
  const first = !campaign.bases.length;
  const b = campaign.found(ll, maps.isLand(ll.lat, ll.lon));
  persist();
  picked = { kind: "base", id: b.id };
  globe.hideMarker();
  toast(`${b.name} founded${b.city ? ` under ${b.city}` : ""}`);
  if (first) setRate(5);
  refresh();
  if (first && campaign.homeCity) { enterBase(b); showDesk(); }
}

function completed(done: Completion[]) {
  // Research and other news from the day's work.
  if (campaign.news.length) {
    toast(campaign.news.splice(0).join(" · "));
    if (clock.rate > 300) setRate(5);
    refresh();
  }
  if (!done.length) return;
  const names = done.map(({ base, item }) => `${ROOMS[item.type].name} at ${base.name}`);
  toast(`Complete: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`);
  // Like the original, news from a base drops the clock back to a crawl so you notice it.
  if (clock.rate > 300) setRate(5);
}

// ---------- Base screen ----------
function enterBase(b: BaseRecord) {
  activeBase = b;
  $("operations").hidden = !campaign.homeCity;
  host.leaveGlobe();
  $("nav").textContent = campaign.homeCity ? "City" : "Geoscape";
  $("baseGeo").hidden = !campaign.homeCity;
  openBase({
    name: b.name,
    place: placeOf(b),
    layout: campaign.open(b),
    lesson: b === campaign.bases[0] ? tour.base : undefined,
    residents: () => campaign.staff.filter(p => p.base === b.id && !p.away).map(p => ({
      id: p.id, name: p.name,
      duty: !fitToWork(p) ? "recovery" : p.job === "construction" ? "building" :
        p.job === "research" && !campaign.research.active ? "standby" : p.job,
    })),
    date: dateText,
    foodDays: () => campaign.foodDays,
    wait: (days) => {
      const done = campaign.advanceDays(days, true);
      const call = campaign.callNotice;
      clock.time = campaign.time;
      campaign.open(b);
      persist();
      // A run in trouble pulls you out of the base to deal with it.
      if (call || campaign.ambush || campaign.recognitionPending) window.setTimeout(() => {
        if (call) setRate(0);
        leaveBase(b);
        completed([]);
      }, 0);
      return done.map(({ base, item }) => ({ base: base.name, item }));
    },
    save: () => {
      campaign.settle(b);
      syncGuide(campaign);
      persist();
    },
    leave: () => { surveying = false; leaveBase(b); },
  });
}

function leaveBase(b: BaseRecord) {
  desk.close();
  activeBase = undefined;
  campaign.settle(b);
  persist();
  closeBase();
  picked = { kind: "base", id: b.id };
  globe.hideMarker();
  host.returnToGlobe();
  refresh();
}

// Operations start at the shelter. Map selection never spends time or commits a team.
const desk = $("operationDesk") as HTMLDialogElement;
function showDesk() {
  if (!activeBase) return;
  $("deskBase").textContent = activeBase.name + " · " + campaign.homeCity?.name;
  syncGuide(campaign);
  const {calls, scout, staff, recovery} = deskOptions(campaign);
  const key = nextLesson(campaign);
  $("deskBrief").textContent = "We’re feeding " + campaign.mouths + " people with " +
    campaign.foodDays + " full day" + (campaign.foodDays === 1 ? "" : "s") + " of food. Time waits here. " +
    (calls ? "There’s a call on the radio." : campaign.day < 7 ? "The streets are quieter for now. Let’s stock up while we can." : "");
  $("deskNext").textContent = key ? lessonAdvice(campaign,key).title : "Review your field notes";
  $("deskCalls").hidden = !calls;
  $("deskCallsHint").textContent = calls + " open · Choose a report on the map";
  $("deskRecovery").hidden = !recovery;
  $("deskScout").hidden = !scout;
  $("deskStaff").hidden = !staff;
  desk.showModal();
  refreshLesson();
}
desk.addEventListener("close",refreshLesson);
$("operations").onclick = showDesk;
$("deskBuild").onclick = $("closeDesk").onclick = () => desk.close();

function planTrip(plan: Plan, opened?: () => void) {
  const from = activeBase;
  if (from) { surveying = false; leaveBase(from); }
  const choices = destinationsFor(campaign, plan);
  if (!choices.length) {
    if (plan === "respond") sightings.show();
    else {
      scavenging.show("search");
      toast("Known sites are empty. Scout for new supplies.");
    }
    opened?.();
    return;
  }
  order = { plan, choose(id) {
    order = undefined;
    refresh();
    if (plan === "respond") sightings.show(id);
    else if (plan === "recovery") recovery.show(id);
    else if (plan === "scout") scavenging.show("search", id);
    else scavenging.show(id);
    opened?.();
    if (plan === "scout" || plan === "supplies") {
      const target = plan === "scout" ? $("areaPicker") : $("siteList").querySelector('[aria-pressed="true"]') ?? $("siteList");
      if ($("teamLesson").hidden) target.scrollIntoView({block:"center"});
      else $("teamLesson").scrollIntoView({block:"start"});
    }
  }};
  $("cancelOrder").onclick = () => {
    order = undefined;
    refresh();
    if (from) { enterBase(from); showDesk(); }
    else if (opened) { guide.show(); $("guideTraining").click(); }
    else sightings.show();
  };
  refresh();
}
$("deskSupplies").onclick = () => planTrip("supplies");
$("deskScout").onclick = () => planTrip("scout");
$("deskCalls").onclick = () => planTrip("respond");
$("deskRecovery").onclick = () => planTrip("recovery");
for (const target of ["Staff","Armoury","Guide"]) {
  $("desk" + target).onclick = () => {
    if (!activeBase) return;
    surveying = false;
    const checkKit = target === "Armoury" && shelterStage(campaign) === "kit";
    leaveBase(activeBase);
    $("open" + target).click();
    if (checkKit) {
      tour.kit();
      $("kitLesson").scrollIntoView({block:"nearest"});
    }
    if (target === "Guide") $("guideTraining").click();
  };
}
$("waitCall").onclick = () => {
  if (campaign.openCalls.length || !campaign.bases.length) return;
  sightings.hide();
  setRate(0);
  const finished = campaign.advanceDays(1, true);
  clock.time = campaign.time;
  persist();
  completed(finished);
  refresh();
  updateHud();
  if (campaign.ambush || campaign.recognitionPending) return;
  if (campaign.openCalls.length && inCity()) planTrip("respond");
  else sightings.show();
};

// ---------- Prologue and new campaigns ----------
$("replayPrologue").addEventListener("click", () => playPrologue(host));

// Two presses to scrap the campaign, since there's no undo.
{
  const b = $("newCampaign");
  const label = b.textContent!;
  let timer = 0;
  b.addEventListener("click", () => {
    if (!timer) {
      b.textContent = "Press again to scrap everything";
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
    surveying = false;
    campaign = new Campaign();
    survival.value = "hard";
    previewSurvival();
    clock.time = campaign.time;
    picked = null;
    globe.hideMarker();
    persist();
    refresh();
    resize();
  });
}

// ---------- Clock ----------
let lastClock = "";
let lastDay = campaign.day;
function updateHud() {
  const { time, date } = formatClock(clock.time);
  if (time === lastClock) return;
  lastClock = time;
  $("clock").textContent = time;
  $("date").textContent = date;
  // The survey panel shows lighting and building counts, so it follows the clock, but not every frame.
  if (campaign.day !== lastDay) {
    lastDay = campaign.day;
    persist();
    refresh();
  }
}
window.addEventListener("pagehide", persist);

// ---------- Loop ----------
function resize() {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // On portrait screens, hold the horizontal field of view so the whole globe fits.
  camera.fov = w < h ? (2 * Math.atan(Math.tan(20 * DEG) * (h / w))) / DEG : 40;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();
refresh();
if (campaign.bases.length) {
  const b = campaign.bases[0];
  view.lat = b.lat;
  view.lon = b.lon;
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  requestAnimationFrame(frame);
  if (helpOpen()) return;
  if (screen.hidden || order || (!$("teamLesson").hidden && scavenging.isOpen) || (!$("kitLesson").hidden && !$("armouryModal").hidden) || !$("recognition").hidden || saves.open || sightings.isOpen || trust.isOpen || threats.isOpen || recovery.isOpen || community.isOpen || regional.isOpen || advisers.isOpen || guide.isOpen) {
    if (clock.rate > 5) setRate(5);
    return;
  }
  // Nothing happens in the world until the first base is up.
  // A run in a fight holds the clock until the player deals with it.
  if (campaign.bases.length && !campaign.ambush && clock.rate) {
    clock.tick(dt);
    const day = campaign.day;
    const waiting = campaign.openCalls[0]?.id;
    const count = campaign.calls.length;
    const done = campaign.advanceTo(clock.time, true);
    clock.time = campaign.time;
    if (campaign.callNotice) {
      if (political) { political = false; globe.hideMarker(); refresh(); }
      setRate(0);
      persist();
    }
    completed(done);
    if (day !== campaign.day || campaign.calls.length !== count || campaign.openCalls[0]?.id !== waiting) {
      guide.refresh();
      sightings.refresh();
      if (campaign.homeCity) refreshBases();
    }
    if (campaign.ambush) {
      clock.time = campaign.time;
      ambush.check();
    }
  }
  if (inCity()) return updateHud();
  view.update(dt, now);
  globe.setSun(subsolarPoint(clock.time));
  globe.setBorderOpacity(political ? Number(blocOverlay.checked) : 0.85 * Math.min(1, Math.max(0, (3.3 - view.distance) / 0.8)));
  globe.update(now, view.distance);
  const { clientWidth, clientHeight } = canvas;
  labels.update(camera, view.distance, clientWidth, clientHeight);
  marks.update(camera, view.distance, clientWidth, clientHeight);
  updateHud();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// Reloading during the opening battle keeps the confirmed city.
if (campaign.homeCity && !campaign.bases.length && !campaign.prologue) playPrologue(host);

// Startup finished; from here on errors no longer replace the screen with a startup message.
markStarted();
