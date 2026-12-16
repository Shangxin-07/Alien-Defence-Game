import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, SphereGeometry } from "three";
import type { Resident } from "./activity";
import type { Item, ItemStatus } from "./layout";
import { ROOMS } from "./rooms";

type Tick = (seconds: number) => void;
const steel = "#77939e", dark = "#233341", white = "#dfe9dd", gold = "#ffbb43", cyan = "#71fcf1";
const cube = new BoxGeometry().toNonIndexed();
const barrel = new CylinderGeometry(.5,.5,1,12).toNonIndexed();
const globe = new SphereGeometry(.5,12,8).toNonIndexed();

/** Batch the small pieces of each rigid assembly into one coloured mesh. */
class Parts {
  private vertices: number[] = [];
  private colors: number[] = [];

  add(color: string, x: number, y: number, z: number, w: number, h: number, d: number, shape = cube, yaw = 0) {
    const c = new Color(color), pos = shape.attributes.position;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (let i=0; i<pos.count; i++) {
      const u = pos.getX(i)*w, v = pos.getZ(i)*d;
      this.vertices.push(x+u*cos+v*sin,y+pos.getY(i)*h,z+v*cos-u*sin);
      this.colors.push(c.r,c.g,c.b);
    }
  }

  mesh(name: string, lit = true) {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new Float32BufferAttribute(this.vertices,3));
    geo.setAttribute("color", new Float32BufferAttribute(this.colors,3));
    geo.computeVertexNormals();
    const mesh = new Mesh(geo,new MeshLambertMaterial({vertexColors:true,color:lit ? 0xffffff : 0x888d98}));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = name;
    return mesh;
  }
}

function worker(person: Resident, x: number, z: number, floor: number, yaw: number, ticks: Tick[]) {
  const body = new Parts(), arm = new Parts();
  const builder = person.duty === "building", scientist = person.duty === "research";
  const shirt = builder ? "#ff922e" : scientist ? white : person.duty === "recovery" ? "#6bbed1" : "#60856c";
  const skin = ["#9e6849","#f2b785","#774934","#d79868"][person.id%4];
  const root = new Group();
  root.name = "staff-"+person.id;
  root.position.set(x,floor,z);
  root.rotation.y = yaw;
  const legs = [-1,1].map(side => {
    const leg = new Parts();
    leg.add(dark,0,-.059,0,.058,.118,.08);
    leg.add("#172229",0,-.097,-.019,.065,.043,.11);
    const foot = leg.mesh("leg");
    foot.position.set(.038*side,.118,0);
    root.add(foot);
    return foot;
  });
  body.add(shirt,0,.179,0,.147,.143,.102);
  body.add(skin,0,.299,0,.121,.116,.116);
  body.add(builder ? gold : "#3d302c",0,.355,.005,.143,.044,.135);
  if (builder) {
    body.add(gold,0,.333,-.024,.152,.017,.17);
    body.add("#ffe28b",0,.154,0,.15,.024,.109);
  } else if (scientist) body.add(dark,0,.307,-.059,.122,.024,.01);
  body.add(shirt,-.091,.18,-.021,.045,.108,.057);
  arm.add(shirt,0,-.042,0,.048,.105,.052);
  arm.add(skin,0,-.11,0,.046,.039,.05);
  if (builder) {
    arm.add("#bc9265",0,-.11,-.038,.02,.022,.13);
    arm.add(steel,0,-.11,-.107,.07,.041,.036);
  }
  const torso = body.mesh("uniform"), hand = arm.mesh("arm");
  hand.position.set(.091,.222,-.006);
  torso.add(hand);
  root.add(torso);
  const phase = person.id*2.39;
  const pose = (t: number) => {
    const beat = Math.sin(t*(builder ? 5 : 2.8)+phase);
    hand.rotation.x = builder ? 1.25+.85*beat : scientist ? 1.24+.19*beat : .13+.1*beat;
    torso.rotation.x = builder ? -.11+.075*beat : -.03+.016*beat;
    torso.rotation.y = Math.sin(t*1.25+phase)*.14;
    torso.scale.y = 1+.014*beat;
  };
  pose(0);
  ticks.push(pose);
  return { root, legs };
}

