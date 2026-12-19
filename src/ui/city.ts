import { recoveryVisible } from "../campaign/firstWeek";
import { foodSite, shelterStage } from "../campaign/shelter";
import { destinationsFor, Plan, plans, shelterStory } from "../campaign/opening";
import { briefFor } from "../missions";
import type { Campaign, BaseRecord } from "../campaign/campaign";
import { AREAS, areaOf } from "../campaign/threat";
import { describeSupplies } from "../campaign/scavenge";
import type { City } from "../geoscape/cities";
import { $, escape } from "./dom";
import "./city.css";

interface CityActions {
  found(city: City): void;
  order?: { plan: Plan; choose(id: number): void };
  enterBase(base: BaseRecord): void;
  scavenge(id: number | "search", area?: number): void;
  respond(id: number): void;
}

// A street schematic. Its decoration never advances the campaign's random stream.
function streets(name: string) {
  const canvas = $("streets") as HTMLCanvasElement;
  if (canvas.dataset.city === name) return;
  const ctx = canvas.getContext("2d")!;
  let seed = 1;
  for (const ch of name) seed = Math.imul(seed, 31) + ch.charCodeAt(0);
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  ctx.fillStyle = "#253d48";
  ctx.fillRect(0, 0, 1600, 1100);
  ctx.save();
  ctx.translate(800, 550);
  ctx.rotate(-0.25 + random() * 0.45);
  for (let x = -1100; x < 1100; x += 110) {
    for (let y = -900; y < 900; y += 75) {
      const park = random() < 0.08;
      ctx.fillStyle = park ? "#21423b" : "#101f2c";
      ctx.fillRect(x, y, 104, 69);
      if (park) {
        for (let i = 0; i < 40; i++) {
          ctx.fillStyle = random() < .5 ? "#2c5045" : "#193930";
          ctx.beginPath();
          ctx.arc(x + 6 + random()*92, y + 6 + random()*57, 5, 0, Math.PI*2);
          ctx.fill();
        }
        continue;
      }
      const cols = random() > .35 ? 4 : 2;
      for (let i = 0; i < cols; i++) for (const row of [0, 1]) {
        if (random() < .12) continue;
        const left = x + 4 + i*100/cols, top = y + 5 + row*32;
        const w = 100/cols - 5, h = 14 + random()*13;
        ctx.fillStyle = "#081824";
        ctx.fillRect(left + 4, top + 4, w, h);
        ctx.fillStyle = random() < .5 ? "#243949" : "#314a58";
        ctx.fillRect(left, top, w, h);
        ctx.fillStyle = random() < .06 ? "#c29555" : "#48616a";
        ctx.fillRect(left, top, w, 2);
      }
    }
  }
  ctx.restore();
  function route(path: string, layers: [number, string][]) {
    const line = new Path2D(path);
    for (const [width, colour] of layers) {
      ctx.lineWidth = width;
      ctx.strokeStyle = colour;
      ctx.stroke(line);
    }
  }
  route("M-40 360 C500 150 560 1050 1110 630 S1420 410 1650 510",
    [[100,"#112430"],[87,"#386373"],[82,"#0a2c40"],[67,"#092336"]]);
  const road: [number,string][] = [[24,"#101e26"],[18,"#50616a"],[13,"#233844"],[2,"#657370"]];
  route("M-10 900 L470 490 Q540 430 640 430 L1110 430 Q1220 430 1260 330 L1420 -30", road);
  route("M380 -20 L380 300 Q380 390 460 470 L1170 1150", road);
  route("M1150 -10 L1150 840 Q1150 915 1220 955 L1520 1130", road);
  canvas.dataset.city = name;
}

export function renderCity(c: Campaign, city: City, actions: CityActions) {
  streets(city.name);
  $("cityName").textContent = city.name;
  const pins = $("cityPins");
  pins.replaceChildren();
  function pin(slot: number, style: string, label: string, name: string, run: () => void) {
    const b = document.createElement("button");
    b.className = "cityPin " + style;
    b.style.gridArea = `${1 + Math.floor(slot / 3)} / ${1 + slot % 3}`;
    b.innerHTML = `<small>${escape(label)}</small>${escape(name)}`;
    b.onclick = run;
    pins.append(b);
    return b;
  }
  const base = c.bases[0];
  $("shelterGoal").hidden = !!base;
  $("mapOrder").hidden = !actions.order;
  if (!base) {
    $("shelterStory").textContent = shelterStory(c.prologue);
    $("claimShelter").onclick = () => actions.found(city);
    $("cityStatus").textContent = "Free to establish · Clock paused until founded";
    return;
  }
  const slots = [0, 2, 3, 5, 6, 8];
  const order = actions.order;
  if (order) {
    const choices = destinationsFor(c, order.plan);
    const recommended = order.plan === "supplies" && shelterStage(c) === "supplies" ? foodSite(c) : undefined;
    $("orderTitle").textContent = plans[order.plan][0];
    $("orderHelp").textContent = plans[order.plan][1] + " Clock paused.";
    if (recommended) $("orderHelp").textContent = recommended.stock.food ? "The marked site has the most food. Pick any site to review the risk." : "Pick a stocked site to review the risk.";
    AREAS.forEach((name,i) => {
      const group = choices.filter(choice => choice.area === i);
      if (!group.length) return;
      const stack = document.createElement("div");
      stack.className = "orderSites";
      stack.style.gridArea = (1 + Math.floor(slots[i]/3)) + " / " + (1 + slots[i]%3);
      for (const choice of group) {
        const b = pin(slots[i], order.plan === "respond" ? "urgent" : "supply", name, choice.label, () => order.choose(choice.id));
        if (choice.id === recommended?.id) b.classList.add("tourFocus");
        const detail = document.createElement("span");
        detail.className = "risk";
        detail.textContent = choice.detail;
        b.append(detail);
        stack.append(b);
      }
      pins.append(stack);
    });
    return;
  }
  const guided = shelterStage(c);
  pin(4, "home", guided ? "Resume shelter guide" : "Open base", base.name, () => actions.enterBase(base)).classList.toggle("tourFocus",!!guided);
  AREAS.forEach((name, i) => {
    const place = c.places.find(p => areaOf(p) === i);
    const estimate = c.assessment(i);
    const b = pin(slots[i], "supply " + estimate.tone, name, place?.name ?? "Scout area", () => {
      if (place) actions.scavenge(place.id);
      else actions.scavenge("search", i);
    });
    const tag = document.createElement("span");
    tag.className = "risk";
    tag.textContent = (estimate.stale && estimate.age < 10 ? "Stale · " : "") + estimate.label;
    b.append(tag);
    const service = c.recovery[i];
    if (service.open) {
      const light = document.createElement("i");
      light.className = "serviceLight" + (service.warning ? " warning" : "");
      light.title = service.warning ? "Service at risk" : "Service open";
      b.append(light);
    }
    b.title = place ? "Scavenge · " + describeSupplies(place.stock) : "Search for new sites";
  });
  pin(7, "search", "Scout", "Find new sites", () => actions.scavenge("search"));
  const [call] = c.openCalls;
  if (call) pin(1, "urgent", AREAS[areaOf(call)] + " · " + briefFor(call).name, call.place, () => actions.respond(call.id));
  $("cityStatus").textContent = `${c.places.length} sites · ${c.openCalls.length} open calls` +
    (recoveryVisible(c) ? ` · ${c.openServices}/${AREAS.length} services open` : "");
}
