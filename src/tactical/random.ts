/** Small seeded generator, so a battle can be replayed exactly and tested. */
export function mulberry32(seed: number): () => number {
  return new RandomStream(seed).next;
}

/** A serialisable position in the same random sequence used by simulations. */
export class RandomStream {
  constructor(public state: number) {}

  next = () => {
    const a = this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Same number for the same text. */
export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
