import { CanvasTexture } from "three";
import { Politics, stale, STATES } from "../campaign/politics";
import { paintOrder } from "./countries";

export function politicalLayer() {
  const canvas = document.createElement("canvas");
  canvas.width = 4096;
  canvas.height = 2048;
  const ctx = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  const tile = document.createElement("canvas");
  tile.width = tile.height = 12;
  const ink = tile.getContext("2d")!;
  ink.strokeStyle = "#101a2988";
  ink.lineWidth = 3;
  ink.moveTo(0,12);
  ink.lineTo(12,0);
  ink.stroke();
  const hatch = ctx.createPattern(tile, "repeat")!;
  const paths = paintOrder.map(land => {
    const path = new Path2D();
    for (const poly of land.shapes) for (const shift of [-360000,0,360000]) {
      if (poly[0].minX + shift > 180000 || poly[0].maxX + shift < -180000) continue;
      for (const {pts} of poly) {
        for (let i = 0; i < pts.length; i += 2) {
          const x = (pts[i] + shift + 180000) * canvas.width / 360000;
          const y = (90000 - pts[i+1]) * canvas.height / 180000;
          if (i) path.lineTo(x,y);
          else path.moveTo(x,y);
        }
        path.closePath();
      }
    }
    return {land, path};
  });
  let last = "";
  return (p: Politics, day: number, selected: string) => {
    const key = selected + ":" + paths.map(({land}) => {
      const r = p.records[land.id];
      return r ? r.seen + (stale(r,day) ? 6 : 0) : 0;
    }).join(",");
    if (last === key) return texture;
    last = key;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle = "#112536";
    ctx.lineWidth = 1.15;
    for (const {land,path} of paths) {
      const r = p.records[land.id];
      ctx.fillStyle = STATES[r?.seen ?? 0][1];
      ctx.fill(path, "evenodd");
      if (r && stale(r,day)) {
        ctx.fillStyle = hatch;
        ctx.fill(path, "evenodd");
      }
      ctx.stroke(path);
    }
    ctx.strokeStyle = "#fff1ba";
    ctx.lineWidth = 3;
    ctx.stroke(paths.find(x => x.land.id === selected)!.path);
    texture.needsUpdate = true;
    return texture;
  };
}
