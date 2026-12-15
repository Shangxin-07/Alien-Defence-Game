import { BoxGeometry, Color, Group, InstancedMesh, MeshBasicMaterial, Object3D, Sprite, SpriteMaterial, Texture, Vector3 } from "three";
import { mulberry32 } from "./random";

/** A brief burst with one instanced draw for the solid fragments. */
export class Debris {
  readonly root = new Group();
  private readonly pieces;
  private readonly chips;
  private readonly dust;
  private readonly transform = new Object3D();
  private age = 0;

  constructor(origin: Vector3, readonly level: number, seed: number, glass: boolean, broke: boolean, texture: Texture) {
    const rand = mulberry32(seed);
    const count = broke ? (glass ? 19 : 13) : 4;
    const size = !broke ? .055 : glass ? .092 : .162;
    this.root.position.copy(origin);
    this.chips = new InstancedMesh(new BoxGeometry(size, size * (glass ? .1 : .66), size * 1.26),
      new MeshBasicMaterial({ transparent: true, depthWrite: false }), count);
    this.chips.frustumCulled = false;
    this.pieces = Array.from({ length: count }, (_, i) => {
      const angle = rand() * Math.PI * 2;
      const speed = .3 + rand() * (broke ? 1.92 : .6);
      this.chips.setColorAt(i, new Color(glass ? "#b5eefb" : "#ba9572").multiplyScalar(.35 + rand() * .65));
      return { x: speed * Math.cos(angle), z: speed * Math.sin(angle), up: .24 + rand() * 1.62,
        start: .28 + rand() * .71, spin: rand() * 15 - 7.5, scale: .46 + rand() };
    });
    this.dust = new Sprite(new SpriteMaterial({ map: texture, color: glass ? 0xb8eaff : 0xc0ac94, depthWrite: false }));
    this.dust.visible = !glass;
    this.root.add(this.chips, this.dust);
    this.update(0);
  }

  update(dt: number) {
    const t = this.age += dt;
    const m = this.transform;
    this.chips.material.opacity = Math.min(1, Math.max(0, (1 - t) * 3));
    this.pieces.forEach((piece, i) => {
      // Stop each piece at the floor of the damaged tile, even on upper levels.
      const landing = (piece.up + Math.sqrt(piece.up ** 2 + 20 * piece.start)) / 10;
      const time = Math.min(landing, t);
      m.position.set(time * piece.x, .055 + piece.start + piece.up * time - 5 * time ** 2, piece.z * time);
      m.rotation.set(piece.spin * time, i * 1.94 + time * 4, .7 * time * piece.spin);
      m.scale.setScalar(piece.scale);
      m.updateMatrix();
      this.chips.setMatrixAt(i, m.matrix);
    });
    this.chips.instanceMatrix.needsUpdate = true;
    this.dust.scale.setScalar(.8 + 2.4 * t);
    this.dust.position.set(.24 * t, .51 + .42 * t, 0);
    this.dust.material.opacity = .8 * Math.max(0, 1 - t);
    return t < 1;
  }

  dispose() {
    this.root.removeFromParent();
    this.chips.dispose();
    this.chips.geometry.dispose();
    this.chips.material.dispose();
    this.dust.material.dispose();
  }
}
