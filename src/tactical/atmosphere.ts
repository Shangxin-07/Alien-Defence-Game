import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, MeshBasicMaterial, Points, PointsMaterial, SpriteMaterial, Texture } from "three";
import type { BiomeId } from "../geoscape/biomes";
import type { TacMap } from "./map";
import { mulberry32 } from "./random";

export function weather(biome: BiomeId, seed: number) {
  if (biome === "ice" || biome === "tundra") return "snow";
  if (biome === "desert" || biome === "savanna") return "dust";
  return biome === "jungle" || (seed >>> 0) % 3 !== 0 ? "rain" : "clear";
}

function positions(count: number) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
  return geometry;
}

/** Weather is local to the view. Its dice never advance the simulation. */
export class Atmosphere {
  readonly root = new Group();
  private readonly drops;
  private readonly smoke;
  private readonly loose;
  private readonly particles: { x: number; z: number; phase: number; speed: number }[] = [];
  private readonly plumes: { x: number; z: number; phase: number }[] = [];
  private readonly lamps: { halo: SpriteMaterial; pool: MeshBasicMaterial; offset: number }[] = [];
  private readonly rain: boolean;
  private time = 0;
  get elapsed() { return this.time; }
  readonly still = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(map: TacMap, biome: BiomeId, seed: number, texture: Texture) {
    const rand = mulberry32(seed ^ 0x9741);
    const kind = weather(biome, seed);
    this.rain = kind === "rain";
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const i = map.idx(x, y);
      if (map.building[i] !== -1 || map.ground[i] === "floor") continue;
      const wx = x - map.w / 2, wz = y - map.h / 2;
      const car = map.vehicle(i);
      if (map.look[i] === "wreck" && (!car || car[0] === i)) {
        const end = map.at(car?.[car.length - 1] ?? i);
        for (let j = 0; j < 9; j++) this.plumes.push({ x: wx + .5 + (end.x-x)/2, z: wz + .5 + (end.y-y)/2, phase: j / 9 });
      }
      if (this.still || rand() > (this.rain ? .63 : kind === "snow" ? .35 : .13)) continue;
      this.particles.push({ x: wx + .18 + rand() * .64, z: wz + .1 + rand() * .8, phase: rand(), speed: .8 + rand() * .4 });
    }
    const n = this.particles.length;
    this.drops = new LineSegments(positions(this.rain ? n * 2 : 0),
      new LineBasicMaterial({ color: 0xb5ddff, transparent: true, opacity: .22, depthWrite: false }));
    this.loose = new Points(positions(n), new PointsMaterial({
      color: kind === "snow" ? 0xd8ebff : 0xe9c89d, size: kind === "snow" ? .093 : .071,
      transparent: true, opacity: .53, depthWrite: false, map: texture,
    }));
    this.smoke = new Points(positions(this.plumes.length), new PointsMaterial({
      color: 0x9b9aa1, size: 1.7, transparent: true, opacity: .25, depthWrite: false, map: texture,
    }));
    for (const obj of [this.drops, this.loose, this.smoke]) {
      obj.frustumCulled = false;
      this.root.add(obj);
    }
    this.update(0);
  }

  lamp(halo: SpriteMaterial, pool: MeshBasicMaterial, offset: number) {
    this.lamps.push({ halo, pool, offset });
  }

  update(dt: number) {
    if (this.still && dt) return;
    this.time += dt;
    const t = this.time;
    for (const { halo, pool, offset } of this.lamps) {
      const dip = Math.max(0, Math.sin(t * 1.28 + offset) - .94) * 7;
      halo.opacity = .83 - dip;
      pool.opacity = .42 - dip * .63;
    }
    const drops = this.drops.geometry.attributes.position;
    const loose = this.loose.geometry.attributes.position;
    this.particles.forEach(({ x, z, phase, speed }, i) => {
      const a = (phase + t * speed * 1.76) % 1;
      if (this.rain) {
        const h = .07 + (1 - a) * 4;
        drops.setXYZ(i * 2, x + .26 * a, h, z);
        drops.setXYZ(i * 2 + 1, x + .26 * a - .026, h + .29, z - .014);
      }
      const drift = t * speed + phase * 13;
      const height = this.rain ? .07 + .32 * Math.abs(Math.sin(drift)) : .08 + 3 * (1 - (phase + t * speed * .18) % 1);
      loose.setXYZ(i, x + .28 * Math.sin(drift), height, z + .16 * Math.cos(drift * .63));
    });
    const mist = this.smoke.geometry.attributes.position;
    this.plumes.forEach(({ x, z, phase }, i) => {
      const a = (phase + t * .255) % 1;
      mist.setXYZ(i, x + a * .85 + .16 * Math.sin(i + t), .53 + 2.5 * a, z + .24 * Math.cos(i * 2 + t));
    });
    drops.needsUpdate = loose.needsUpdate = mist.needsUpdate = true;
  }

  dispose() {
    this.root.removeFromParent();
    for (const obj of [this.drops, this.loose, this.smoke]) {
      obj.geometry.dispose();
      obj.material.dispose();
    }
  }
}
