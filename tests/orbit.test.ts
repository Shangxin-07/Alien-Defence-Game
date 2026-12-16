import { expect, it, vi } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { latLonToVector, overlayTransform } from "../src/geoscape/geo";
import { OrbitView } from "../src/geoscape/orbitView";

it("projects labels at the current drag position before the globe renders", () => {
  const listeners = new Map<string, (e: Partial<PointerEvent>) => void>();
  const canvas = {
    addEventListener: listeners.set.bind(listeners),
    clientHeight: 800,
    setPointerCapture: vi.fn(),
    classList: { add: vi.fn() },
  } as unknown as HTMLElement;
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }), addEventListener: vi.fn() });
  try {
    const camera = new PerspectiveCamera(40, 1.5, .05, 100);
    const view = new OrbitView(camera, canvas);
    view.update(0, 0);
    camera.updateMatrixWorld();
    listeners.get("pointerdown")!({ pointerId: 1, clientX: 400, clientY: 300 });
    for (const clientX of [560, 720, 640, 270]) {
      listeners.get("pointermove")!({ pointerId: 1, clientX, clientY: 360 });
      view.update(1/60, performance.now());
      const centre = latLonToVector(view.lat, view.lon, 1.002).project(camera);
      expect(centre.x).toBeCloseTo(0, 8);
      expect(centre.y).toBeCloseTo(0, 8);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it("aligns label positions to display pixels at different zoom levels", () => {
  const centre = new Vector3(0,0,0);
  expect(overlayTransform(centre,801,601,1)).toBe("translate(401px, 301px)");
  expect(overlayTransform(centre,801,601,1.25)).toBe("translate(400.8px, 300.8px)");
  expect(overlayTransform(centre,801,601,2)).toBe("translate(400.5px, 300.5px)");
});
