import type { RaceId } from "./aliens";
import { BoxGeometry, Group, MathUtils, Mesh, MeshLambertMaterial } from "three";

const mix = MathUtils.lerp;
const segment = .255;

function leg(side: number, alien: boolean) {
  const joint = (name: string, w: number, h: number, d: number, color: number) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshLambertMaterial({ color }));
    mesh.name = name;
    return mesh;
  };
  const thigh = joint("thigh", .142, segment + .04, .147, alien ? 0x364257 : 0x354961);
  const shin = joint("shin", .12, segment + .035, .125, 0x263244);
  const boot = joint("foot", .148, .13, .235, 0x182331);
  return { thigh, shin, boot, side };
}

/** Local forward is -Z. The upper body pivots around the hips. */
export class Motion {
  readonly root = new Group();
  readonly torso = new Group();
  readonly neck = new Group();
  private readonly legs;
  private limp = 0;
  private nerves = 0;
  private glance = 0;
  private attention = 0;

  condition(healthFraction: number, morale: number, wounded: boolean) {
    this.limp = MathUtils.clamp(Math.max(wounded ? .48 : 0, (1-healthFraction)*1.45), 0, 1);
    this.nerves = MathUtils.clamp((65-morale)/50,0,1);
  }

  lookToward(relativeAngle: number) {
    this.glance = MathUtils.clamp(relativeAngle, -.93, .93);
    this.attention = 1.25;
  }
  private crouch = 0;
  private kneeling = false;
  private fall = 0;
  private recoil = 0;
  private clock = 0;
  down = false;

  constructor(private race: RaceId | null, phase: number) {
    const alien = race !== null;
    this.clock = phase;
    this.legs = [leg(-1, alien), leg(1, alien)];
    for (const l of this.legs) this.root.add(l.thigh, l.shin, l.boot);
    this.root.add(this.torso);
    this.neck.position.y = .495;
    this.torso.add(this.neck);
    this.update(0, 1);
  }

  stance(kneeling: boolean, down: boolean, instant = false) {
    this.kneeling = kneeling;
    this.down = down;
    if (instant) {
      this.crouch = Number(kneeling);
      this.fall = Number(down);
      this.update(0, 1);
    }
  }

  hit() { this.recoil = .26; }

  update(dt: number, progress: number) {
    this.clock += dt;
    this.recoil = Math.max(0, this.recoil - dt);
    const hit = Math.sin(Math.PI * Math.sqrt(1 - this.recoil / .26)) * this.recoil / .26;
    this.crouch = MathUtils.damp(this.crouch, Number(this.kneeling), 19, dt);
    this.fall = MathUtils.clamp(this.fall + (this.down ? 1 : -1) * dt / .3, 0, 1);
    const fall = MathUtils.smoothstep(this.fall, 0, 1);
    const c = this.crouch * (1 - fall);
    const walking = progress < 1;
    const brute = this.race === "brute";
    const shade = this.race === "shade";
    const stride = walking ? Math.sin(progress * Math.PI * (shade ? 4 : 2)) : 0;
    this.attention = Math.max(0, this.attention - dt);
    const idle = walking || this.down ? 0 : 1;
    const scan = Math.sin(this.clock * (1.21 + this.nerves)) * (.15 + .35 * this.nerves);
    this.neck.rotation.y = MathUtils.damp(this.neck.rotation.y, idle * (this.attention ? this.glance : scan), 7, dt);
    this.neck.rotation.x = -.13 * this.limp - .06 * this.nerves;
    const breath = this.down ? 0 : (.009 + .009 * this.nerves) * Math.sin(this.clock * (2.8 + this.nerves*2));
    const hitch = this.limp * Math.max(0,stride);
    const hip = .565 - hitch * .061 - c * .264 + breath - hit * .065 - stride * stride * (brute ? .084 : .038)
      - (shade ? .085 : 0) * (1 - c);
    const back = .095 * c;
    this.root.rotation.x = fall * Math.PI / 2;
    this.root.position.set(0, .244 * fall, -.54 * fall);
    this.torso.position.set(brute ? stride * .065 : 0, hip, back);
    this.torso.rotation.set(-.27 * c - .135 * Math.abs(stride) + .33 * hit, stride * .18, -.15 * hit + stride * .042);
    this.torso.rotation.z -= .16 * hitch;
    this.torso.rotation.x -= (.105 * this.limp + .117 * this.nerves * idle) * (1-fall);
    if (shade) this.torso.rotation.x -= .28 + .18 * Math.abs(stride);
    if (brute) this.torso.rotation.z += stride * .16;
    if (this.race === "strider") this.torso.rotation.y *= .35;
    for (const { side, thigh, shin, boot } of this.legs) {
      // Two footfalls per tile. The swinging foot clears the floor while the other bears weight.
      const swing = Math.max(0, -side * stride) * (side === -1 ? 1 - .72*this.limp : 1);
      const x = (brute ? .166 : .106) * side;
      const footZ = mix(side * (.055 + (shade ? .132 : .195) * stride), side > 0 ? .423 : -.204, c);
      const ankle = .088 + .125 * swing;
      const dz = footZ - back, dy = hip - ankle;
      const distance = Math.hypot(dy, dz);
      const bend = Math.sqrt(Math.max(0, segment ** 2 - distance ** 2 / 4)) / distance;
      const kneeY = (hip + ankle) / 2 - dz * bend;
      const kneeZ = (back + footZ) / 2 - dy * bend;
      thigh.position.set(x, (hip + kneeY) / 2, (back + kneeZ) / 2);
      thigh.rotation.x = Math.atan2(back - kneeZ, hip - kneeY);
      shin.position.set(x, (kneeY + ankle) / 2, (kneeZ + footZ) / 2);
      shin.rotation.x = Math.atan2(kneeZ - footZ, kneeY - ankle);
      boot.position.set(x, ankle - .017, footZ - .035);
      boot.rotation.x = -.32 * swing;
    }
  }
}
