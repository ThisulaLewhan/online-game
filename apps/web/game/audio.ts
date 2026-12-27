import type { WeaponId } from "@dropzone/shared";
import { useSettings } from "@/stores/settings";

/** Every sound is synthesised, so there is nothing to download. The context starts on the first user gesture. */
class Sfx {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private wind: GainNode | null = null;
  private windLp: BiquadFilterNode | null = null;
  private lastHover = 0;

  unlock = () => {
    if (this.ctx) { if (this.ctx.state !== "running") void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext({ latencyHint: "interactive" }));
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.16;
    this.out = c.createGain();
    this.out.connect(comp).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.volume();
    useSettings.subscribe(() => this.volume());
    // wind bed
    const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
    this.windLp = c.createBiquadFilter(); this.windLp.type = "lowpass"; this.windLp.frequency.value = 320;
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 70;
    this.wind = c.createGain(); this.wind.gain.value = 0.05;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 110; lfo.connect(lg).connect(this.windLp.frequency); lfo.start();
    n.connect(this.windLp).connect(hp).connect(this.wind).connect(this.out); n.start();
  };
  private volume() { const s = useSettings.getState(); if (this.ctx) this.out.gain.setTargetAtTime(s.muted ? 0 : s.volume * s.volume * 1.3, this.ctx.currentTime, 0.03); }

  listener(x: number, y: number, z: number, fx: number, fy: number, fz: number, rush: number) {
    const c = this.ctx; if (!c) return;
    const l = c.listener, t = c.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(x, t, 0.02); l.positionY.setTargetAtTime(y, t, 0.02); l.positionZ.setTargetAtTime(z, t, 0.02);
      l.forwardX.setTargetAtTime(fx, t, 0.02); l.forwardY.setTargetAtTime(fy, t, 0.02); l.forwardZ.setTargetAtTime(fz, t, 0.02);
    } else { l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
    this.wind?.gain.setTargetAtTime(0.045 + rush * 0.3, t, 0.25);
    this.windLp?.frequency.setTargetAtTime(320 + rush * 900, t, 0.25);
  }

  private dest(at: [number, number, number] | null, gain: number, ref = 6, roll = 1.1): AudioNode {
    const c = this.ctx!, g = c.createGain(); g.gain.value = gain;
    if (!at) { g.connect(this.out); return g; }
    const p = c.createPanner(); p.panningModel = "equalpower"; p.distanceModel = "inverse"; p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 600;
    p.positionX.value = at[0]; p.positionY.value = at[1]; p.positionZ.value = at[2];
    g.connect(p).connect(this.out);
    return g;
  }
  private burst(d: AudioNode, t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, q = 0.7) {
    const c = this.ctx!, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    n.connect(f).connect(g).connect(d); n.start(t, Math.random() * 1.5, dur + 0.02);
  }
  private tone(d: AudioNode, t: number, dur: number, f0: number, f1: number, gain: number, type: OscillatorType = "sine") {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
    o.connect(g).connect(d); o.start(t); o.stop(t + dur + 0.02);
  }

