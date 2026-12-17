import { Gestures } from "../gestures";
import { MathUtils, PerspectiveCamera } from "three";

const MIN_DISTANCE = 6;
const MAX_DISTANCE = 22;
const MIN_PITCH = 22;
const MAX_PITCH = 85;

/**
 * Orbits the camera around the active level of the base.
 * Drag turns, wheel and pinch zoom, a tap or click without dragging is reported via onClick.
 */
export class BaseCamera {
  yaw = 35;
  pitch = 55;
  distance = 13;
  targetDistance = 13;
  /** Height of the level being looked at; the view glides between levels. */
  targetY = 0;
  onCancel = () => {};
  onClick: (e: PointerEvent) => void = () => {};

  private y = 0;
  private readonly gestures: Gestures;

  constructor(private readonly camera: PerspectiveCamera, el: HTMLElement) {
    this.gestures = new Gestures(el, {
      click: e => this.onClick(e),
      zoom: factor => this.zoomBy(factor),
      secondary: () => this.onCancel(),
      drag: (dx, dy) => {
        this.yaw -= dx * .35;
        this.pitch = MathUtils.clamp(this.pitch + dy * .25, MIN_PITCH, MAX_PITCH);
      },
    });
  }

  get isDragging(): boolean {
    return this.gestures.dragging;
  }

  zoomBy(factor: number): void {
    this.targetDistance = MathUtils.clamp(this.targetDistance * factor, MIN_DISTANCE, MAX_DISTANCE);
  }

  turn(degrees: number): void {
    this.yaw += degrees;
  }

  update(dt: number): void {
    const k = Math.min(1, dt * 8);
    this.distance += (this.targetDistance - this.distance) * k;
    this.y += (this.targetY - this.y) * k;
    const p = this.pitch * MathUtils.DEG2RAD;
    const yw = this.yaw * MathUtils.DEG2RAD;
    this.camera.position.set(
      Math.sin(yw) * Math.cos(p) * this.distance,
      this.y + Math.sin(p) * this.distance,
      Math.cos(yw) * Math.cos(p) * this.distance,
    );
    this.camera.lookAt(0, this.y, 0);
  }
}
