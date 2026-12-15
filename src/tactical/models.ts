import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CoverLook } from "./map";

/** Bake each miniature into one geometry so its details share a draw call. */
class Model {
  private parts: BufferGeometry[] = [];

  part(geometry: BufferGeometry, color: string, x: number, y: number, z: number) {
    const rgb = new Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
    this.parts.push(geometry.translate(x, y, z));
  }

  box(color: string, w: number, h: number, d: number, x: number, y: number, z: number) {
    this.part(new BoxGeometry(w, h, d), color, x, y, z);
  }

  finish() {
    const geometry = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    return geometry;
  }
}

const steel = "#718494", rubber = "#212937", trim = "#a4b2b6";

export function streetProp(look: CoverLook, paint: string, size: number, height: number) {
  const m = new Model();
  if (look === "car" || look === "wreck") {
    const wreck = look === "wreck";
    m.box(paint, .98, .28, .58, 0, .26, 0);
    m.box(wreck ? rubber : "#547588", .57, .22, .5, -.04, .5, 0);
    m.box(paint, .51, .055, .51, -.04, .62, 0);
    m.box(paint, .042, .22, .52, .05, .5, 0);
    for (const side of [-1, 1]) {
      m.box(steel, .052, .08, .59, side * .48, .19, 0);
      for (const end of [-1, 1]) {
        m.part(new CylinderGeometry(.134, .134, .1, 10).rotateX(Math.PI / 2), rubber, end * .31, .14, side * .275);
        m.part(new CylinderGeometry(.071, .071, .105, 8).rotateX(Math.PI / 2), steel, end * .31, .14, side * .275);
        m.box(wreck ? rubber : end > 0 ? "#ffedb4" : "#e3462d", .035, .072, .13, end * .49, .33, side * .19);
      }
    }
  } else if (look === "bench") {
    for (const side of [-1, 1]) m.box(steel, .085, .35, .4, side * .32, .175, 0);
    for (const z of [-.16, 0, .16]) m.box(paint, .89, .06, .14, 0, .36, z);
    m.box(paint, .89, .24, .06, 0, .53, .19);
  } else {
    m.box(paint, size, height, size, 0, height / 2, 0);
    if (look === "crate") {
      for (const side of [-1, 1]) {
        m.box("#46382d", .065, height + .014, size + .012, side * .24, height / 2, 0);
        m.box("#ba925f", size + .018, .068, size + .02, 0, height / 2 + side * .29, 0);
      }
      m.box("#e6c884", .2, .12, .015, 0, .48, .41);
    } else if (look === "planter") {
      m.box(steel, size + .035, .075, size + .035, 0, height, 0);
      for (const x of [-.2, 0, .2]) m.part(new SphereGeometry(.235, 7, 4), x ? "#528352" : "#77994d", x, height + .08, 0);
    } else if (look === "barrier") {
      for (const x of [-.32, 0, .32]) m.box("#e9d8ad", .14, .05, size + .01, x, height, 0);
    } else {
      m.box(look === "bin" ? "#253e40" : trim, size + .02, .06, size + .02, 0, height, 0);
    }
  }
  return m.finish();
}

export function facade(kind: "wall" | "door", paint: string, height: number) {
  const m = new Model();
  const door = kind === "door";
  const s = door ? .88 : 1;
  m.box(paint, s, height - .07, s, 0, (height - .07) / 2, 0);
  m.box(door ? "#b47743" : trim, s, .075, s, 0, height - .037, 0);
  m.box(door ? "#382d28" : "#475060", s + .012, .14, s + .012, 0, .07, 0);
  if (door) {
    for (const side of [-1, 1]) {
      m.box("#e6b259", .13, .065, .92, side * .29, .48, 0);
      m.box("#e6b259", .92, .065, .13, 0, .48, side * .29);
    }
    m.box("#ffcd73", .64, .015, .095, 0, height + .01, 0);
  }
  return m.finish();
}

export function figure(alien: boolean, uniform: string, medic: boolean) {
  const m = new Model();
  const dark = alien ? "#283145" : "#253649";
  const skin = alien ? uniform : "#cb9776";
  for (const side of [-1, 1]) {
    const stride = side * .066;
    m.box(dark, .138, .48, .16, side * .103, .325, stride);
    m.box(rubber, .155, .15, .23, side * .103, .086, stride - .025);
    m.box(uniform, .134, .265, .18, side * .235, .89, 0);
    m.box(dark, .125, .14, .31, side * .22, .77, -.12);
    m.box(skin, .11, .112, .12, side * .208, .77, -.29);
    m.box(alien ? "#83ebd6" : trim, .14, .05, .184, side * .235, .93, 0);
  }
  m.part(new CylinderGeometry(.235, .173, .53, 8), uniform, 0, .804, 0);
  m.box(dark, .38, .1, .32, 0, .58, 0);
  m.box(dark, .31, .39, .14, 0, .845, .177);
  m.box(uniform, .27, .21, .07, 0, .86, .256);
  if (alien) {
    m.part(new SphereGeometry(.23, 10, 7).scale(1, 1.32, 1.1), skin, 0, 1.325, -.05);
    for (const sign of [-1, 1]) {
      m.part(new CylinderGeometry(.038, .095, .45, 6).rotateX(.55), dark, sign * .15, 1.165, .235);
    }
  } else {
    m.part(new SphereGeometry(.163, 10, 7), skin, 0, 1.19, -.02);
    m.part(new SphereGeometry(.183, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), uniform, 0, 1.225, -.012);
    m.box(dark, .31, .044, .22, 0, 1.23, -.135);
    m.box(rubber, .078, .08, .47, .174, .82, -.35);
    if (medic) {
      m.box("#d83f38", .18, .025, .054, 0, 1.41, 0);
      m.box("#d83f38", .054, .025, .18, 0, 1.41, 0);
    }
  }
  return m.finish();
}
