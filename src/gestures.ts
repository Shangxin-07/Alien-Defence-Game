interface Controls {
  start?(): void;
  end?(): void;
  drag(dx: number, dy: number, dt: number, e: PointerEvent): void;
  zoom(factor: number): void;
  click(e: PointerEvent): void;
  secondary?(e: PointerEvent): void;
  immediate?: boolean;
}

/** Pointer capture, pinch and click discrimination shared by all three cameras. */
export class Gestures {
  private points = new Map<number, { x: number; y: number; t: number }>();
  private movement = 0;
  private span = 0;

  get active() { return this.points.size > 0; }
  get dragging() { return this.active && this.movement >= 6; }

  constructor(el: HTMLElement, controls: Controls) {
    const separation = () => {
      const [a, b] = this.points.values();
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    };
    el.addEventListener("pointerdown", e => {
      el.setPointerCapture(e.pointerId);
      if (!this.active) this.movement = 0;
      this.points.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
      if (this.points.size === 2) {
        this.span = separation();
        this.movement = 6; // A two-finger tap must never place a room or fire.
      }
      controls.start?.();
    });
    el.addEventListener("pointermove", e => {
      const p = this.points.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      const now = performance.now(), dt = Math.max(1, now - p.t);
      p.x = e.clientX;
      p.y = e.clientY;
      p.t = now;
      if (this.points.size === 2) {
        const distance = separation();
        controls.zoom(this.span / distance);
        this.span = distance;
        return;
      }
      if (this.points.size > 2) return;
      this.movement += Math.abs(dx) + Math.abs(dy);
      if (!controls.immediate && !this.dragging) return;
      el.classList.add("dragging");
      controls.drag(dx, dy, dt, e);
    });
    const release = (e: PointerEvent) => {
      if (!this.points.delete(e.pointerId)) return;
      if (this.points.size === 2) this.span = separation();
      if (this.active) return;
      el.classList.remove("dragging");
      if (this.movement < 6 && e.type === "pointerup") {
        if (e.button === 0) controls.click(e);
        else if (e.button === 2) controls.secondary?.(e);
      }
      controls.end?.();
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
    if (controls.secondary) el.addEventListener("contextmenu", e => e.preventDefault());
    el.addEventListener("wheel", e => {
      e.preventDefault();
      controls.zoom(Math.exp(e.deltaY * .0012));
    }, { passive: false });
  }
}
