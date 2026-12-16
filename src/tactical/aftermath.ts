import { AdditiveBlending, BoxGeometry, Color, ConeGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Sprite, SpriteMaterial, Texture, Vector3 } from "three";
import { weather } from "./atmosphere";
import { furniture, furnitureAt, streetProp } from "./models";
import { lvl, Point, TacMap } from "./map";
import type { BattleEvent } from "./battle";

type Mark = { tile: number; round: number; root: Group };
type Burn = Mark & { start: number; flame: Group; smoke: Sprite[] };
type Surface = ReturnType<typeof weather>;

/** Cosmetic history, separate from the map that gets rebuilt after every breach. */
export class Aftermath {
  readonly root = new Group();
  private marks = new Map<string, Mark>();
  private burns: Burn[] = [];
  private elapsed = 0;
  private round = 1;
  private checkpoints = new Map<number, number>();
  private readonly block = new BoxGeometry();
  private readonly paint = new MeshBasicMaterial();
  blood = false;

  constructor(private world: (p: Point) => Vector3, private haze: Texture) {}

  beginRound(round: number) {
    this.round = round;
    this.checkpoints.set(round, this.elapsed);
  }

  rewind(round: number) {
    for (const [key, m] of this.marks) {
      if (m.round < round) continue;
      m.root.removeFromParent();
      m.root.traverse(o => {
        if (o instanceof InstancedMesh) o.dispose();
        else if (o instanceof Mesh) { o.geometry.dispose(); o.material.dispose(); }
        else if (o instanceof Sprite) o.material.dispose();
      });
      this.marks.delete(key);
    }
    this.burns = this.burns.filter(b => b.round < round);
    this.elapsed = this.checkpoints.get(round) ?? 0;
    for (const r of this.checkpoints.keys()) if (r >= round) this.checkpoints.delete(r);
    this.beginRound(round);
  }

  private mark(map: TacMap, tile: number, name: string) {
    const key = name + tile;
    if (this.marks.has(key)) return;
    const root = new Group();
    root.name = name;
    root.position.copy(this.world(map.at(tile)));
    this.root.add(root);
    const m = { tile, root, round: this.round };
    this.marks.set(key, m);
    return m;
  }

  private scatter(root: Group, count: number, draw: (part: Object3D, index: number) => number) {
    const mesh = new InstancedMesh(this.block, this.paint, count);
    const part = new Object3D();
    for (let i = 0; i < count; i++) {
      mesh.setColorAt(i, new Color(draw(part, i)));
      part.updateMatrix();
      mesh.setMatrixAt(i, part.matrix);
    }
    root.add(mesh);
  }

  step(map: TacMap, to: Point, facing: number, injured: boolean, surface: Surface) {
    const tile = map.idx(to.x, to.y, lvl(to));
    const ground = map.ground[tile];
    if (injured && this.blood) {
      const stain = this.mark(map, tile, "blood");
      if (stain) this.scatter(stain.root, 4, (p,i) => {
        p.position.set(.16*Math.sin(tile+i*5), .035, .16*i-.25);
        p.scale.set(.084-i*.015, .006, .108-i*.02);
        p.rotation.y = tile+i;
        return 0x742832;
      });
    }
    if (ground === "floor" || ground === "air" || ground === "earth" || lvl(to) < 0) return;
    if (surface !== "snow" && ground !== "verge" && ground !== "yard" && ground !== "rubble") return;
    const mark = this.mark(map, tile, "footprints");
    if (!mark) return;
    mark.root.rotation.y = -facing*Math.PI/4;
    this.scatter(mark.root, 4, (p,i) => {
      const side = i < 2 ? 1 : -1;
      p.position.set(.107*side, .029, side*.218 + (i%2 ? .082 : -.04));
      p.scale.set(.104,.006,i%2 ? .061 : .129);
      p.rotation.y = -.1*side;
      return surface === "snow" ? 0x63798c : surface === "rain" ? 0x392e24 : 0x967e60;
    });
  }