/** Local coordinates have the entrance at +Z. Rectangular rooms turn as a unit. */
export function furnish(it: Item, status: ItemStatus, progress: number, people: Resident[], ticks: Tick[]) {
  const def = ROOMS[it.type], root = new Group(), parts = new Parts();
  const add = parts.add.bind(parts);
  const online = status === "online", building = status === "building";
  const w = def.w, d = def.h, rim = def.color, deck = .105;
  root.name = it.type;
  if (it.w !== w) root.rotation.y = Math.PI/2;
  const moving = (p: Parts, name: string, x: number, y: number, z: number, animate: (m: Mesh,t: number) => void) => {
    const mesh = p.mesh(name,online);
    mesh.position.set(x,y,z);
    root.add(mesh);
    if (online) ticks.push(t => animate(mesh,t+it.uid*.39));
    return mesh;
  };
  const consoleAt = (x: number,z: number) => {
    add(dark,x,.243,z,.37,.275,.25);
    add(steel,x,.391,z,.4,.035,.27);
    add(dark,x,.502,z-.065,.31,.19,.055);
    add(online ? cyan : steel,x,.507,z-.034,.256,.123,.009);
    add(white,x,.418,z+.064,.19,.012,.069);
  };
  const crate = (x: number,y: number,z: number) => {
    add("#b1814d",x,y,z,.33,.235,.28);
    for (const side of [-1,1]) add("#563f31",x+.105*side,y,z,.027,.243,.288);
    add("#ffe3ae",x,y,z+.141,.112,.061,.009);
  };
  const bed = (x: number,z: number,medical: boolean) => {
    add(dark,x,.177,z,.43,.142,.655);
    add(white,x,.26,z,.408,.082,.644);
    add(medical ? "#54bdd1" : "#91a26e",x,.313,z+.09,.411,.055,.457);
    add("#fff5db",x,.329,z-.215,.315,.075,.15);
    if (medical) {
      add("#d43742",x,.344,z+.11,.17,.01,.047);
      add("#d43742",x,.345,z+.11,.047,.01,.17);
    }
  };

  // Steel plinth, recessed floor, colour-coded fascia and a gap at the threshold.
  add("#152431",0,.041,0,w-.056,.082,d-.056);
  add(building ? "#614d39" : "#526572",0,.091,0,w-.09,.028,d-.09);
  for (const s of [-1,1]) {
    add(building ? gold : rim,s*(w/2-.068),.12,0,.05,.084,d-.116);
    add(building ? gold : rim,0,.12,s*(d/2-.068),w-.115,.084,.05);
    for (const k of [-1,1]) add(dark,s*(w/2-.1),.15,k*(d/2-.1),.09,.134,.09);
  }
  add(online ? cyan : building ? gold : "#ff5a53",0,.163,d/2-.068,.29,.012,.058);
  if (building) {
    const top = .18+progress*(def.height-.12);
    for (const s of [-1,1]) {
      add(steel,s*(w/2-.13),top/2+.05,-d/2+.13,.065,top,.065);
      add(gold,s*(w/2-.13),top+.049,0,.045,.044,d-.22);
      for (let i=0; i<5; i++) add(dark,s*(w/2-.13),top+.074,(i-2)*(d-.22)/5,.049,.01,(d-.22)/10);
    }
    add(steel,0,top/2+.054,-d/2+.143,w-.24,top,.072);
    for (let i=0;i<3;i++) add("#c6894e",0,.129+i*.044,-d*.21,w*.59,.041,.119);
    if (d>1) {
      for (const x of [-.51,.51]) add(steel,x,.193,-.04,.074,.176,.158);
      add("#c8915a",0,.291,-.04,1.36,.041,.182);
    }
  } else {
    switch (it.type) {
      case "lift":
      case "shaft":
      case "stairs":
      case "accessPoint":
      case "frontBuilding": {
        const office = w === 2;
        const x = office ? -.43 : 0, z = office ? -.39 : 0;
        if (office) {
          add("#a6b6bd",0,.36,-.84,1.72,.51,.09);
          add("#38576b",0,.427,-.786,1.53,.235,.022);
          for (const k of [-.52,0,.52]) add(steel,k,.43,-.768,.041,.27,.043);
          consoleAt(.42,-.54);
          crate(-.61,.225,.57);
          if (it.type === "frontBuilding") { consoleAt(x,-.54); break; }
        }
        add("#0a141d",x,.114,z,.657,.018,.665);
        if (it.type === "stairs") {
          for (let k=0;k<7;k++) add(k%2 ? steel : white,x,.137+.058*k,z+.27-.09*k,.47,.059,.091);
        } else if (it.type === "shaft") {
          for (const s of [-1,1]) add(gold,x+s*.145,.238,z-.218,.022,.27,.022);
          for (let k=0;k<4;k++) add(white,x,.151+k*.065,z-.218,.292,.015,.027);
        } else {
          for (const s of [-1,1]) add(steel,x+s*.29,.4,z-.264,.065,.59,.065);
          add(steel,x,.672,z-.26,.65,.077,.088);
          const car = new Parts();
          car.add("#90b5c2",0,0,0,.537,.052,.498);
          car.add(dark,0,.14,-.221,.537,.27,.052);
          car.add(cyan,0,.249,-.19,.38,.021,.017);
          for (const s of [-1,1]) car.add(gold,s*.238,.041,0,.047,.035,.485);
          moving(car,"lift cage",x,.156,z,(m,t) => m.position.y = .156+.19*Math.max(0,Math.sin(t*.83)));
        }
        break;
      }
      case "lab":
      case "workshop":
      case "quarters":
      case "containment":
      case "generator":
        add(dark,0,.374,-.849,1.78,.539,.084);
        add(rim,0,.647,-.849,1.79,.03,.092);
        for (const s of [-1,1]) {
          add(steel,s*.846,.277,0,.074,.345,1.68);
          add(rim,s*.846,.454,0,.08,.028,1.68);
          add(online ? cyan : steel,s*.46,.558,-.8,.58,.034,.023);
        }
        break;
    }
  }
  if (!building) switch (it.type) {
    case "quarters":
      for (const x of [-.536,.536]) for (const z of [-.416,.382]) bed(x,z,false);
      add("#bd8c56",0,.287,-.61,.42,.36,.28);
      break;
    case "medbay":
      for (const x of [-.545,.545]) bed(x,0,true);
      consoleAt(0,-.196);
      break;
    case "stores":
      for (const x of [-.63,-.217,.217,.63]) {
        crate(x,.227,-.179);
        if (x < .5) crate(x,.466,-.179);
      }
      break;
    case "hydroponics": {
      for (const s of [-1,1]) {
        add(steel,0,.192,s*.184,1.59,.177,.28);
        add("#184843",0,.285,s*.184,1.52,.027,.246);
        for (let k=0; k<7; k++) {
          const x = (k-3)*.211;
          add("#6cd152",x,.359,s*.184,.167,.18,.183,globe);
          add("#bbeb64",x+.046,.414,s*.184,.09,.14,.105,globe);
        }
        add(dark,.775*s,.408,0,.064,.61,.068);
      }
      add("#d8ffc5",0,.69,0,1.63,.049,.08);
      break;
    }
    case "lab":
      consoleAt(-.5,-.566);
      consoleAt(.5,-.566);
      add(white,0,.278,.545,1.43,.342,.34);
      add("#8ed6dc",0,.462,.545,1.5,.03,.39);
      for (const x of [-.57,-.38,-.19,.19,.38,.57]) {
        add(x<0 ? "#28cfcd" : "#b4df68",x,.557,.545,.105,.163,.105,barrel);
        add(white,x,.657,.545,.057,.052,.057,barrel);
      }
      break;
    case "workshop": {
      consoleAt(.48,-.53);
      crate(.55,.224,.572);
      add(dark,-.39,.205,-.38,.607,.195,.57);
      add(steel,-.39,.341,-.38,.66,.084,.623);
      add(gold,-.39,.57,-.59,.515,.51,.124);
      add(gold,-.39,.843,-.411,.574,.082,.481);
      const press = new Parts();
      press.add(steel,0,.063,0,.143,.184,.143,barrel);
      press.add(dark,0,-.021,0,.329,.06,.219);
      moving(press,"press",-.39,.538,-.31,(m,t) => m.position.y=.54+.092*Math.cos(t*2.8));
      break;
    }
    case "generator":
      for (const x of [-.42,.42]) {
        add(dark,x,.348,-.158,.672,.483,.672,barrel);
        for (const y of [.205,.511,.605]) add(gold,x,y,-.158,.69,.047,.69,barrel);
        const fan = new Parts();
        for(let k=0;k<4;k++) fan.add(steel,0,0,0,.555,.049,.067,cube,k*Math.PI/4);
        fan.add(white,0,.02,0,.165,.07,.165,barrel);
        moving(fan,"cooling fan",x,.665,-.158,(m,t) => m.rotation.y=t*1.86);
        add("#c9733c",x,.221,.45,.144,.141,.637);
        for (const z of [.34,.584]) add(steel,x,.222,z,.182,.176,.081);
      }
      break;
    case "containment":
      for (const x of [-.43,.43]) {
        add("#462f5a",x,.474,-.29,.6,.681,.586,barrel);
        for(const y of [.194,.794]) add("#d18bfd",x,y,-.29,.65,.083,.65,barrel);
        for(const s of [-1,1]) add(steel,x+.235*s,.481,-.089,.062,.55,.072);
        add(dark,x,.846,-.29,.54,.043,.54,barrel);
        add("#e5bcff",x,.875,-.29,.258,.021,.258,barrel);
      }
      consoleAt(-.432,.49);
      break;
    case "radar":
    case "largeRadar": {
      const k = w === 1 ? 1 : 1.77;
      add(steel,0,.24,0,.27*k,.298,.27*k,barrel);
      const dish = new Parts();
      dish.add(white,0,0,0,.687,.134,.687,globe);
      dish.add(steel,0,.047,0,.633,.079,.633,globe);
      dish.add(dark,0,.16,0,.028,.244,.028);
      dish.add(gold,0,.28,0,.084,.084,.084,globe);
      const mount = moving(dish,"radar dish",0,.22+k*.278,0,(m,t) => m.rotation.y=t*.84);
      mount.scale.setScalar(k);
      mount.rotation.order = "YXZ";
      mount.rotation.x = .87;
      break;
    }
    case "defence":
      add(steel,0,.212,0,.603,.208,.603,barrel);
      for (const x of [-.134,.134]) {
        add("#ae5543",x,.412,0,.222,.196,.495);
        add(dark,x,.415,.252,.175,.149,.021);
        add(white,x,.513,.112,.226,.018,.056);
      }
      break;
    case "hangar":
      add("#33434d",0,.115,0,2.62,.014,2.62);
      for (const s of [-1,1]) {
        add(steel,s*1.28,.45,0,.12,.69,2.58);
        add(white,s*1.28,.803,0,.139,.042,2.59);
        for (let i=-3;i<=3;i++) {
          add(gold,s*.831,.128,i*.341,.053,.011,.224);
          add(cyan,s*1.204,.613,i*.341,.029,.042,.182);
        }
        add(white,s*.29,.13,0,.085,.014,.926);
      }
      add(white,0,.13,0,.571,.014,.088);
      add(steel,0,.5,-1.269,2.59,.79,.127);
      for(let k=0;k<6;k++) add(dark,0,.216+.119*k,-1.196,2.39,.034,.025);
      crate(-1,.229,.891);
      consoleAt(.885,-.936);
      break;
  }
  root.add(parts.mesh(it.type+" fittings",online || building));
  // A few representative figures keep large shifts legible at grid scale.
  const places: [number,number,number][] = building
    ? [[-.196*w,.078*d,0],[.196*w,.078*d,0],...d>1 ? [[-.54,.61,0],[.54,.61,0]] as [number,number,number][] : []]
    : it.type === "lab" ? [[-.5,-.175,0],[.5,-.175,0],[0,.193,Math.PI]]
    : it.type === "quarters" ? [[-.536,-.416,0],[.536,.382,0],[.536,-.416,0],[-.536,.382,0]]
    : it.type === "medbay" ? [[-.545,0,0],[.545,0,0]]
    : it.type === "workshop" ? [[-.38,.151,0],[.468,-.123,0]]
    : it.type === "stores" ? [[-.321,.157,0],[.321,.157,0]]
    : w === 1 ? [[-.18,.285,0],[.18,.285,0]]
    : [[.42,-.13,0],[-.432,.163,0],[.471,.6,0],[0,.561,0]];
  people.slice(0,places.length).forEach((p,i) => {
    const [x,z,yaw] = places[i];
    const { root: figure, legs } = worker(p,x,z,deck,yaw,ticks);
    root.add(figure);
    if (!building && (it.type === "medbay" || it.type === "quarters")) {
      figure.rotation.x = -Math.PI/2;
      figure.position.set(x,.401,z+.134);
    } else if (!building && it.type === "lab" && i===0) {
      // Cross the clear aisle from the terminal to the sample bench, pausing at each.
      ticks.push(t => {
        const phase = (t+p.id)%9;
        const travel = Math.min(1,Math.max(0,(phase%4.5-2.6)/1.4));
        const back = phase>=4.5;
        const turn = Math.min(1,Math.max(0,(phase%4.5-2.1)/.5));
        figure.rotation.y = Math.PI * (back ? 1-turn : turn);
        figure.position.z = z+.397*(back ? 1-travel : travel);
        const swing = Math.sin(travel*4*Math.PI)*.46;
        legs[0].rotation.x = swing;
        legs[1].rotation.x = -swing;
        figure.position.y = deck+.014*Math.abs(swing);
      });
    }
  });
  return root;
}