  shot(w: WeaponId, at: [number, number, number] | null, dist = 0) {
    const c = this.ctx; if (!c) return;
    // sound arrives late from far away
    const t = c.currentTime + Math.min(dist, 340) / 340;
    if (w === "fists") { this.burst(this.dest(at, 0.4), t, 0.12, "bandpass", 700, 250, 0.7); return; }
    // loudness, brightness, thump pitch, length
    const p = {
      rifle: [1, 2600, 150, 0.34], ak: [1.08, 2100, 125, 0.38], smg: [0.72, 3300, 210, 0.2], pdw: [0.62, 3900, 250, 0.15], shotgun: [1.25, 1700, 95, 0.5], auto12: [1.05, 1900, 110, 0.36],
      pistol: [0.78, 2900, 190, 0.22], magnum: [1.1, 2200, 120, 0.4], lmg: [1.02, 2300, 135, 0.3], dmr: [1.12, 2400, 115, 0.46], scout: [1.2, 2700, 105, 0.6], sniper: [1.4, 1900, 80, 0.85],
    }[w];
    const d = this.dest(at, p[0] * (at ? 1.1 : 0.62), 14, 1.05), far = Math.min(1, dist / 160);
    this.burst(d, t, 0.03, "highpass", 2400, 1500, 0.85 * (1 - far));
    this.burst(d, t, p[3] * 0.45, "lowpass", p[1] * (1 - far * 0.7), 300, 1.15);
    this.tone(d, t, 0.13, p[2], 42, 1.0);
    this.burst(d, t + 0.025, p[3] * 2.6, "lowpass", 900 - far * 400, 120, 0.3 + far * 0.25);
  }
  step(at: [number, number, number] | null, hard: boolean, run: boolean) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, d = this.dest(at, (run ? 0.42 : 0.22) * (at ? 1.5 : 0.7), 2.6, 1.5);
    this.tone(d, t, 0.07, 95 + Math.random() * 25, 48, 0.5);
    if (hard) this.burst(d, t, 0.06, "bandpass", 1500 + Math.random() * 500, 700, 0.5, 1.2);
    else { this.burst(d, t, 0.13, "bandpass", 850 + Math.random() * 300, 380, 0.42, 0.6); this.burst(d, t + 0.03, 0.08, "highpass", 3400, 2600, 0.08); }
  }
  private click(d: AudioNode, t: number, f: number, g: number) { this.burst(d, t, 0.035, "bandpass", f, f * 0.7, g, 4); this.tone(d, t, 0.03, f * 0.42, f * 0.3, g * 0.3, "square"); }
  reload(ms: number, at: [number, number, number] | null = null) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, s = ms / 1000, d = this.dest(at, 0.6, 3, 1.4);
    this.click(d, t + 0.08, 1500, 0.7); this.burst(d, t + 0.16, 0.12, "bandpass", 1100, 500, 0.2, 1);
    this.click(d, t + s * 0.62, 1050, 0.95); this.click(d, t + s * 0.86, 2100, 0.7); this.click(d, t + s * 0.92, 1400, 0.85);
  }
  dry() { const c = this.ctx; if (c) this.click(this.dest(null, 0.5), c.currentTime, 2500, 0.6); }
  swap() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.45); this.burst(d, c.currentTime, 0.14, "bandpass", 700, 1500, 0.35, 0.8); this.click(d, c.currentTime + 0.12, 1700, 0.5); }
  /** the click of a scope ring or sight */
  dial() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.4), t = c.currentTime; this.click(d, t, 2900, 0.5); this.click(d, t + 0.045, 2100, 0.35); }
  pickup() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.5), t = c.currentTime; this.burst(d, t, 0.12, "bandpass", 600, 1300, 0.4, 0.8); this.click(d, t + 0.07, 1900, 0.5); }
  heal() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.4), t = c.currentTime; for (let i = 0; i < 4; i++) this.burst(d, t + i * 0.8, 0.35, "bandpass", 1900, 900, 0.24, 0.7); }
  hurt() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.7), t = c.currentTime; this.tone(d, t, 0.16, 170, 60, 0.9); this.burst(d, t, 0.09, "lowpass", 1100, 250, 0.7); }
  hit(head: boolean) { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.4), t = c.currentTime; this.tone(d, t, 0.05, head ? 2100 : 1250, head ? 1700 : 900, 0.5, "triangle"); if (head) this.tone(d, t + 0.05, 0.08, 2700, 2300, 0.4, "triangle"); }
  kill() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.5), t = c.currentTime; this.tone(d, t, 0.14, 520, 500, 0.5, "triangle"); this.tone(d, t + 0.1, 0.26, 780, 770, 0.5, "triangle"); this.burst(d, t, 0.2, "lowpass", 500, 90, 0.5); }
  impact(at: [number, number, number], flesh: boolean) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.35, 4, 1.4); if (flesh) this.burst(d, c.currentTime, 0.08, "lowpass", 700, 200, 1); else this.burst(d, c.currentTime, 0.07, "bandpass", 2600, 900, 0.8, 1.4); }
  land(v: number) { const c = this.ctx; if (!c) return; const d = this.dest(null, Math.min(0.9, 0.25 + v * 0.05)), t = c.currentTime; this.tone(d, t, 0.16, 110, 40, 0.9); this.burst(d, t, 0.16, "lowpass", 900, 180, 0.6); }
  chute() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.7), t = c.currentTime; this.burst(d, t, 0.5, "bandpass", 300, 1400, 0.8, 0.6); this.burst(d, t + 0.35, 0.4, "lowpass", 900, 200, 0.9); }
  zone() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.35), t = c.currentTime; for (let i = 0; i < 2; i++) this.tone(d, t + i * 0.42, 0.36, 415, 410, 0.5, "sawtooth"); }
  count(go: boolean) { const c = this.ctx; if (c) this.tone(this.dest(null, 0.4), c.currentTime, go ? 0.5 : 0.12, go ? 880 : 520, go ? 870 : 515, 0.5, "triangle"); }
  victory() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.42), t = c.currentTime; ([[0, 392], [0.18, 392], [0.36, 523], [0.62, 659], [0.9, 784]] as const).forEach(([o, f], i) => { for (const m of [1, 1.5]) this.tone(d, t + o, i > 3 ? 1.4 : 0.32, f * m, f * m, m === 1 ? 0.4 : 0.14, "sawtooth"); }); }
  defeat() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.45), t = c.currentTime; ([[0, 330], [0.3, 262], [0.65, 196]] as const).forEach(([o, f]) => this.tone(d, t + o, 0.8, f, f * 0.98, 0.4, "triangle")); }
  ui() { const c = this.ctx; if (c) this.click(this.dest(null, 0.28), c.currentTime, 1300, 0.6); }
  hover() { const c = this.ctx, n = performance.now(); if (!c || n - this.lastHover < 60) return; this.lastHover = n; this.click(this.dest(null, 0.07), c.currentTime, 2300, 0.5); }
}
export const sfx = new Sfx();
if (typeof window !== "undefined") for (const e of ["pointerdown", "keydown", "pointerup", "touchend", "click"]) window.addEventListener(e, sfx.unlock, { capture: true });
