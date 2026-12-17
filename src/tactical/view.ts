import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  DataTexture,
  LinearFilter,
  Sprite,
  SpriteMaterial,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  SpotLight,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector3,
} from "three";
import { Aftermath } from "./aftermath";
import { Atmosphere, weather } from "./atmosphere";
import type { BiomeId } from "../geoscape/biomes";
import { Debris } from "./debris";
import { materialAt } from "./terrain";
import { Motion } from "./motion";
import { DISTRICTS } from "./district";
import { soldierHead, bystander, clinicSign, doorway, wallPanel, figure, furniture, furnitureAt, streetDetail, storefront, streetProp } from "./models";
import { Battle, BattleEvent, Unit, conscious } from "./battle";
import { CityStyle } from "./cityMap";
import { CoverLook, Point, TacMap, facingTo, lvl } from "./map";
import { Daylight, HUMAN_FOV } from "./rules";

/** Sky and sun for each light: hemisphere sky and ground colours, the main light, and where it shines from. */
const SKY: Record<Daylight, { sky: number; ground: number; ambient: number; sun: number; strength: number; from: [number, number, number]; clear: string }> = {
  night: { sky: 0x9bc8ff, ground: 0x657697, ambient: 1.85, sun: 0xabc7ff, strength: 1.65, from: [-6, 12, 4], clear: "" },
  dusk: { sky: 0xb88a86, ground: 0x2a1c16, ambient: 1.35, sun: 0xff9a5c, strength: 1.9, from: [-14, 5, 3], clear: "#2a1c24" },
  dawn: { sky: 0xa6b2d6, ground: 0x2a2420, ambient: 1.4, sun: 0xffc49a, strength: 1.8, from: [14, 5, -3], clear: "#28283a" },
  day: { sky: 0xe4edf7, ground: 0x6a5a44, ambient: 2.1, sun: 0xfff3de, strength: 2.6, from: [7, 14, 5], clear: "#6f8595" },
};

/** Fog: never seen, seen before, in view now. */
const FOG = [0.135, 0.48, 1];
/** By day what you can't see is still plainly there, just not up to date. */
const DAY_FOG = [0.3, 0.6, 1];
/** Shared soft falloff for streetlight halos, pools and contact shadows. */
function radialTexture() {
  const pixels = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 4096; i++) {
    const r = Math.hypot((i % 64) - 31.5, Math.floor(i / 64) - 31.5) / 32;
    pixels.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - r) ** 2)], i * 4);
  }
  const texture = new DataTexture(pixels, 64, 64);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
const falloff = radialTexture();

// A 1.4-unit standing figure represents about 1.75 m.
const WALL_H = 2.02;
/** Height of a storey in the world: walls plus the floor slab. */
export const LEVEL_Y = WALL_H + .1;

const COVER: Record<CoverLook, { h: number; s: number; color: string }> = {
  car: { h: 0.7, s: 0.9, color: "#6a7584" },
  crate: { h: 0.75, s: 0.8, color: "#8a6a40" },
  bin: { h: 0.65, s: 0.6, color: "#3f5a46" },
  planter: { h: 0.45, s: 0.85, color: "#5c5348" },
  bench: { h: 0.4, s: 0.85, color: "#6b5236" },
  barrier: { h: 0.55, s: 0.95, color: "#b34a3a" },
  wreck: { h: 0.6, s: 0.9, color: "#2b2622" },
  parapet: { h: 0.4, s: 1, color: "#77736a" },
};
const CAR_PAINT = ["#7a2e2a", "#2f4f7a", "#9a9a92", "#2a2a2c", "#4f6a3a", "#b08a3a"];

/** Draws the battlefield, the units and the effects. Knows nothing about the rules. */
export class TacticalView {
  readonly root = new Group();
  private map!: TacMap;
  /** Floor tiles and what stands on them, one group per level, so upper levels can be lifted off. */
  private levels: Group[] = [];
  private things: { mesh: InstancedMesh; tiles: number[]; base: Color[] }[] = [];
  /** The level being looked at: everything above it is hidden. */
  private viewZ = 0;
  private readonly wallTiles = new Map<number, { mesh: InstancedMesh; index: number; full: Matrix4 }[]>();
  private lowered = new Set<number>();
  private readonly units = new Map<number, { g: Group; motion: Motion; target: Vector3; from: Vector3; t: number; z: number; shown: boolean }>();

