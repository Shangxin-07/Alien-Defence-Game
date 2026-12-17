import atlas from "../data/countries.json";
import { inRing, Ring, toRing } from "./blocs";
import { City } from "./cities";
import { distanceKm, LatLon } from "./geo";

function unwrap(raw: number[]) {
  const pts = raw.slice();
  for (let i = 2; i < pts.length; i += 2)
    pts[i] -= 360000 * Math.round((pts[i] - pts[i - 2]) / 360000);
  return toRing(pts);
}

// Choose an inland point on a wide scanline, including for islands and concave countries.
function centre(polys: Ring[][]) {
  let widest = 0, lat = 0, lon = 0;
  for (const poly of polys) {
    const { minY, maxY, maxX, minX } = poly[0];
    if (maxX - minX <= widest) continue;
    for (let k = 1; k < 20; k++) {
      const y = minY + (maxY - minY) * k / 20;
      const xs: number[] = [];
      for (const {pts} of poly) for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
        const a = pts[i+1], b = pts[j+1];
        if ((a > y) !== (b > y)) xs.push(pts[i] + (pts[j] - pts[i]) * (y - a) / (b - a));
      }
      xs.sort((a,b) => a-b);
      for (let i = 1; i < xs.length; i += 2) if (xs[i] - xs[i-1] > widest) {
        widest = xs[i] - xs[i-1];
        lat = y / 1000;
        lon = (xs[i] + xs[i-1]) / 2000;
      }
    }
  }
  return { lat, lon: (lon + 540) % 360 - 180 };
}

export const COUNTRIES = atlas.map(({id, bloc, name, polys}) => {
  const shapes = polys.map(poly => poly.map(unwrap));
  const site: City = { ...centre(shapes), name, tier: 2 };
  return { id, bloc, name, shapes, site };
}).sort((a,b) => a.name.localeCompare(b.name));
export type Country = typeof COUNTRIES[number];
export const byCountry = new Map(COUNTRIES.map(c => [c.id, c]));

// Resolve overlaps in the simplified atlas in favour of smaller jurisdictions.
const extent = (c: Country) => c.shapes.reduce((n,[r]) => n + (r.maxX-r.minX)*(r.maxY-r.minY), 0);
export const paintOrder = [...COUNTRIES].sort((a,b) => extent(b)-extent(a));
const hitOrder = [...paintOrder].reverse();

export function countryAt(p: LatLon) {
  const y = p.lat * 1000;
  return hitOrder.find(c => c.shapes.some(poly => {
    const outer = poly[0];
    if (y < outer.minY || y > outer.maxY) return false;
    const x = p.lon * 1000 + 360000 * Math.round((outer.minX - p.lon * 1000) / 360000);
    return inRing(x,y,outer) && !poly.some((h,i) => i > 0 && inRing(x,y,h));
  }));
}

export function homeCountry(city: City): Country {
  const exact = countryAt(city);
  if (exact) return exact;
  // Several starting cities sit in harbours on the simplified coastline.
  let best = Infinity, nearest = COUNTRIES[0];
  for (const c of COUNTRIES) for (const [r] of c.shapes) {
    if (city.lat * 1000 < r.minY - 2000 || city.lat * 1000 > r.maxY + 2000) continue;
    for (let i = 0; i < r.pts.length; i += 2) {
      const d = distanceKm(city, { lon: r.pts[i]/1000, lat: r.pts[i+1]/1000 });
      if (d < best) { best = d; nearest = c; }
    }
  }
  return nearest;
}
