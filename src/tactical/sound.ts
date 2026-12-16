import type { RaceId } from "./aliens";
import type { Ground } from "./map";
import type { weather } from "./atmosphere";

/** Camera-relative stereo. Off-screen movement gives a rough bearing only. */
export function bearing(dx: number, dz: number, yaw: number, hidden: boolean) {
  const a = yaw * Math.PI / 180;
  const side = dx * Math.cos(a) - dz * Math.sin(a);
  return hidden ? Math.abs(side) < 2 ? 0 : Math.sign(side) * .48 : Math.max(-.85, Math.min(.85, side / 9));
}

export function stepPitch(surface: Ground, race?: RaceId) {
  if (race) return { shade: 2100, brute: 95, strider: 720 }[race];
  const pitch: Partial<Record<Ground, number>> = { floor: 280, rubble: 2800, yard: 1350, verge: 1650, roof: 630 };
  return pitch[surface] ?? 480;
}

/** One context per active battle. All sounds are synthesised locally. */
export class Soundscape {
  private readonly ctx = new AudioContext();
  private readonly bus = this.ctx.createGain();
  private readonly noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 3, this.ctx.sampleRate);
  private readonly timer: number;
  private indoors = false;
  private tense = false;
  private beat = 0;
  private lastRustle = -1;

  constructor(private readonly sky: ReturnType<typeof weather>) {
    const c = this.ctx;
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.bus.gain.value = .55;
    this.bus.connect(c.destination);
    this.wind(350, sky === "dust" ? .08 : .035);
    if (sky === "rain") this.wind(3300, .036);
    this.timer = window.setInterval(() => this.score(), 1800);
    this.score();
  }

  private wind(hz: number, volume: number) {
    const c = this.ctx;
    const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    source.buffer = this.noise;
    source.loop = true;
    filter.type = "bandpass";
    filter.frequency.value = hz;
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(this.bus);
    source.start();
  }

  private score() {
    if (this.ctx.state !== "running") return;
    const n = this.beat++;
    if (this.indoors) this.note(100, 100, 2.4, .014, -.2, false, 0, .25);
    if (n % 4 === 0) this.note(73.42, 73.42, 7, .046, 0, false, 0, 1);
    const pitch = (this.tense ? [146.83, 155.56, 220, 155.56] : [220, 293.66, 329.63, 261.63])[n % 4];
    if (this.tense || n % 2 === 0) this.note(pitch, pitch, 3, .022, .25, false, 0, .45);
    if (this.tense) this.note(86, 48, .55, .08, 0, false, .9);
    if (this.sky === "rain" && n % 17 === 6) this.note(190, 65, 4, .42, -.4, true, 0, .3);
  }

  private note(from: number, to: number, duration: number, volume: number, pan: number, noise = false, delay = 0, attack = .009) {
    const c = this.ctx, t = c.currentTime + delay;
    const gain = c.createGain(), stereo = c.createStereoPanner();
    stereo.pan.value = pan;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
    gain.connect(stereo).connect(this.bus);
    const source = noise ? c.createBufferSource() : c.createOscillator();
    let pitch: AudioParam;
    if (source instanceof AudioBufferSourceNode) {
      source.buffer = this.noise;
      source.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      source.connect(filter).connect(gain);
      pitch = filter.frequency;
      source.start(t, Math.random());
    } else {
      source.connect(gain);
      pitch = source.frequency;
      source.start(t);
    }
    pitch.setValueAtTime(from, t);
    pitch.exponentialRampToValueAtTime(to, t + duration);
    source.stop(t + duration);
  }

  step(surface: Ground, pan: number, race?: RaceId, hidden = false) {
    if (hidden) {
      if (this.ctx.currentTime - this.lastRustle < .85) return;
      this.lastRustle = this.ctx.currentTime;
      this.note(650, 180, .65, .16, pan, true);
      return;
    }
    const pitch = stepPitch(surface, race);
    this.note(pitch, pitch * .6, .22, .24, pan, true);
    this.note(race === "brute" ? 90 : 145, 58, .16, race === "shade" ? .02 : .09, pan);
  }

  contact(race: RaceId, pan: number) {
    const pitch = { shade: 610, brute: 116, strider: 310 }[race];
    this.note(pitch, pitch / 2, 1, .11, pan);
    this.note(pitch * 1.06, pitch * .47, .81, .06, pan, false, .06);
  }

  effect(kind: "door" | "glass" | "collapse" | "pulse" | "impact", pan: number) {
    if (kind === "glass") {
      for (let i = 0; i < 7; i++) this.note(2300 + i * 440, 1600 + i * 410, .32, .032, pan, false, i * .038);
    }
    if (kind === "pulse") this.note(890, 80, .36, .14, pan);
    if (kind === "door") this.note(190, 360, .27, .048, pan);
    this.note(kind === "glass" ? 5600 : 1250, 100, kind === "collapse" ? 1.3 : .36, kind === "door" ? .13 : .39, pan, true);
  }

  mood(tense: boolean, indoors: boolean) {
    this.tense = tense;
    this.indoors = indoors;
  }

  pause(hidden: boolean) {
    void (hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  close() {
    clearInterval(this.timer);
    void this.ctx.close();
  }
}
