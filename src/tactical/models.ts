import type { Unit } from "./battle";
import { hashText } from "./random";
import { DISTRICTS } from "./district";
import type { RaceId } from "./aliens";
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, SphereGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CoverLook, TacMap } from "./map";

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

export function streetProp(look: CoverLook, paint: string, size: number, height: number, ambulance = false) {
  const m = new Model();
  if (look === "car" || look === "wreck") {
    const wreck = look === "wreck";
    // A compact saloon on a 3 × 2 footprint. Local +X is the bonnet.
    if (ambulance && !wreck) {
      m.box("#e8eae2",1.84,.96,1.39,-.48,1.132,0);
      for (const s of [-1,1]) {
        m.box("#e45238",1.83,.111,.022,-.48,.813,s*.7);
        m.box("#008575",.39,.114,.026,-.48,1.24,s*.7);
        m.box("#008575",.114,.39,.027,-.48,1.24,s*.7);
        m.box("#56c9ff",.112,.09,.34,.312,1.662,s*.35);
      }
      m.box("#008575",.47,.03,.12,-.61,1.613,0);
      m.box("#008575",.12,.031,.47,-.61,1.613,0);
    }
    const glass = wreck ? "#241f1c" : "#405e70";
    m.box(rubber, 2.56, .18, 1.23, 0, .255, 0);
    m.box(paint, 2.86, .395, 1.39, 0, .488, 0);
    m.box(paint, 2.71, .068, 1.32, 0, .7, 0);
    m.box(glass, 1.31, .342, 1.225, -.14, .88, 0);
    m.box(paint, 1.34, .068, 1.275, -.14, 1.077, 0);
    for (const side of [-1, 1]) {
      m.part(new BoxGeometry(.074, .47, 1.195).rotateZ(side * .7), glass, -.14 + side * .79, .877, 0);
      m.box(steel, .072, .093, 1.43, side * 1.425, .336, 0);
      m.box(rubber, .04, .13, .63, side * 1.435, .52, 0);
      m.box(steel, .038, .078, .31, side * 1.467, .39, 0);
      m.box(paint, .084, .35, .035, -.17, .88, side * .612);
      m.box(rubber, 2.68, .04, .025, 0, .46, side * .7);
      if (!wreck) m.box(paint, .16, .085, .143, .49, .785, side * .719);
      for (const end of [-1, 1]) {
        m.part(new CylinderGeometry(.248, .248, .16, 16).rotateX(Math.PI / 2), rubber, end * .94, .25, side * .669);
        m.part(new CylinderGeometry(.136, .136, .17, 12).rotateX(Math.PI / 2), wreck ? rubber : steel, end * .94, .25, side * .672);
        m.box(wreck ? rubber : end > 0 ? "#ffedb4" : "#e3462d", .04, .116, .267, end * 1.43, .586, side * .505);
        m.box(steel, .108, .024, .025, -.407 + end * .34, .632, side * .7);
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
  const g = m.finish();
  if (look === "barrier") g.scale(1, 1.15, .33);
  if (look === "parapet") g.scale(1, 1.65, .18);
  if (look === "bench") g.scale(1.1, 1.04, 1);
  return g;
}

/** Neighbours N/E/S/W form a four-bit mask. Corners and T joins meet at the tile centre. */
export function wallPanel(paint: string, height: number, mask: number) {
  const m = new Model();
  const segment = (x: number, z: number, w: number, d: number) => {
    m.box(paint, w, height - .045, d, x, (height - .045) / 2, z);
    m.box(trim, w + .008, .045, d + .008, x, height - .0225, z);
    m.box("#475060", w + .012, .095, d + .012, x, .0475, z);
  };
  const through = mask === 0 ? 10 : (mask & (mask - 1)) === 0 ? (mask & 5 ? 5 : 10) : mask;
  if (through & 10) {
    const west = through & 8 ? -.5 : -.082, east = through & 2 ? .5 : .082;
    segment((west + east) / 2, 0, east - west, .164);
  }
  if (through & 5) {
    const north = through & 1 ? -.5 : .082, south = through & 4 ? .5 : -.082;
    segment(0, (north + south) / 2, .164, south - north);
  }
  return m.finish();
}

export function doorway(frame: boolean, height: number) {
  const m = new Model();
  if (frame) {
    for (const side of [-1,1]) m.box("#574235", .091, 1.666, .19, side * .455, .833, 0);
    m.box("#574235", 1, .081, .19, 0, 1.695, 0);
    m.box("#849099", 1, height - 1.735, .16, 0, (height + 1.735) / 2, 0);
    m.box("#ffcb70", .4, .026, .2, 0, 1.72, 0);
  } else {
    m.box("#925937", .806, 1.63, .056, 0, .825, 0);
    m.box("#b77a4d", .635, .59, .069, 0, 1.175, 0);
    m.box("#794427", .635, .48, .069, 0, .423, 0);
    m.box("#e6b259", .133, .034, .146, .282, .785, 0);
  }
  return m.finish();
}

export function appearance(name: string) {
  const h = hashText(name);
  return {
    skin: ["#f2bd98","#d99b71","#b87751","#955836","#74432e","#573321"][h % 6],
    hair: ["#251c1c","#32231b","#663c28","#a45832","#cd9c5f","#a5a1a3"][(h >>> 8) % 6],
    style: (h >>> 16) % 5,
    glasses: (h >>> 22) % 5 === 0,
    accent: ["#fbb958","#6ff0cb","#d28eff","#f57967","#8acaff"][(h >>> 24) % 5],
  };
}

/** Built around a local neck pivot, so looking around never changes game facing. */
export function soldierHead(name: string, medic: boolean) {
  const { skin, hair, style, glasses } = appearance(name);
  const m = new Model();
  m.part(new SphereGeometry(.161,12,9),skin,0,.128,-.021);
  m.box(skin,.045,.05,.042,0,.113,-.174);
  for (const side of [-1,1]) {
    m.box(skin,.034,.072,.049,side*.158,.117,-.019);
    m.box(glasses ? "#263245" : rubber,glasses ? .103 : .024,glasses ? .054 : .026,.022,side*.067,.148,-.169);
    m.box(hair,.062,.014,.014,side*.066,.192,-.154);
  }
  if (glasses) m.box(steel,.046,.012,.014,0,.154,-.17);
  m.part(new SphereGeometry(.173,12,7,0,Math.PI*2,0,style === 0 ? .94 : 1.34),hair,0,.134,-.018);
  if (style === 1 || style === 2) {
    m.box(hair,.25,.21,.1,0,.12,.102);
    if (style === 1) m.part(new SphereGeometry(.09,8,6),hair,0,.209,.169);
    else m.box(hair,.104,.32,.107,0,.033,.17);
  } else if (style === 3) {
    for (let x=-1; x<=1; x++) m.part(new SphereGeometry(.089,7,6),hair,x*.097,.243-.02*Math.abs(x),-.037);
  } else if (style === 4) m.box(hair,.26,.055,.208,0,.26,-.053);
  if (medic) {
    m.box("#e7eee9",.354,.074,.26,0,.233,-.015);
    m.box("#e45141",.097,.026,.027,0,.235,-.151);
    m.box("#e45141",.026,.071,.028,0,.235,-.151);
  }
  return m.finish();
}

export function figure(race: RaceId | null, uniform: string, medic: boolean, unit?: Unit) {
  if (race) return alienFigure(race, uniform);
  const m = new Model();
  const dark = "#253649";
  const { skin, accent } = appearance(unit?.name ?? "");
  const pack = unit?.tools.some(t => t.tool.kind === "medkit");
  const heavy = unit?.worn === "bodyArmour";
  for (const side of [-1, 1]) {
    m.box(uniform, .134, .265, .18, side * .235, .89, 0);
    m.box(dark, .125, .14, .31, side * .22, .77, -.12);
    m.box(skin, .11, .112, .12, side * .208, .77, -.29);
    m.box(side === 1 ? accent : trim, .14, .05, .184, side * .235, .93, 0);
    if (heavy) m.box("#3a4652", .183, .121, .235, side * .231, 1, 0);
  }
  m.part(new CylinderGeometry(.235, .173, .53, 8), uniform, 0, .804, 0);
  m.box(dark, .38, .1, .32, 0, .58, 0);
  if (unit?.worn) {
    const vest = heavy ? "#344552" : unit.worn === "stabVest" ? "#182b40" : "#84623a";
    m.box(vest, .403, .352, .388, 0, .846, 0);
    for (const y of [.727,.811,.895]) m.box("#53626b", .336, .035, .024, 0,y,-.202);
    m.box(accent, .11, .03, .023, -.097,.966,-.202);
  }
  if (pack || medic || unit?.clips) {
    m.box(pack ? "#e6e9db" : dark, .323, .385, .175, 0,.836,.243);
    m.box(pack ? "#be3d32" : uniform, .244, .174, .057, 0,.84,.346);
    if (pack) {
      m.box("#fef7e1",.133,.04,.017,0,.84,.384);
      m.box("#fef7e1",.04,.133,.017,0,.84,.384);
    }
  } else m.box(accent,.247,.061,.039,0,.9,.213);
  if (unit?.tools.some(t => t.tool.kind === "stun")) m.box(rubber,.052,.315,.06,-.199,.53,.16);
  if (unit?.weapon) {
    const long = !unit.weapon.id.toLowerCase().includes("pistol");
    m.box(unit.weapon.alien ? "#609784" : rubber, .078, .08, long ? .57 : .286, .174,.82,-.35);
  }
  if (!unit) m.part(soldierHead("Recruit",medic),skin,0,1.06,0);
  return m.finish();
}

export function bystander(index: number) {
  const m = new Model();
  const coat = ["#df8750", "#d1be65", "#ad7cbb"][index % 3];
  const skin = ["#ae6c49","#e2a578","#78452e"][index % 3];
  m.box(coat,.387,.53,.284,0,.823,0);
  m.box("#f6d9ac",.34,.086,.31,0,1.048,0);
  m.part(new SphereGeometry(.157,10,8),skin,0,1.211,-.038);
  m.part(new SphereGeometry(.17,10,8,0,Math.PI*2,0,1.54),"#392921",0,1.23,-.018);
  for (const s of [-1,1]) {
    m.box(coat,.103,.326,.167,s*.217,.855,0);
    m.part(new BoxGeometry(.104,.12,.285).rotateX(-.26),skin,s*.173,.718,-.116);
  }
  return m.finish();
}

/** Interior variants occupy the same tile as the existing bench or crate. */
type Furniture = "desk" | "sofa" | "shelves" | "crops" | typeof DISTRICTS[keyof typeof DISTRICTS]["prop"];

export function furnitureAt(map: TacMap, i: number): Furniture | undefined {
  const look = map.look[i];
  if (map.district === "crash" && map.ground[i] === "rubble" && look === "crate") return "hull fragment";
  if (map.district === "rural" && map.ground[i] === "verge") {
    if (look === "planter") return "crops";
    if (look === "crate") return "hay bale";
  }
  if (map.ground[i] !== "floor") return;
  if (map.at(i).z === 0 && (look === "crate" || look === "bench")) {
    if (map.district === "homes" && look === "bench" && i % 2) return "bed";
    if (map.district === "rural" && look === "bench") return "bed";
    if (map.district === "hospital" || map.district === "market" ||
        (map.district === "lab" || map.district === "works") && i % 4 !== 0) return DISTRICTS[map.district].prop;
  }
  if (map.look[i] === "bench") return "sofa";
  if (map.look[i] === "crate") return i % 3 === 1 ? "shelves" : "desk";
}

export function furniture(kind: Furniture) {
  const m = new Model();
  if (kind === "bed" || kind === "hospital bed") {
    const ward = kind === "hospital bed";
    m.box(ward ? steel : "#83573b", .94, .25, .57, 0, .175, 0);
    m.box("#e4e4d8", .94, .1, .6, 0, .344, 0);
    m.box(ward ? "#58a99e" : "#b16459", .62, .079, .61, .15, .419, 0);
    m.box("#fff3d8", .208, .103, .45, -.323, .44, 0);
    for (const x of [-.465,.465]) m.box(ward ? steel : "#73452c", .038, .55, .61, x, .305, 0);
    if (ward) {
      m.box(trim, .032, 1.17, .032, -.4, .59, -.32);
      m.box("#9cf1f4", .12, .204, .063, -.335, 1, -.32);
    }
  } else if (kind === "produce stand") {
    m.box("#7e5434", .9, .46, .56, 0,.23,0);
    for (const z of [-.19,0,.19]) {
      m.box("#c99457", .92, .095, .19,0,.58-z,z);
      for (let j=0; j<6; j++) m.part(new SphereGeometry(.077,7,5), z < 0 ? "#78ba62" : z ? "#e85038" : "#ffbf42", j*.145-.36,.67-z,z);
    }
  } else if (kind === "compressor") {
    m.box("#394654",.92,.15,.79,0,.075,0);
    m.part(new CylinderGeometry(.267,.267,.78,12).rotateZ(Math.PI/2), "#d48930",0,.414,0);
    for (const x of [-.31,.31]) m.box(steel,.052,.53,.51,x,.427,0);
    m.box("#445769",.46,.211,.31,0,.77,0);
    for (let j=0;j<5;j++) m.box(rubber,.037,.155,.328,j*.075-.15,.78,0);
  } else if (kind === "sample tank") {
    m.part(new CylinderGeometry(.277,.277,.925,12),"#3697b9",0,.66,0);
    for (const y of [.166,1.125]) {
      m.part(new CylinderGeometry(.35,.35,.15,12),rubber,0,y,0);
      m.part(new CylinderGeometry(.353,.353,.035,12),"#79fcfa",0,y+.026,0);
    }
    m.box("#aaffff",.045,.74,.56,.06,.65,0);
    m.box(steel,.68,.1,.68,0,.05,0);
  } else if (kind === "hay bale") {
    m.part(new CylinderGeometry(.361,.361,.76,12).rotateZ(Math.PI/2),"#daaa50",0,.364,0);
    for (const x of [-.22,.22]) m.part(new CylinderGeometry(.366,.366,.035,12).rotateZ(Math.PI/2),"#996839",x,.364,0);
  } else if (kind === "crops") {
    for (const x of [-.24,0,.24]) for (const z of [-.26,.12,.33]) {
      m.part(new ConeGeometry(.131,.68+x,5),"#a7b343",x,.34+x/2,z);
      m.box("#f2bf52",.064,.18,.06,x,.647+x,z);
    }
  } else if (kind === "hull fragment") {
    for (const side of [-1,1]) {
      m.part(new BoxGeometry(.425,.8,.76).rotateZ(side*.39),"#554563",side*.218,.4,0);
      m.part(new BoxGeometry(.28,.065,.77).rotateZ(side*.39),"#86ffba",side*.229,.41,0);
    }
    m.part(new SphereGeometry(.241,8,5),"#a0ff9c",0,.61,0);
  } else if (kind === "desk") {
    m.box("#c09164", .94, .07, .56, 0, .46, 0);
    for (const side of [-1, 1]) m.box("#654936", .195, .43, .49, side * .342, .215, 0);
    m.box(steel, .055, .164, .05, .145, .565, -.12);
    m.box(rubber, .39, .24, .05, .145, .69, -.12);
    m.box("#77bfcc", .35, .201, .012, .145, .69, -.091);
    m.box(steel, .27, .023, .117, .145, .51, .112);
    m.part(new BoxGeometry(.19, .028, .24).rotateY(.36), "#e4dabd", -.26, .51, .09);
  } else if (kind === "sofa") {
    m.box("#29383e", .89, .19, .56, 0, .138, 0);
    m.box("#467881", .88, .425, .15, 0, .399, -.23);
    for (const side of [-1, 1]) {
      m.box("#73a59e", .33, .105, .44, side * .174, .276, .07);
      m.box("#416877", .105, .3, .535, side * .409, .3, .01);
    }
  } else {
    m.box("#643e30", .845, .803, .3, 0, .402, -.083);
    for (let j = 0; j < 3; j++) {
      m.box("#cf9c68", .89, .048, .47, 0, .083 + .34 * j, 0);
      if (j < 2) for (let b = 0; b < 6; b++) {
        const h = .165 + ((b + j) % 3) * .05;
        m.box(["#bb753b","#579899","#b34433","#e0c798"][(b + j) % 4], .095, h, .15,
          -.32 + b * .125, .105 + .34 * j + h / 2, .14);
      }
    }
  }
  return m.finish().scale(1.045, kind === "desk" ? 1.2 : kind === "sofa" ? 1.1 : 1.36, 1.05);
}

export function clinicSign(quarter: number) {
  const m = new Model();
  m.box("#183842",.62,.63,.09,0,1.55,.16);
  m.box("#76ffbd",.46,.14,.034,0,1.55,.22);
  m.box("#76ffbd",.14,.46,.035,0,1.55,.22);
  return m.finish().rotateY(quarter * Math.PI / 2);
}

/** Local +Z faces the street. Striped canvas and a small illuminated fascia. */
export function storefront(teal: boolean, quarter: number) {
  const m = new Model();
  const accent = teal ? "#36c4bc" : "#d54837";
  for (let j = 0; j < 7; j++) {
    const x = (j - 3) / 7;
    const color = j % 2 ? "#ffdc9c" : accent;
    m.part(new BoxGeometry(1 / 7, .036, .575).rotateX(.31), color, x, 1.015, .388);
    m.box(color, 1 / 7, .104, .046, x, .886, .65);
  }
  m.box(rubber, .96, .195, .115, 0, 1.14, .1);
  m.box(accent, .855, .115, .02, 0, 1.14, .163);
  for (const x of [-.31, -.165, -.024, .155, .26]) m.box("#fff3c4", .072, .08, .018, x, 1.14, .176);
  return m.finish().translate(0, .66, 0).rotateY(quarter * Math.PI / 2);
}

export function streetDetail(kind: "drain" | "papers" | "mat") {
  const m = new Model();
  if (kind === "drain") {
    m.box("#162432", .39, .012, .64, .163, 0, 0);
    for (let i = -3; i <= 3; i++) m.box(steel, .37, .012, .031, .163, .009, i * .084);
  } else if (kind === "papers") {
    for (let i = 0; i < 4; i++) m.part(new BoxGeometry(.132, .006, .181).rotateY(1.26 * i),
      ["#e4d0ab", "#9fa9b1", "#af6747", "#c2b99e"][i], .26 * Math.sin(i * 2), i * .003, .29 * Math.cos(i * 2));
  } else {
    m.box("#663836", .94, .008, .86, 0, 0, 0);
    for (const x of [-.38,.38]) m.box("#cd9a58", .042, .008, .84, x, .006, 0);
  }
  return m.finish();
}

function alienFigure(race: RaceId, color: string) {
  const m = new Model();
  const plate = "#30394c";
  const brute = race === "brute";
  const shade = race === "shade";
  m.part(new CylinderGeometry(brute ? .316 : .174, brute ? .226 : .113, .55, 7), plate, 0, .806, 0);
  if (brute) {
    m.part(new SphereGeometry(.264, 8, 6).scale(1, .84, .96), color, 0, 1.19, -.102);
    for (let i = 0; i < 3; i++) m.box(color, .49 + .04 * i, .11, .5, 0, .705 + .132 * i, 0);
    for (const sign of [-1, 1]) {
      m.part(new SphereGeometry(.19, 7, 5), color, sign * .31, 1.006, .012);
      m.box(plate, .195, .44, .2, sign * .321, .768, -.037);
      m.box("#bb663e", .23, .18, .27, sign * .32, .618, -.175);
      m.part(new CylinderGeometry(.026, .094, .27, 6).rotateZ(-sign * .31), trim, sign * .341, 1.206, .032);
    }
  } else if (shade) {
    m.part(new SphereGeometry(.285, 8, 6).scale(1, .93, 1.22), color, 0, 1.17, -.112);
    m.part(new CylinderGeometry(.21, .345, .57, 7), "#435c86", 0, .766, .026);
    for (const sign of [-1, 1]) {
      m.part(new CylinderGeometry(.006, .102, .668, 5).rotateX(.69).rotateZ(-.54 * sign),
        color, sign * .255, 1.215, .214);
      m.part(new CylinderGeometry(.074, .033, .524, 6).rotateX(.69), "#799dcc", sign * .235, .78, -.17);
    }
  } else {
    m.part(new CylinderGeometry(.09, .125, .32, 6), color, 0, 1.16, 0);
    m.part(new SphereGeometry(.226, 10, 7).scale(1, 1.39, 1.15), color, 0, 1.4, -.061);
    for (const sign of [-1, 1]) {
      m.part(new CylinderGeometry(.074, .052, .594, 6).rotateX(.25), color, sign * .205, .786, -.053);
      m.part(new CylinderGeometry(.059, .031, .332, 6).rotateX(1.88), plate, sign * .197, .565, -.286);
      m.part(new CylinderGeometry(.018, .059, .457, 5).rotateX(.88), color, sign * .121, 1.166, .227);
    }
  }
  return m.finish();
}