  wreck(map: TacMap, e: Extract<BattleEvent,{kind:"wreck"}>) {
    if (!e.seen || (!e.amount && !e.broke)) return;
    const i = map.idx(e.at.x,e.at.y,lvl(e.at));
    this.scorch(map,i);
    if (!e.broke) return;
    const kind = furnitureAt(map,i), look = map.look[i];
    if (kind || look === "bench" || look === "bin" || look === "crate") {
      const remains = this.mark(map,i,"overturned");
      if (remains) {
        const geo = kind ? furniture(kind) : streetProp(look!, "#695846", .76, .58);
        geo.rotateX(Math.PI/2).center();
        geo.computeBoundingBox();
        const size = geo.boundingBox!.getSize(new Vector3());
        const body = new Mesh(geo, new MeshLambertMaterial({vertexColors:true, color:0x998778}));
        body.rotation.y = .34;
        body.scale.set(.78/size.x,.21/size.y,.47/size.z);
        body.position.set(0,.135,-.13);
        remains.root.add(body);
        this.scatter(remains.root,6,(p,k) => {
          p.position.set(.48*Math.sin(i+k*2.4),.042+.002*k,.2+.32*Math.cos(i+k*2.4));
          p.scale.set(.113,.005,.155);
          p.rotation.y = k*1.7;
          return k%2 ? 0xbbac88 : 0xe2dac3;
        });
      }
    }
    if (look === "car" || look === "crate" || look === "bin" || map.thing[i] === "tree" || e.tough >= 2) {
      this.ignite(map,i,0);
      // A small, finite front. Never propagate through a wall or onto another storey.
      const {x,y,z} = map.at(i);
      let delay = 2;
      for (const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]) {
        if (!map.inside(x+dx,y+dy,z)) continue;
        const j = map.idx(x+dx,y+dy,z);
        if (["wall","window","door"].includes(map.thing[j]) || ["earth","air"].includes(map.ground[j])) continue;
        if (map.vehicle(i)?.includes(j) || map.look[j] || ["verge","rubble","floor","yard"].includes(map.ground[j])) {
          this.ignite(map,j,delay);
          delay += 2;
          if (delay > 4) break;
        }
      }
    }
  }

  private scorch(map: TacMap, tile: number) {
    const mark = this.mark(map,tile,"scorch");
    if (!mark) return;
    this.scatter(mark.root, 9, (p,k) => {
      p.position.set(.24*Math.sin(k*2.4),.022+.0007*k,.22*Math.cos(k*2.4));
      p.rotation.y = k*2.4;
      p.scale.set(.14+.036*k,.004,.27);
      return k%2 ? 0x28211f : 0x372d29;
    });
  }

  private ignite(map: TacMap, tile: number, delay: number) {
    const mark = this.mark(map,tile,"embers");
    if (!mark) return;
    const flame = new Group();
    const glow = new Sprite(new SpriteMaterial({map:this.haze, color:0xff8125, blending:AdditiveBlending, depthWrite:false}));
    glow.scale.set(1.55,1.85,1);
    glow.position.y = .37;
    flame.add(glow);
    for (let k=0; k<3; k++) {
      const height = k === 1 ? .76 : .44;
      const tongue = new Mesh(new ConeGeometry(.14,height,5),
        new MeshBasicMaterial({color:k === 1 ? 0xffd665 : 0xf2712d}));
      tongue.position.set((k-1)*.145,height/2+.05,k === 1 ? .11 : 0);
      tongue.rotation.z = -.19 + .13*k;
      flame.add(tongue);
    }
    const smoke = Array.from({length:3}, () => new Sprite(new SpriteMaterial({map:this.haze, color:0x635f60, depthWrite:false})));
    mark.root.add(flame,...smoke);
    mark.root.visible = false;
    this.burns.push({...mark, start:this.elapsed+delay, flame, smoke});
  }

  visibility(map: TacMap, visible: Uint8Array, level: number) {
    for (const {tile,root} of this.marks.values()) {
      root.visible = !!visible[tile] && lvl(map.at(tile)) === level;
    }
  }

  update(dt: number, map: TacMap, still: boolean) {
    this.elapsed += dt;
    for (const b of this.burns) {
      const age = this.elapsed-b.start;
      b.flame.visible = age >= 0 && age < 12;
      if (age >= 0 && age < 12 && !this.marks.has("scorch"+b.tile)) {
        this.scorch(map,b.tile);
        this.marks.get("scorch"+b.tile)!.root.visible = b.root.visible;
      }
      const pulse = still ? 0 : Math.sin(age*13+b.tile);
      const fade = Math.min(1,Math.max(0,(12-age)/3));
      b.flame.scale.set(fade,(1+.22*pulse)*fade,fade);
      b.flame.rotation.z = -.12 + .09*pulse;
      b.smoke.forEach((s,k) => {
        s.visible = age >= 0 && age < 28;
        const t = ((still ? .1 : Math.max(0,age)*.34) + k/3)%1;
        s.position.set(.34*t,.44+t*1.52,.14*t);
        s.scale.setScalar(.67+t*1.1);
        s.material.opacity = .59*(1-t)*Math.min(1,Math.max(0,(28-age)/10));
      });
    }
  }
}