  private readonly selRing: Mesh;
  private readonly arc = new Mesh(
    new RingGeometry(.52, .88, 32, 1, (90 - HUMAN_FOV) * Math.PI / 180, HUMAN_FOV * Math.PI / 90).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0xffc75b, transparent: true, opacity: .57, depthWrite: false }),
  );
  /** Where each alien was last seen, while it's out of sight. */
  private readonly civilians: { g: Group; motion: Motion; from: Vector3; target: Vector3; p: Point; t: number; shown: boolean }[] = [];
  private reportTime = 0;
  private readonly report = new Mesh(new RingGeometry(.46,.53,4).rotateX(-Math.PI/2), new MeshBasicMaterial({
    color: 0xffca63, transparent: true, depthTest: false, depthWrite: false,
  }));
  private readonly pickup = new Mesh(new RingGeometry(.55,.62,4).rotateX(-Math.PI/2), new MeshBasicMaterial({ color: 0x68f9e6 }));
  private readonly ghosts = new Map<number, Mesh>();
  private readonly destination: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly marks: InstancedMesh;
  private readonly grid = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0xb6ddef, transparent: true, opacity: .22, depthWrite: false }));
  private readonly sight = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0xffdf84, transparent: true, opacity: .9, depthWrite: false }));
  private readonly cover = new InstancedMesh(new BoxGeometry(.62, .06, .085), new MeshBasicMaterial({ color: 0x72ffda }), 4);
  private readonly reachMesh: InstancedMesh;
  private readonly debris: Debris[] = [];
  private readonly fx: { obj: Object3D; life: number; max: number }[] = [];
  private readonly tmp = new Matrix4();
  private readonly col = new Color();
  private readonly lights: Group = new Group();
  private readonly sky = new HemisphereLight(0x8fa6c8, 0x1a1712, 1.1);
  /** The moon at night, the sun by day. */
  private readonly sun = new DirectionalLight(0xb8c8ff, 1.1);
  private readonly impact = new PointLight(0xffbc6c, 0, 4);
  private readonly street = new SpotLight(0xffc581, 0, 5, 1.02, .7);
  private readonly signals: Sprite[] = [];
  private readonly lampCorners: Vector3[] = [];
  private readonly posts: { pos: Vector3; bulb: SpriteMaterial }[] = [];
  private readonly beacons: { tile: number; glow: Sprite }[] = [];
  private fogLevels = FOG;
  /** What the scene was last built with, to build it again when something is knocked down. */
  private air?: Atmosphere;
  private built: { seed: number; biome: BiomeId; style: CityStyle; lamps: Point[]; light: Daylight } | null = null;

  readonly aftermath = new Aftermath(p => this.world(p), falloff);
  private visibility?: Uint8Array;

  constructor(scene: Scene) {
    this.root.add(this.aftermath.root);
    scene.add(this.root);
    scene.add(this.sky);
    this.sun.position.set(-6, 12, 4);
    this.sun.castShadow = this.street.castShadow = true;
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.normalBias = .035;
    this.street.shadow.normalBias = .025;
    scene.add(this.sun, this.street, this.street.target, this.impact);

    this.selRing = new Mesh(new RingGeometry(0.397, 0.468, 48), new MeshBasicMaterial({ color: 0xffbe43 }));
    this.selRing.rotation.x = -Math.PI / 2;
    this.selRing.position.y = 0.07;
    this.selRing.visible = false;
    this.arc.visible = false;
    this.pickup.visible = false;
    this.report.visible = false;
    this.report.renderOrder = 6;
    this.root.add(this.selRing, this.arc, this.pickup, this.report);

    const sq = new CircleGeometry(.112, 16);
    sq.rotateX(-Math.PI / 2);
    this.marks = new InstancedMesh(sq, new MeshBasicMaterial({ color: 0xffffff }), 80);
    // Both overlays start empty and move around the map. Their initial bounding
    // spheres would otherwise cull the new instances after a camera move.
    this.marks.frustumCulled = false;
    this.marks.count = 0;
    this.destination = new Mesh(new RingGeometry(.258, .325, 32), new MeshBasicMaterial());
    this.destination.rotation.x = -Math.PI / 2;
    this.destination.visible = false;
    this.root.add(this.destination);
    this.marks.position.y = 0.075;
    this.root.add(this.marks);

    const cell = new PlaneGeometry(0.965, 0.965);
    cell.rotateX(-Math.PI / 2);
    this.reachMesh = new InstancedMesh(cell, new MeshBasicMaterial({ color: 0x67dacf, transparent: true, opacity: 0.085, depthWrite: false }), 2000);
    this.reachMesh.frustumCulled = false;
    this.reachMesh.count = 0;
    this.reachMesh.position.y = 0.065;
    this.cover.count = 0;
    this.cover.frustumCulled = false;
    this.grid.visible = this.sight.visible = false;
    this.root.add(this.reachMesh, this.grid, this.sight, this.cover);
    this.root.add(this.lights);
  }

  /** World position of a tile's centre, `y` above the floor of its level. */
  world(p: Point, y = 0, out = new Vector3()): Vector3 {
    return out.set(p.x - this.map.w / 2 + 0.5, y + lvl(p) * LEVEL_Y, p.y - this.map.h / 2 + 0.5);
  }

  /** The tile under a point on the level being looked at. */
  tileAt(x: number, z: number): Point | null {
    const p = { x: Math.floor(x + this.map.w / 2), y: Math.floor(z + this.map.h / 2), z: this.viewZ };
    return this.map.inside(p.x, p.y, p.z) ? p : null;
  }

  /** The level being looked at. */
  get level(): number {
    return this.viewZ;
  }

  /** Looks at one level: it and everything below show, everything above is lifted off. */
  setLevel(z: number): void {
    if (!this.map) return;
    this.viewZ = Math.max(this.map.bottom, Math.min(this.map.top, z));
    if (this.grid.visible) this.showGrid(true);
    if (this.civilians.length) this.pickup.visible = this.inSight(this.pickup.position, 0);
    for (const c of this.civilians) c.g.visible = c.shown && this.inSight(c.target, lvl(c.p));
    if (this.visibility) this.aftermath.visibility(this.map, this.visibility, this.viewZ);
    this.levels.forEach((g, k) => (g.visible = k + this.map.bottom <= this.viewZ));
    for (const v of this.units.values()) v.g.visible = v.shown && this.inSight(v.g.position, v.z);
  }

  /**
   * Builds the static scenery in the fight's light. Call once per battle.
   * Returns the colour to clear the screen to, or "" for the usual night void.
   */
  build(map: TacMap, style: CityStyle, lamps: Point[], light: Daylight = "night", biome: BiomeId = "temperate", seed = 0): string {
    // The view keeps its own copy, so it shows walls coming down as each shot plays out, not all at
    // once when the rules have already moved on.
    if (map !== this.map) {
      this.impact.intensity = 0;
      for (const burst of this.debris.splice(0)) burst.dispose();
    }
    this.map = map.clone();
    map = this.map;
    this.built = { style, lamps, light, biome, seed };
    const airTime = this.air?.elapsed ?? 0;
    this.air?.dispose();
    this.air = new Atmosphere(map, biome, seed, falloff);
    this.air.update(airTime);
    const sky = SKY[light];
    this.sky.color.set(sky.sky);
    this.sky.groundColor.set(sky.ground);
    this.sky.intensity = sky.ambient;
    this.sun.color.set(sky.sun);
    this.sun.intensity = sky.strength;
    const radius = Math.ceil(Math.hypot(map.w, map.h) / 2) + 4;
    this.sun.position.set(...sky.from).setLength(radius * 2);
    const lens = this.sun.shadow.camera;
    Object.assign(lens, { left: -radius, right: radius, top: radius, bottom: -radius, far: radius * 4 });
    lens.updateProjectionMatrix();
    this.signals.length = 0;
    this.lampCorners.length = this.posts.length = this.beacons.length = 0;
    this.street.intensity = 0;
    // By day the street lights are off and nobody has a lamp on.
    const dark = light !== "day";
    this.fogLevels = dark ? FOG : DAY_FOG;
    // Rebuilt every time a wall falls, so free what the last build made.
    const free = (o: Object3D) => {
      if (o instanceof Sprite) o.material.dispose();
      if (o instanceof InstancedMesh) o.dispose();
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as MeshBasicMaterial).dispose();
      }
    };
    for (const g of this.levels) {
      this.root.remove(g);
      g.traverse(free);
    }
    this.wallTiles.clear();
    this.lowered.clear();
    this.levels = [];
    this.things = [];
    // The street level already disposed the attached lamps.
    this.lights.clear();

    const district = DISTRICTS[map.district];
    const masonry = new Color(style.wall).lerp(new Color(district.wall), .67);
    const n = map.plane * map.levels;
    const ground: Record<string, Color> = {
      road: new Color(style.road),
      pavement: new Color(style.pavement),
      verge: new Color(style.verge),
      floor: new Color(style.floor).lerp(new Color(district.floor), .49),
      rubble: new Color(style.road).lerp(new Color("#5a4a3a"), 0.5),
      yard: new Color(style.road).lerp(new Color(style.pavement), 0.5),
      roof: new Color(style.wall).lerp(new Color("#3a3a3a"), 0.55),
      earth: new Color("#1b1814"),
    };
    const pos = new Vector3();

    // Everything on a tile, grouped by level and shape. The floor tiles are a shape like any other.
    const groups = new Map<string, { geo: BufferGeometry; tiles: number[]; colors: Color[]; y: number; z: number }>();
    const add = (key: string, geo: () => BufferGeometry, y: number, i: number, color: Color) => {
      const z = Math.floor(i / map.plane) + map.bottom;
      let g = groups.get(`${z}:${key}`);
      if (!g) groups.set(`${z}:${key}`, (g = { geo: geo(), tiles: [], colors: [], y, z }));
      g.tiles.push(i);
      g.colors.push(color);
    };
    const tile = new BoxGeometry(1, 0.1, 1);
    const markings = new Color("#c9c5a6");
    const mid = map.w / 2;
    const adjacentWall = (x: number, y: number, z: number) =>
      map.inside(x, y, z) && map.thing[map.idx(x, y, z)] === "wall";
    const damaged = new Set<number>();
    map.ground.forEach((g, i) => {
      if (map.building[i] >= 0 && (g === "rubble" || map.thing[i] === "frame")) damaged.add(map.building[i]);
    });
    for (let i = 0; i < n; i++) {
      const g = map.ground[i];
      if (g === "air") continue;
      const p = map.at(i);
      // The top of a flight of stairs or a lift is an opening onto the flight below.
      if (map.linked(p.x, p.y, p.z!, -1)) continue;
      // Solid earth only shows round the cellars, as the dark they're dug into.
      if (g === "earth" && !this.besideCellar(p)) continue;
      const c = ground[g].clone();
      // A little noise so the ground isn't flat colour.
      c.offsetHSL(0, 0, ((p.x * 7 + p.y * 13) % 5) * 0.004);
      if (dark && map.lit[i]) c.lerp(new Color("#ffd394"), g === "floor" ? .18 : .064);
      const { x, y, z = 0 } = p;
      if (adjacentWall(x - 1, y, z) || adjacentWall(x + 1, y, z) || adjacentWall(x, y - 1, z) || adjacentWall(x, y + 1, z)) c.multiplyScalar(.77);
      if (g === "road" && (x >= mid - 2 && x < mid + 2 || y >= mid - 2 && y < mid + 2)) {
        // Paint the junction onto the road, leaving the crash debris bare.
        for (const vertical of [false, true]) {
          const along = vertical ? y : x, across = vertical ? x : y;
          const offset = Math.abs(along + .5 - mid);
          if (across < mid - 2 || across >= mid + 2) continue;
          if (offset === 3.5) {
            add(vertical ? "crossV" : "crossH", () => new BoxGeometry(vertical ? .49 : .72, .009, vertical ? .72 : .49), .006, i, markings);
          } else if (offset > 4 && across === mid && along % 2 === 0) {
            add(vertical ? "dashV" : "dashH", () => new BoxGeometry(vertical ? .065 : .94, .01, vertical ? .94 : .065)
              .translate(vertical ? -.47 : 0, 0, vertical ? 0 : -.47), .006, i, markings);
          }
        }
      }
      if (g === "rubble") {
        for (let k = 0; k < 3; k++) add("debris" + k, () => new BoxGeometry(.24, .10 + k * .05, .16)
          .rotateY(k + .42).translate((k - 1) * .28, 0, k === 1 ? .24 : -.18), .05, i, new Color("#71665f"));
      }
      if (map.thing[i] === "none") {
        const variation = (x * 31 + y * 43 + i * 7) % 41;
        const detail = g === "pavement" && variation < 3 ? "drain"
          : (g === "yard" || g === "pavement" || g === "floor") && variation < 5 ? "papers" : null;
        if (detail) add(detail, () => streetDetail(detail), .015, i, new Color());
      } else if (map.thing[i] === "door" && g === "floor") {
        add("mat", () => streetDetail("mat"), .014, i, new Color());
      }
      if (g === "floor" && map.building[i] >= 0) {
        const interior = ["#7b5942", "#607885", "#636a5a"][map.building[i] % 3];
        c.lerp(new Color(interior), (x + y) % 2 ? .29 : .38);
      }
      add("floor", () => tile, -0.05, i, c);
    }

    const response = map.responseVehicle;
    const wall = masonry;
    const glass = new Color("#64b6cd");
    const joins = (i: number) => {
      const {x, y, z} = map.at(i);
      let mask = 0;
      for (const [dx, dy, bit] of [[0,-1,1],[1,0,2],[0,1,4],[-1,0,8]]) {
        if (!map.inside(x+dx,y+dy,z)) continue;
        const t = map.thingAt(x+dx,y+dy,z);
        if (t === "wall" || t === "window" || t === "frame" || t === "door" || t === "open") mask |= bit;
      }
      return mask;
    };
    const uprightAt = (i: number) => {
      const mask = joins(i);
      return (mask & 5) === 5 || (!(mask & 10) && !!(mask & 5));
    };
    const metal = new Color("#8d949c");
    for (let i = 0; i < n; i++) {
      const t = map.thing[i];
      const look = map.look[i];
      if (map.ground[i] === "earth") continue;
      if (t === "stairs") {
        const p = map.at(i);
        // A flight runs up from here if the tile above is stairs too.
        if (map.linked(p.x, p.y, p.z!, 1)) for (let k = 0; k < 4; k++) add(`step${k}`, () => new BoxGeometry(0.9, (LEVEL_Y * (k + 1)) / 4, 0.25), (LEVEL_Y * (k + 1)) / 8, i, wall.clone().offsetHSL(0, 0, -0.04 + k * 0.02));
        else add("rail", () => new BoxGeometry(0.9, 0.5, 0.06), 0.25, i, metal.clone());
      } else if (t === "lift") {
        add("liftcar", () => new BoxGeometry(0.86, 0.06, 0.86), 0.03, i, metal.clone());
        const p = map.at(i);
        if (map.linked(p.x, p.y, p.z!, 1) || map.linked(p.x, p.y, p.z!, -1)) add("liftframe", () => new BoxGeometry(0.94, WALL_H, 0.06), WALL_H / 2, i, metal.clone().multiplyScalar(0.7));
      } else if (t === "wall") {
        const mask = joins(i);
        add("wall-" + mask, () => wallPanel("#" + masonry.getHexString(), WALL_H, mask), 0, i, new Color().multiplyScalar(.88 + (i % 3) * .06));
      } else if (t === "window" || t === "frame") {
        const { x, y, z = 0 } = map.at(i);
        const upright = uprightAt(i);
        if (z === 0 && t === "window") {
          const quarter = [[0, 1], [1, 0], [0, -1], [-1, 0]].findIndex(([dx, dy]) =>
            ["pavement", "yard", "road", "verge"].includes(map.groundAt(x + dx, y + dy, 0)));
          if (quarter >= 0 && map.district === "hospital") {
            add("clinic" + quarter, () => clinicSign(quarter), 0, i, new Color());
          } else if (quarter >= 0 && (map.district === "market" || map.district === "crash")) {
            const teal = map.building[i] % 2 === 0;
            add("awning" + quarter + teal, () => storefront(teal, quarter), 0, i, new Color());
          }
        }
        const span = (depth: number, h: number) => new BoxGeometry(upright ? depth : 1, h, upright ? 1 : depth);
        const axis = upright ? "Z" : "X";
        add("sill" + axis, () => span(.17, .65), .325, i, wall.clone());
        add("ledge" + axis, () => span(.233, .055), .662, i, metal);
        add("header" + axis, () => span(.17, WALL_H - 1.65), (WALL_H + 1.65) / 2, i, wall.clone());
        const warm = dark && (map.lit[i] || [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) =>
          map.groundAt(x+dx,y+dy,z) === "floor" && map.lit[map.idx(x+dx,y+dy,z)]));
        if (t === "window") add((warm ? "litGlass" : "glass") + axis, () => span(.043, .96), 1.17, i,
          warm ? new Color("#ffe0a3") : glass);
        add("lintel" + axis, () => span(.2, .068), 1.65, i, metal);
        if (t === "window") add("mullion", () => new BoxGeometry(.082, .95, .082), 1.16, i, metal);
        else for (let k = 0; k < 5; k++) {
          add("shard" + axis + k, () => new ConeGeometry(.059, .075 + .066 * (k % 3), 3)
            .translate(upright ? 0 : (k - 2) * .161, 0, upright ? (k - 2) * .161 : 0), .72, i, glass);
        }
      } else if (t === "door" || t === "open") {
        add("jamb", () => doorway(true, WALL_H), 0, i, new Color());
        add("door", () => doorway(false, WALL_H), 0, i, new Color());
      } else if (t === "tree") {
        add("trunk", () => new CylinderGeometry(.081, .118, 2, 7), 1, i, new Color("#4a3624"));
        const shape = style.treeShape;
        add(
          `crown-${shape}`,
          () => (shape === "cone" ? new ConeGeometry(.684, 2.14, 8) : shape === "palm" ? new ConeGeometry(.83, .49, 8) : new SphereGeometry(.72, 9, 7)),
          shape === "cone" ? 2.12 : shape === "palm" ? 2.16 : 1.94,
          i,
          new Color(style.tree).offsetHSL(0, 0, ((i * 17) % 5) * 0.012),
        );
      } else if (t === "cover" && look) {
        const kind = furnitureAt(map, i);
        if (kind) {
          add(kind, () => furniture(kind), 0, i, new Color());
          continue;
        }
        const vehicle = map.vehicle(i);
        if (vehicle && vehicle[0] !== i) continue;
        const c = COVER[look];
        const ambulance = i === response;
        const paint = ambulance ? "#e8eae2" : look === "car" ? CAR_PAINT[i % CAR_PAINT.length] : c.color;
        add(look + paint, () => streetProp(look, paint, c.s, c.h, ambulance), 0, i, new Color());
      }
    }
    for (let z = map.bottom; z <= map.top; z++) {
      const level = new Group();
      this.levels.push(level);
      this.root.add(level);
    }
    for (const [key, g] of groups) {
      const mesh = new InstancedMesh(g.geo, key.includes(":litGlass") ? new MeshBasicMaterial() : new MeshLambertMaterial({ vertexColors: !!g.geo.attributes.color }), g.tiles.length);
      mesh.name = key.slice(key.indexOf(":") + 1);
      if (mesh.name.startsWith("wall-")) mesh.name = "wall";
      mesh.receiveShadow = true;
      mesh.castShadow = g.y > .04 || mesh.name === "wall" || mesh.name === "floor" || !!g.geo.attributes.color;
      const step = key.includes(":step") ? Number(key.slice(-1)) : -1;
      g.tiles.forEach((i, k) => {
        const p = map.at(i);
        this.world(p, g.y, pos);
        let turned = false;
        const car = map.vehicle(i);
        if (car && (mesh.name.startsWith("car") || mesh.name.startsWith("wreck"))) {
          const end = map.at(car[car.length - 1]);
          turned = end.y - p.y === 2;
          pos.x += (end.x - p.x) / 2;
          pos.z += (end.y - p.y) / 2;
          if (dark && map.look[i] === "car") {
            if (i === response) {
              const beacon = new Sprite(new SpriteMaterial({map: falloff, color: 0x56acff, blending: AdditiveBlending, depthWrite: false}));
              beacon.position.copy(pos);
              beacon.position.y += 1.705;
              beacon.scale.setScalar(1.65);
              this.signals.push(beacon);
              this.lights.add(beacon);
            }
            if (i === response || i % 3 === 0) {
              const beam = new Mesh(new PlaneGeometry(2.45,3.2).rotateX(-Math.PI/2),
                new MeshBasicMaterial({ map: falloff, color: 0xffde96, opacity: .42, transparent: true, blending: AdditiveBlending, depthWrite:false }));
              beam.position.copy(pos);
              beam.position.y += .026;
              if (turned) beam.position.z -= 2.1;
              else { beam.position.x += 2.1; beam.rotation.y = Math.PI / 2; }
              this.lights.add(beam);
            }
          }
        } else if (mesh.name === "door" || mesh.name === "jamb") turned = uprightAt(i);
        else if (mesh.name.startsWith("parapet")) {
          const edge = (dx: number) => map.groundAt(p.x + dx, p.y, p.z) === "air";
          turned = edge(1) || edge(-1);
        }
        if (step >= 0) pos.z += 0.375 - step * 0.25;
        else if (key.endsWith(":rail")) pos.z += 0.45;
        else if (key.endsWith(":liftframe")) pos.z -= 0.45;
        this.tmp.makeRotationY(turned ? Math.PI / 2 : 0).setPosition(pos);
        if (mesh.name === "door" && map.thing[i] === "open") this.swingDoor(this.tmp);
        mesh.setMatrixAt(k, this.tmp);
        if (/^(wall|door|jamb|sill|ledge|header|glass|litGlass|lintel|mullion|shard|awning|clinic)/.test(mesh.name)) {
          const parts = this.wallTiles.get(i) ?? [];
          parts.push({ mesh, index: k, full: this.tmp.clone() });
          this.wallTiles.set(i, parts);
        }
      });
      this.levels[g.z - map.bottom].add(mesh);
      this.things.push({ mesh, tiles: g.tiles, base: g.colors });
    }
    // One red safety light per damaged building. Visibility follows the tile and floor.
    if (dark) map.ground.forEach((g, i) => {
      if (g !== "floor" || map.thing[i] !== "door" && map.thing[i] !== "open" || !damaged.delete(map.building[i])) return;
      const glow = new Sprite(new SpriteMaterial({ map: falloff, color: 0xff3922, blending: AdditiveBlending, depthWrite: false }));
      this.world(map.at(i), 1.82, glow.position);
      glow.scale.setScalar(1.55);
      glow.visible = false;
      this.levels[lvl(map.at(i)) - map.bottom].add(glow);
      this.beacons.push({ tile: i, glow });
    });

    // Street lights stand on the street.
    this.levels[-map.bottom]?.add(this.lights);

    // Lamp posts and the pools of light under them.
    const post = new CylinderGeometry(0.04, 0.058, 3.1, 6);
    const head = new SphereGeometry(0.12, 8, 6);
    const pool = new PlaneGeometry(7, 7);
    pool.rotateX(-Math.PI / 2);
    const postMat = new MeshLambertMaterial({ color: 0x3a3f44 });
    const headMat = new MeshBasicMaterial({ color: 0xffd890 });
    const poolMat = new MeshBasicMaterial({ map: falloff, color: 0xffb758, transparent: true, opacity: 0.42, blending: AdditiveBlending, depthWrite: false });
    const glow = new SpriteMaterial({ map: falloff, color: 0xffba68, transparent: true, opacity: .83, blending: AdditiveBlending, depthWrite: false });
    const shadows = new InstancedMesh(new PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: falloff, color: 0x000513, transparent: true, opacity: .87, depthWrite: false }), map.plane);
    let count = 0;
    for (let i = map.idx(0, 0, 0); i < map.idx(0, 0, 0) + map.plane; i++) {
      if (map.thing[i] !== "cover" && map.thing[i] !== "tree") continue;
      this.world(map.at(i), .024, pos);
      shadows.setMatrixAt(count++, this.tmp.makeTranslation(pos.x + .13, pos.y, pos.z - .06));
    }
    shadows.count = count;
    this.lights.add(shadows, this.air.root);
    for (const l of lamps) {
      const g = new Group();
      this.world(l, 0, g.position);
      // Both main roads run through the centre. Use the inward kerb corner.
      g.name = "streetlamp";
      g.position.x += l.x < map.w / 2 ? .5 : -.5;
      g.position.z += l.y < map.h / 2 ? .5 : -.5;
      this.lampCorners.push(g.position);
      const p = new Mesh(post, postMat);
      p.position.y = 1.55;
      const h = new Mesh(head, dark ? headMat : postMat);
      h.position.y = 3.15;
      g.add(p, h);
      if (dark) {
        const dim = (l.x + l.y) % 4 === 0;
        const pl = new Mesh(pool, dim ? poolMat.clone() : poolMat);
        pl.position.y = .03;
        const halo = new Sprite(dim ? glow.clone() : glow);
        if (dim) this.air.lamp(halo.material, pl.material, l.x * .9 + l.y);
        halo.position.copy(h.position);
        halo.scale.setScalar(1.72);
        this.posts.push({ pos: g.position, bulb: halo.material });
        g.add(pl, halo);
      }
      this.lights.add(g);
    }
    this.setLevel(this.viewZ);
    return sky.clear;
  }

  /**
   * Whether something on level z at a world position shows from the level being looked at: not above
   * it, and not under a floor between.
   */
  private inSight(pos: Vector3, z: number): boolean {
    if (z > this.viewZ) return false;
    const x = Math.floor(pos.x + this.map.w / 2);
    const y = Math.floor(pos.z + this.map.h / 2);
    for (let k = z + 1; k <= this.viewZ; k++) if (this.map.slab(x, y, k)) return false;
    return true;
  }

  /** Earth that walls in a cellar, so the cellar has a dark edge rather than floating in nothing. */
  private besideCellar(p: Point): boolean {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const g = this.map.groundAt(p.x + dx, p.y + dy, p.z);
        if (g !== "earth" && this.map.inside(p.x + dx, p.y + dy, p.z)) return true;
      }
    }
    return false;
  }

  /** Recolours everything for what your people can see now. */
  fog(b: Battle): void {
    this.visibility = b.visible.slice();
    this.aftermath.visibility(this.map, this.visibility, this.viewZ);
    for (const { tile, glow } of this.beacons) glow.visible = !!b.visible[tile];
    const level = (i: number) => {
      const light = this.fogLevels[b.visible[i] ? 2 : b.seen[i] ? 1 : 0];
      const wear = this.map.wear[i];
      if (!wear) return light;
      const max = materialAt(this.map, i)?.hp ?? 1;
      return light * (1 - .6 * Math.min(1, wear / max));
    };
    for (const t of this.things) {
      const body = t.mesh.name.startsWith("car") || t.mesh.name.startsWith("wreck");
      t.tiles.forEach((i, k) => {
        const car = body && this.map.vehicle(i);
        const exposure = car ? Math.max(...car.map(level)) : level(i);
        t.mesh.setColorAt(k, this.col.copy(t.base[k]).multiplyScalar(exposure));
      });
      t.mesh.instanceColor!.needsUpdate = true;
    }
  }

  private swingDoor(matrix: Matrix4) {
    matrix.multiply(new Matrix4().makeRotationY(Math.PI / 2).setPosition(-.392, 0, 0));
  }

  /** Doors swing open when someone walks through: swap the closed slab for an open one. */
  openDoor(at: Point): void {
    const i = this.map.idx(at.x, at.y, lvl(at));
    if (this.map.thing[i] !== "door") return;
    this.map.thing[i] = "open";
    for (const part of this.wallTiles.get(i) ?? []) {
      if (part.mesh.name === "door") this.swingDoor(part.full);
    }
    this.drawWall(i, this.lowered.has(i));
  }

  /**
   * Something on a tile took a hit or was knocked down. A break redraws the battlefield from the
   * view's copy with the tile as it is now, and throws up dust either way.
   */
  wreck(event: Extract<BattleEvent, { kind: "wreck" }>): void {
    const { at, broke, thing, look, ground, amount, seen } = event;
    const i = this.map.idx(at.x, at.y, lvl(at));
    this.aftermath.wreck(this.map,event);
    const glass = this.map.thing[i] === "window";
    if (seen && !this.air?.still) {
      const burst = new Debris(this.world(at), lvl(at), i + this.map.wear[i], glass, broke, falloff);
      this.root.add(burst.root);
      this.debris.push(burst);
    }
    for (const tile of this.map.vehicle(i) ?? [i]) {
      this.map.wear[tile] = broke ? 0 : this.map.wear[tile] + amount;
      if (!broke) continue;
      this.map.thing[tile] = thing;
      this.map.look[tile] = look;
      this.map.ground[tile] = ground;
    }
    if (!broke || !this.built) return;
    this.build(this.map, this.built.style, this.built.lamps, this.built.light, this.built.biome, this.built.seed);
  }

  // ---------- Units ----------

  /** `size` scales the whole figure, `width` its shoulders; a `crest` marks whoever gives the orders. */
  addUnit(u: Unit, color: string, shape: { size?: number; width?: number; crest?: boolean } = {}): void {
    const g = new Group();
    const alien = u.side === "alien";
    const race = alien ? u.mind?.race ?? "strider" : null;
    const motion = new Motion(race, u.id * 2.37);
    const body = new Group();
    body.position.y = -.565;
    motion.torso.add(body);
    const medic = u.role === "Paramedic";
    if (!alien) {
      const head = new Mesh(soldierHead(u.name,medic), new MeshLambertMaterial({ vertexColors: true }));
      head.name = "head";
      motion.neck.add(head);
    }
    const sculpt = new Mesh(figure(race, color, medic, u),
      new MeshLambertMaterial({ vertexColors: true, emissive: alien ? 0x160911 : 0x0b0f17 }));
    body.add(sculpt);
    if (alien) {
      const eyes = new Mesh(new BoxGeometry(.31, .059, .065), new MeshBasicMaterial({ color: 0xff5346 }));
      if (race === "shade") eyes.position.set(0, 1.195, -.422);
      else if (race === "brute") eyes.position.set(0, 1.205, -.312);
      else eyes.position.set(0, 1.415, -.288);
      body.add(eyes);
      const glint = new Sprite(new SpriteMaterial({ map: falloff, color: 0xff3922, opacity: .8, blending: AdditiveBlending, depthWrite: false }));
      glint.position.z = -.05;
      glint.scale.set(.65, .34, 1);
      eyes.add(glint);
      if (shape.crest) {
        const crest = new Mesh(new ConeGeometry(.1, .36, 6), new MeshBasicMaterial({ color: 0xffd34d }));
        crest.position.y = race === "strider" ? 1.83 : 1.54;
        body.add(crest);
      }
    }
    const shadow = new Mesh(new PlaneGeometry(1.12, 1.12).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: 0x01030a, transparent: true, map: falloff, depthWrite: false }));
    shadow.position.y = .046;
    const facing = new Mesh(new ConeGeometry(.108, .18, 3).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: alien ? "#ff6456" : color }));
    facing.position.set(0, .105, -.49);
    facing.name = "facing";
    motion.root.traverse(o => {
      if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
    });
    g.add(motion.root, shadow, facing);
    g.scale.set(shape.width ?? 1, shape.size ?? 1, shape.width ?? 1);
    this.root.add(g);
    if (u.side === "alien") {
      const ghost = new Mesh(new RingGeometry(0.3, 0.44, 4, 1), new MeshBasicMaterial({ color: 0xe2553f, transparent: true, opacity: 0.8 }));
      ghost.rotation.x = -Math.PI / 2;
      ghost.visible = false;
      this.root.add(ghost);
      this.ghosts.set(u.id, ghost);
    }
    const pos = this.world(u);
    g.position.copy(pos);
    this.units.set(u.id, { g, motion, target: pos.clone(), from: pos.clone(), t: 1, z: lvl(u), shown: true });
    this.pose(u, true);
  }

  markReport(p: Point) {
    this.world(p, .12, this.report.position);
    this.reportTime = 4;
    this.report.visible = true;
    this.report.material.opacity = 1;
    this.report.name = "civilian-report";
  }

  private syncCivilians(b: Battle) {
    const site = b.rescue;
    if (!site) return;
    this.world(site.pickup, .093, this.pickup.position);
    this.pickup.visible = this.inSight(this.pickup.position, 0);
    // Reuse small turquoise diamonds. Recheck sight lines after doors and walls change.
    if (site.departure) {
      let index = 0;
      for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
        if (!dx && !dy) continue;
        const p = { x: site.pickup.x + dx, y: site.pickup.y + dy, z: lvl(site.pickup) };
        if (!b.map.walkable(p.x, p.y, p.z) || !b.atPickup(p)) continue;
        if (!this.pickup.children[index]) {
          const mark = new Mesh(this.pickup.geometry, this.pickup.material);
          mark.scale.setScalar(.47);
          this.pickup.add(mark);
        }
        this.pickup.children[index++].position.set(dx, 0, dy);
      }
      this.pickup.children.forEach((mark, i) => mark.visible = i < index);
    }
    site.people.forEach((c,index) => {
      const pos = this.world(c);
      if (!this.civilians[index]) {
        const g = new Group(), motion = new Motion(null, index * 3.5);
        const mesh = new Mesh(bystander(index), new MeshLambertMaterial({ vertexColors: true }));
        mesh.position.y = -.565;
        motion.torso.add(mesh);
        motion.root.scale.setScalar(.91);
        motion.root.traverse(o => { if (o instanceof Mesh) o.castShadow = true; });
        const marker = new Mesh(new RingGeometry(.124,.198,4), new MeshBasicMaterial({ color: 0xffca63 }));
        marker.name = "survivor";
        marker.position.y = 1.44;
        if (c.injured) {
          for (const a of [0, Math.PI / 2]) {
            const cross = new Mesh(new BoxGeometry(.155,.046,.025), new MeshBasicMaterial({ color: 0xffefe1 }));
            cross.rotation.z = a;
            marker.add(cross);
          }
        }
        g.add(motion.root, marker);
        this.root.add(g);
        this.civilians.push({g, motion, from: pos.clone(), target: pos.clone(), p: c, shown: false, t: 1});
      }
      const v = this.civilians[index];
      v.p = { ...c };
      v.g.position.copy(pos);
      v.target.copy(pos);
      v.t = 1;
      v.motion.condition(c.injured ? .5 : 1, 25, c.injured);
      v.motion.stance(c.status === "sheltering", false, true);
      const marker = v.g.getObjectByName("survivor") as Mesh<RingGeometry, MeshBasicMaterial>;
      marker.material.color.set(c.threatened ? 0xff5947 : c.status === "guided" ? 0x68f9e6 : 0xffca63);
      v.shown = c.status !== "dead" && c.status !== "safe" && (c.status === "guided" || !!b.visible[b.map.idx(c.x,c.y,lvl(c))]);
      v.g.visible = v.shown && this.inSight(pos,lvl(c));
    });
  }

  civilianStep(e: Extract<BattleEvent, { kind: "civilian" }>, injured = false) {
    const v = this.civilians[e.index];
    if (!v) return;
    v.from.copy(v.g.position);
    this.world(e.to, 0, v.target);
    v.t = 0;
    if (e.visible && !e.safe) this.tracks(e.to,facingTo(v.p,e.to),injured);
    v.g.rotation.y = -facingTo(v.p, e.to) * Math.PI / 4;
    v.p = e.to;
    v.shown = e.visible && !e.safe;
    v.g.visible = v.shown && this.inSight(v.target,lvl(e.to));
    v.motion.stance(false, false);
  }

  clearUnits(): void {
    const release = (group: Object3D) => {
      this.root.remove(group);
      group.traverse(part => {
        if (part instanceof Sprite) part.material.dispose();
        if (part instanceof Mesh) {
          part.geometry.dispose();
          part.material.dispose();
        }
      });
    };
    for (const v of this.units.values()) release(v.g);
    for (const g of this.ghosts.values()) release(g);
    for (const v of this.civilians.splice(0)) release(v.g);
    this.pickup.clear();
    this.pickup.visible = false;
    this.reportTime = 0;
    this.report.visible = false;
    this.units.clear();
    this.ghosts.clear();
  }

  /** Stance, facing and death, straight from the unit's state. */
  pose(u: Unit, instant = false): void {
    const v = this.units.get(u.id);
    if (!v) return;
    v.g.rotation.y = -(u.facing * Math.PI) / 4;
    if (u.side === "human") v.motion.condition(u.health/u.stats.health, u.morale, u.wounds > 0);
    v.motion.stance(!!u.kneeling, !conscious(u), instant);
    v.g.getObjectByName("facing")!.visible = conscious(u);
  }

  hit(id: number): void {
    this.units.get(id)?.motion.hit();
  }

  tracks(to: Point, facing: number, injured: boolean) {
    if (!this.built) return;
    this.aftermath.step(this.map,to,facing,injured,weather(this.built.biome,this.built.seed));
    if (this.visibility) this.aftermath.visibility(this.map, this.visibility, this.viewZ);
  }

  stepTo(id: number, p: Point, facing: number): void {
    const v = this.units.get(id);
    if (!v) return;
    v.from.copy(v.g.position);
    this.world(p, 0, v.target);
    v.t = 0;
    v.g.rotation.y = -(facing * Math.PI) / 4;
    v.z = lvl(p);
    v.g.visible = v.shown && this.inSight(v.target, v.z);
  }

  face(id: number, facing: number): void {
    const v = this.units.get(id);
    if (v) v.g.rotation.y = -(facing * Math.PI) / 4;
  }

  setVisible(id: number, visible: boolean): void {
    const v = this.units.get(id);
    if (!v) return;
    v.shown = visible;
    v.g.visible = visible && this.inSight(v.target, v.z);
  }

  /** Snaps every unit to the battle state. */
  sync(b: Battle): void {
    this.syncCivilians(b);
    for (const u of b.units) {
      const v = this.units.get(u.id);
      if (!v) continue;
      this.world(u, 0, v.target);
      v.g.position.copy(v.target);
      v.t = 1;
      v.z = lvl(u);
      this.pose(u);
      v.shown = u.side === "human" || b.isSeen(u) || !conscious(u);
      v.g.visible = v.shown && this.inSight(v.g.position, v.z);
      const ghost = this.ghosts.get(u.id);
      const last = b.lastSeen.get(u.id);
      if (!ghost) continue;
      if (last) this.world(last, 0.08, ghost.position);
      ghost.visible = !b.isSeen(u) && !!last && conscious(u) && this.inSight(ghost.position, lvl(last));
    }
    this.fog(b);
  }

  /** Whether a unit is showing on screen now: not hidden from your people, and not under a lifted floor. */
  isShown(id: number): boolean {
    return !!this.units.get(id)?.g.visible;
  }

  unitPos(id: number): Vector3 | null {
    return this.units.get(id)?.g.position ?? null;
  }

  select(u: Unit | null): void {
    this.selRing.visible = !!u && lvl(u) <= this.viewZ;
    this.arc.visible = this.selRing.visible;
    if (u) {
      this.world(u, 0.07, this.selRing.position);
      this.showFacing(u.facing);
    }
  }

  showFacing(facing: number, preview = false) {
    this.arc.position.copy(this.selRing.position);
    this.arc.position.y += .03;
    this.arc.rotation.y = -facing * Math.PI / 4;
    this.arc.material.color.set(preview ? 0x73f6e1 : 0xffc75b);
  }

  /** Where the unit can walk this turn, on the level being looked at. */
  showReach(tiles: number[], tint?: (i: number) => number): void {
    const material = this.reachMesh.material as MeshBasicMaterial;
    material.color.set(0xffffff);
    material.opacity = tint ? .15 : .085;
    const pos = new Vector3();
    const here = tiles.filter((i) => this.map.at(i).z === this.viewZ);
    this.reachMesh.count = Math.min(here.length, 2000);
    for (let k = 0; k < this.reachMesh.count; k++) {
      this.world(this.map.at(here[k]), 0, pos);
      this.tmp.makeTranslation(pos.x, pos.y, pos.z);
      this.reachMesh.setMatrixAt(k, this.tmp);
      this.reachMesh.setColorAt(k, this.col.set(tint?.(here[k]) ?? 0x67dacf));
    }
    this.reachMesh.instanceMatrix.needsUpdate = true;
    if (this.reachMesh.instanceColor) this.reachMesh.instanceColor.needsUpdate = true;
  }

  showGrid(on: boolean) {
    this.grid.visible = on;
    if (!on || !this.map) return;
    const points: Vector3[] = [];
    const z = this.viewZ;
    for (let y = 0; y < this.map.h; y++) for (let x = 0; x < this.map.w; x++) {
      if (!this.map.walkable(x, y, z)) continue;
      const p = this.world({ x, y, z }, .039);
      const corner = (dx: number, dz: number) => new Vector3(p.x + dx, p.y, p.z + dz);
      const a = corner(-.5,-.5), b = corner(.5,-.5), c = corner(.5,.5), d = corner(-.5,.5);
      points.push(a,b, a,d);
      if (!this.map.walkable(x+1,y,z)) points.push(b,c);
      if (!this.map.walkable(x,y+1,z)) points.push(c,d);
    }
    this.grid.geometry.dispose();
    this.grid.geometry = new BufferGeometry().setFromPoints(points);
  }

  showIntel(at: Point, edges: Point[], contacts: Point[]) {
    const p = this.world(at, .11);
    this.cover.count = edges.length;
    edges.forEach((d, i) => {
      this.tmp.makeRotationY(d.x ? Math.PI / 2 : 0).setPosition(p.x + d.x * .44, p.y, p.z + d.y * .44);
      this.cover.setMatrixAt(i, this.tmp);
    });
    this.cover.instanceMatrix.needsUpdate = true;
    this.sight.visible = contacts.length > 0;
    if (!this.sight.visible) return;
    this.sight.geometry.dispose();
    this.sight.geometry = new BufferGeometry().setFromPoints(contacts.flatMap(a => [p, this.world(a, .86)]));
  }

  /** The route a move would take: green while affordable. */
  showPath(path: Point[], ok: boolean): void {
    this.cover.count = 0;
    this.sight.visible = false;
    const pos = new Vector3();
    const shown = path.filter((p) => lvl(p) <= this.viewZ);
    this.marks.count = Math.min(shown.length, 80);
    const color = ok ? 0x89ffdc : 0xff7057;
    (this.marks.material as MeshBasicMaterial).color.set(color);
    const target = path.at(-1);
    this.destination.visible = !!target && lvl(target) === this.viewZ;
    if (this.destination.visible && target) this.world(target, .082, this.destination.position);
    this.destination.material.color.set(color);
    for (let k = 0; k < this.marks.count; k++) {
      this.world(shown[k], 0, pos);
      this.tmp.makeTranslation(pos.x, pos.y, pos.z);
      this.marks.setMatrixAt(k, this.tmp);
    }
    this.marks.instanceMatrix.needsUpdate = true;
  }

  // ---------- Effects ----------

  notice(at: Point) {
    if (this.air?.still) return;
    const w = this.world(at);
    for (const {g, motion, z} of this.units.values()) {
      if (z !== lvl(at) || !g.visible || motion.down || !motion.neck.children.length) continue;
      const dx = w.x-g.position.x, dz = w.z-g.position.z;
      const distance = Math.hypot(dx,dz);
      if (distance < .5 || distance > 7) continue;
      const yaw = Math.atan2(-dx,-dz) - g.rotation.y;
      motion.lookToward(Math.atan2(Math.sin(yaw),Math.cos(yaw)));
    }
  }

  tracer(from: Point, to: Point, plasma: boolean, hidden: boolean): void {
    const a = this.world(from, 0.9);
    const b = this.world(to, 0.7);
    // A shot out of the dark shows only its last stretch.
    if (hidden) a.lerp(b, Math.max(0, 1 - 3 / Math.max(1, a.distanceTo(b))));
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z], 3));
    const line = new Line(geo, new LineBasicMaterial({ color: plasma ? 0x9dff5a : 0xffe08a, transparent: true }));
    this.root.add(line);
    this.fx.push({ obj: line, life: 0.45, max: 0.45 });
    const flash = new Mesh(new SphereGeometry(plasma ? 0.28 : 0.16, 8, 6), new MeshBasicMaterial({ color: plasma ? 0x9dff5a : 0xffd070, transparent: true }));
    if (!this.air?.still && lvl(to) === this.viewZ) {
      this.impact.position.copy(b);
      this.impact.color.copy(flash.material.color);
      this.impact.intensity = 8;
    }
    flash.position.copy(b);
    this.root.add(flash);
    this.fx.push({ obj: flash, life: 0.35, max: 0.35 });
  }

  private drawWall(i: number, low: boolean) {
    const floor = lvl(this.map.at(i)) * LEVEL_Y;
    for (const part of this.wallTiles.get(i) ?? []) {
      this.tmp.copy(part.full);
      if (low) {
        this.tmp.elements[5] = .18;
        this.tmp.elements[13] = floor + (this.tmp.elements[13] - floor) * .18;
      }
      part.mesh.setMatrixAt(part.index, this.tmp);
      part.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Lower camera-facing walls next to visible figures. Only the drawing changes. */
  private cutaway(camera: Vector3) {
    const next = new Set<number>();
    for (const { g, z } of this.units.values()) {
      if (!g.visible || z !== this.viewZ) continue;
      const p = this.tileAt(g.position.x, g.position.z);
      if (!p) continue;
      const dx = camera.x - g.position.x, dz = camera.z - g.position.z;
      const distance = Math.hypot(dx, dz);
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
        if (x * dx + y * dz < .45 * distance || !this.map.inside(p.x + x, p.y + y, z)) continue;
        const tile = this.map.idx(p.x + x, p.y + y, z);
        if (!this.wallTiles.has(tile)) continue;
        next.add(tile);
        if (this.lowered.has(tile)) continue;
        this.drawWall(tile, true);
      }
    }
    for (const i of this.lowered) {
      if (next.has(i)) continue;
      this.drawWall(i, false);
    }
    this.lowered = next;
  }

  private placeStep(out: Vector3, from: Vector3, to: Vector3, t: number): void {
    out.lerpVectors(from, to, t);
    if (t >= 1 || from.y !== 0 || to.y !== 0) return;
    const dx = to.x - from.x, dz = to.z - from.z;
    if (Math.abs(dx) < .8 || Math.abs(dz) < .8) return;
    // A diagonal crosses the shared corner. Bow the stride around the post.
    const x = (from.x + to.x) / 2, z = (from.z + to.z) / 2;
    if (!this.lampCorners.some(p => Math.abs(p.x - x) < .1 && Math.abs(p.z - z) < .1)) return;
    const bend = 1.32 * t * (1 - t);
    out.x += Math.sign(dz) * bend;
    out.z -= Math.sign(dx) * bend;
  }

  update(dt: number, camera: Vector3, speed = 1, focus = camera): void {
    this.aftermath.update(dt*speed,this.map,!!this.air?.still);
    if (this.reportTime > 0) {
      this.reportTime = Math.max(0,this.reportTime - dt);
      this.report.visible = this.reportTime > 0 && Math.round(this.report.position.y / LEVEL_Y) === this.viewZ;
      this.report.material.opacity = Math.min(1,this.reportTime);
      this.report.scale.setScalar(this.air?.still ? 1 : 1.08 + .16*Math.sin(5*this.reportTime));
    }
    this.impact.intensity = Math.max(0, this.impact.intensity - dt * 48);
    // Limit shadow rendering to the sun and the streetlight closest to the camera focus.
    const near = this.posts.reduce<typeof this.posts[number] | undefined>((best, post) =>
      !best || post.pos.distanceToSquared(focus) < best.pos.distanceToSquared(focus) ? post : best, undefined);
    if (near && this.viewZ === 0) {
      this.street.target.position.copy(near.pos);
      this.street.position.copy(near.pos);
      this.street.position.y += 3.11;
      this.street.intensity = 25 * near.bulb.opacity;
    } else this.street.intensity = 0;
    for (const s of this.signals) s.material.opacity = this.air?.still ? .6 : .55 + .39 * Math.sin((this.air?.elapsed ?? 0) * 4.2);
    for (const { glow } of this.beacons) glow.material.opacity = this.air?.still ? .7 : .65 + .26 * Math.sin((this.air?.elapsed ?? 0) * 4);
    this.cutaway(camera);
    for (const v of this.civilians) {
      v.t = Math.min(1, v.t + dt * speed / .14);
      this.placeStep(v.g.position, v.from, v.target, v.t);
      v.motion.update(dt * speed,v.t);
      v.g.getObjectByName("survivor")!.lookAt(camera);
    }
    if (this.viewZ >= 0) this.air?.update(dt);
    for (const v of this.units.values()) {
      if (v.t < 1) {
        v.t = Math.min(1, v.t + dt * speed / .14);
        this.placeStep(v.g.position, v.from, v.target, v.t);
      }
      v.motion.update(dt * speed, v.t);
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const burst = this.debris[i];
      burst.root.visible = burst.level <= this.viewZ;
      if (!burst.update(dt * speed)) {
        burst.dispose();
        this.debris.splice(i, 1);
      }
    }
    for (let k = this.fx.length - 1; k >= 0; k--) {
      const f = this.fx[k];
      f.life -= dt * speed;
      const o = f.obj as Mesh;
      (o.material as MeshBasicMaterial).opacity = Math.max(0, f.life / f.max);
      if (f.life <= 0) {
        this.root.remove(f.obj);
        o.geometry.dispose();
        (o.material as MeshBasicMaterial).dispose();
        this.fx.splice(k, 1);
      }
    }
  }
}
