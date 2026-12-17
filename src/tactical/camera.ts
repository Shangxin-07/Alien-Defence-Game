import { Gestures } from "../gestures";
import { MathUtils, PerspectiveCamera, Vector3 } from "three";

const MIN_DISTANCE = 9;
const MAX_DISTANCE = 48;

/**
 * Looks down on the battlefield at an angle. Drag pans, the turn buttons or Q/E rotate,
 * wheel and pinch zoom. A click or tap without dragging is reported via onClick.
 */
export class TacticalCamera {
  yaw = 0;
  targetYaw = 0;
  pitch = 58;
  distance = 22;
  targetDistance = 22;
  readonly focus = new Vector3();
  readonly targetFocus = new Vector3();
  onClick: (e: PointerEvent) => void = () => {};
  onTurn: (e: PointerEvent) => void = () => {};
  /** Keeps the focus on the map. */
  bounds = 20;
  /** Panning from held keys: forward and right, each −1, 0 or 1. */
  readonly drive = { forward: 0, right: 0 };
  /** Goes up whenever the player moves the view themselves, so the action camera can back off. */
  touched = 0;

  private readonly gestures: Gestures;

  constructor(private readonly camera: PerspectiveCamera, el: HTMLElement) {
    this.gestures = new Gestures(el, {
      click: e => this.onClick(e),
      zoom: factor => this.zoomBy(factor),
      secondary: e => this.onTurn(e),
      drag: (dx, dy, _dt, e) => {
        this.touched++;
        if (e.buttons & 2) this.targetYaw = this.yaw = this.yaw - dx * .35;
        else this.pan(dx, dy);
      },
    });
  }

  get isDragging(): boolean {
    return this.gestures.dragging;
  }

  zoomBy(factor: number): void {
    this.touched++;
    this.targetDistance = MathUtils.clamp(this.targetDistance * factor, MIN_DISTANCE, MAX_DISTANCE);
  }

  turn(degrees: number): void {
    this.touched++;
    this.targetYaw += degrees;
  }

  lookAt(x: number, z: number, snap = false): void {
    this.targetFocus.set(x, this.height, z);
    if (snap) this.focus.copy(this.targetFocus);
  }

  /** Swings over to look at a point from this far away, without counting as the player's doing. */
  frame(x: number, z: number, distance: number): void {
    this.targetFocus.set(MathUtils.clamp(x, -this.bounds, this.bounds), this.height, MathUtils.clamp(z, -this.bounds, this.bounds));
    this.targetDistance = MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
  }

  /** How high the level being looked at is: the view rises and sinks with it. */
  height = 0;
  setHeight(y: number): void {
    this.height = y;
    this.targetFocus.y = y;
  }

  update(dt: number): void {
    if (this.drive.forward || this.drive.right) {
      this.touched++;
      // Relative to the view: forward is away from the camera. Faster when zoomed out.
      const step = dt * this.distance * 0.9;
      const yw = this.yaw * MathUtils.DEG2RAD;
      const b = this.bounds;
      const f = this.drive.forward;
      const r = this.drive.right;
      this.targetFocus.x = MathUtils.clamp(this.targetFocus.x + (-Math.sin(yw) * f + Math.cos(yw) * r) * step, -b, b);
      this.targetFocus.z = MathUtils.clamp(this.targetFocus.z + (-Math.cos(yw) * f - Math.sin(yw) * r) * step, -b, b);
    }
    const k = Math.min(1, dt * 7);
    this.distance += (this.targetDistance - this.distance) * k;
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.focus.lerp(this.targetFocus, k);
    const p = this.pitch * MathUtils.DEG2RAD;
    const yw = this.yaw * MathUtils.DEG2RAD;
    this.camera.position.set(
      this.focus.x + Math.sin(yw) * Math.cos(p) * this.distance,
      Math.sin(p) * this.distance,
      this.focus.z + Math.cos(yw) * Math.cos(p) * this.distance,
    );
    this.camera.lookAt(this.focus);
  }

  private pan(dx: number, dy: number) {
    // Screen drag moves the ground under the pointer, scaled to the zoom.
    const s = this.distance / 650;
    const yw = this.yaw * MathUtils.DEG2RAD;
    const right = { x: Math.cos(yw), z: -Math.sin(yw) };
    const fwd = { x: -Math.sin(yw), z: -Math.cos(yw) };
    const b = this.bounds;
    this.targetFocus.x = MathUtils.clamp(this.targetFocus.x - (right.x * dx - fwd.x * dy) * s, -b, b);
    this.targetFocus.z = MathUtils.clamp(this.targetFocus.z - (right.z * dx - fwd.z * dy) * s, -b, b);
    this.focus.copy(this.targetFocus);
  }
}
