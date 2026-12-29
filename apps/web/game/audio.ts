import type { WeaponId } from "@dropzone/shared";
import { useSettings } from "@/stores/settings";

/** Every sound is synthesised; only the lobby theme is a file. The context starts on the first user gesture. */
class Sfx {
  private ctx: AudioContext | null = null;
  private out!: GainNode; private lid!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private wind: GainNode | null = null;
  private windLp: BiquadFilterNode | null = null;
  private lastHover = 0;
  private song: { el: HTMLAudioElement; gain: GainNode } | null = null; private songOn = false; private songEnd = 0;

  /** Called on every tap and key: browsers let sound start, or go on after an interruption, only then. */
  unlock = () => {
    if (!this.ctx) {
      // Without this an iPhone whose side switch is on silent plays nothing but the music of the lobby.
      const session = (navigator as { audioSession?: { type: string } }).audioSession; if (session) session.type = "playback";
      this.start();
      useSettings.subscribe(() => { this.volume(); this.tune(); });
      document.addEventListener("visibilitychange", () => { this.tune(); this.wake(); });
      window.addEventListener("pageshow", this.wake); window.addEventListener("focus", this.wake);
      window.setInterval(this.watch, 1500);
      return;
    }
    // A tap that still finds it stopped after several tries: this one will not start again.
    if (this.ctx.state === "running") this.asked = 0; else if (++this.asked > 6) this.renew();
    this.wake(); if (this.songOn && this.song?.el.paused) this.tune();
  };
  /** A call, another app or a locked screen stops the sound, and nothing but this starts it again. */
  private wake = () => { if (this.ctx && !document.hidden && this.ctx.state !== "running") this.ctx.resume().catch(() => { /* needs a tap first */ }); };
  private clock = -1; private frozen = 0; private asked = 0; private mute = 0; private ear: AnalyserNode | null = null; private heard = new Float32Array(1024);
  /**
   * After a change of headphones or a sleep the sound can claim to run while its clock stands still. And one number that is none, from any
   * filter, stays in the last one for ever and silences all that comes after it. Neither ever recovers, so a new one takes over. The wind
   * is always there, if only faintly: complete silence means that something is broken.
   */
  private watch = () => {
    const c = this.ctx; if (!c || document.hidden) { this.clock = -1; this.frozen = 0; return; }
    if (c.state !== "running") { this.wake(); this.clock = -1; this.frozen = 0; return; }
    this.frozen = c.currentTime === this.clock ? this.frozen + 1 : 0; this.clock = c.currentTime;
    const s = useSettings.getState(); let dead = false;
    if (this.ear && !s.muted && s.volume > 0.02) { this.ear.getFloatTimeDomainData(this.heard); dead = this.heard.some((v) => !Number.isFinite(v)) || this.heard.every((v) => v === 0); }
    this.mute = dead ? this.mute + 1 : 0;
    if (this.frozen >= 2 || this.mute >= 2) this.renew();
  };
  private renew() {
    const c = this.ctx!; window.clearTimeout(this.songEnd);
    this.frozen = this.mute = this.asked = this.earAt = 0; this.clock = -1; this.song?.el.pause(); this.song = this.wind = this.windLp = this.bugs = null; this.motors.clear(); this.guns.length = 0;
    void c.close().catch(() => { /* already gone */ });
    this.start();
  }
  private start() {
    const c = (this.ctx = new AudioContext({ latencyHint: "interactive" }));
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.16;
    this.out = c.createGain();
    this.lid = c.createBiquadFilter(); this.lid.type = "lowpass"; this.lid.frequency.value = 20000;
    this.out.connect(this.lid).connect(comp).connect(c.destination);
    this.ear = c.createAnalyser(); this.ear.fftSize = 1024; comp.connect(this.ear);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.volume(); this.tune();
    // wind bed
    const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
    this.windLp = c.createBiquadFilter(); this.windLp.type = "lowpass"; this.windLp.frequency.value = 320;
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 70;
    this.wind = c.createGain(); this.wind.gain.value = 0.05;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.11; lg.gain.value = 110; lfo.connect(lg).connect(this.windLp.frequency); lfo.start();
    n.connect(this.windLp).connect(hp).connect(this.wind).connect(this.out); n.start();
  }
  private bugs: GainNode | null = null;
  /** Crickets after dark, 0..1. */
  night(k: number) {
    const c = this.ctx; if (!c || (k <= 0 && !this.bugs)) return;
    if (!this.bugs) {
      this.bugs = c.createGain(); this.bugs.gain.value = 0; this.bugs.connect(this.out);
      // Two of them, a little apart in pitch and pace: a high tone cut into chirps, which come and go.
      for (const [pitch, pace, turn] of [[4350, 27, 0.9], [4720, 31, 0.63]]) {
        const tone = c.createOscillator(), chirp = c.createGain(), rest = c.createGain(), a = c.createOscillator(), b = c.createOscillator(), ka = c.createGain(), kb = c.createGain();
        tone.frequency.value = pitch; a.frequency.value = pace; b.frequency.value = turn; chirp.gain.value = 0.5; rest.gain.value = 0.35; ka.gain.value = 0.5; kb.gain.value = 0.35;
        a.connect(ka).connect(chirp.gain); b.connect(kb).connect(rest.gain); tone.connect(chirp).connect(rest).connect(this.bugs); tone.start(); a.start(); b.start();
      }
    }
    this.bugs.gain.setTargetAtTime(k * 0.011, c.currentTime, 0.8);
  }
  /** The theme of the menu, the lobby and the loading screens. Fades out when the match takes over. */
  music(on: boolean) { if (on !== this.songOn) { this.songOn = on; this.tune(); } }
  private tune() {
    const c = this.ctx, s = useSettings.getState(), level = s.muted ? 0 : (s.volume * s.music) ** 2 * 1.5, on = this.songOn && level > 0 && !document.hidden;
    if (!c || (!on && !this.song)) return;
    if (!this.song) {
      // Streamed by the browser, so a phone never holds the whole piece unpacked. It ends in silence, which hides the seam of the loop.
      const el = new Audio("/music/lobby.mp3"), gain = c.createGain(); el.loop = true; gain.gain.value = 0;
      // A lost connection ends the stream for good. The next try starts with a new one.
      el.onerror = () => { if (this.song?.el === el) { this.song = null; if (this.songOn) window.setTimeout(() => this.tune(), 4000); } };
      c.createMediaElementSource(el).connect(gain).connect(c.destination); this.song = { el, gain };
    }
    const { el, gain } = this.song; window.clearTimeout(this.songEnd);
    gain.gain.cancelScheduledValues(c.currentTime); gain.gain.setTargetAtTime(on ? level : 0, c.currentTime, on ? 0.5 : 0.45);
    if (on) { if (el.paused) void el.play().catch(() => { /* needs a tap first: unlock tries again */ }); }
    else this.songEnd = window.setTimeout(() => el.pause(), document.hidden ? 0 : 2200);
  }

  private volume() { const s = useSettings.getState(); if (this.ctx) this.out.gain.setTargetAtTime(s.muted ? 0 : s.volume * s.volume * 1.3, this.ctx.currentTime, 0.03); }

  private earAt = 0;
  listener(x: number, y: number, z: number, fx: number, fy: number, fz: number, rush: number) {
    const c = this.ctx; if (!c) return;
    const l = c.listener, t = c.currentTime;
    if (t - this.earAt < 0.03) return;
    this.earAt = t;
    // Set, never faded: while the ear fades, the browser works out the direction of every sound anew for each sample, many times the work.
    if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; }
    else { l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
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

  /** when each shot of others that can still be heard is over */
  private guns: number[] = [];
  /** Whether one more shot of others gets a voice. A phone that has to mix too many falls behind and goes silent altogether. */
  private room(now: number, dist: number) {
    this.guns = this.guns.filter((end) => end > now);
    if (this.guns.length >= 14 || (dist > 60 && this.guns.length >= 8)) return false;
    this.guns.push(now + (dist > 60 ? 0.35 : 0.5)); return true;
  }
  shot(w: WeaponId, at: [number, number, number] | null, dist = 0) {
    const c = this.ctx; if (!c) return;
    if (at && !this.room(c.currentTime, dist)) return;
    // sound arrives late from far away
    const t = c.currentTime + Math.min(dist, 340) / 340;
    if (w === "fists") { this.burst(this.dest(at, 0.4), t, 0.12, "bandpass", 700, 250, 0.7); return; }
    // loudness, brightness, thump pitch, length
    const p = {
      rifle: [1, 2600, 150, 0.34], scar: [1.04, 2350, 140, 0.36], ak: [1.12, 1950, 118, 0.4], smg: [0.72, 3300, 210, 0.2], pdw: [0.62, 3900, 250, 0.15], shotgun: [1.25, 1700, 95, 0.5], auto12: [1.05, 1900, 110, 0.36],
      pistol: [0.78, 2900, 190, 0.22], magnum: [1.1, 2200, 120, 0.4], lmg: [1.02, 2300, 135, 0.3], dmr: [1.12, 2400, 115, 0.46], scout: [1.2, 2700, 105, 0.6], sniper: [1.4, 1900, 80, 0.85],
    }[w];
    const d = this.dest(at, p[0] * (at ? 1.1 : 0.62), 14, 1.05), far = Math.min(1, dist / 160);
    if (far < 1) this.burst(d, t, 0.03, "highpass", 2400, 1500, 0.85 * (1 - far));
    this.burst(d, t, p[3] * 0.45, "lowpass", p[1] * (1 - far * 0.7), 300, 1.15);
    this.tone(d, t, 0.13, p[2], 42, 1.0);
    this.burst(d, t + 0.025, p[3] * 2.6, "lowpass", 900 - far * 400, 120, 0.3 + far * 0.25);
  }
  /** Under water only the low end of every sound gets through. */
  muffle(on: boolean) { if (this.ctx) this.lid.frequency.setTargetAtTime(on ? 520 : 20000, this.ctx.currentTime, on ? 0.05 : 0.12); }
  /** Somebody going into the water; `v` is how fast. */
  splash(at: [number, number, number] | null, v: number) { const c = this.ctx; if (!c) return; const d = this.dest(at, Math.min(0.9, 0.22 + v * 0.07), 7, 1.1), t = c.currentTime; this.burst(d, t, 0.3, "bandpass", 1500, 420, 1, 0.5); this.burst(d, t + 0.05, 0.6, "highpass", 2600, 4200, 0.28); this.tone(d, t, 0.18, 120, 45, 0.5); }
  /** One stroke, or a step in shallow water. */
  swim(at: [number, number, number] | null, wade = false) { const c = this.ctx; if (!c) return; const d = this.dest(at, at ? 0.4 : 0.22, 4, 1.4), t = c.currentTime, f = 700 + Math.random() * 350; this.burst(d, t, wade ? 0.18 : 0.42, "bandpass", f, f * 1.9, 0.7, 0.8); if (wade) this.burst(d, t + 0.02, 0.12, "highpass", 2400, 3600, 0.15); }
  /** One breath in and out, for someone tired from running. */
  pant(k: number) { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.1 + k * 0.16), t = c.currentTime; this.burst(d, t, 0.32, "bandpass", 1100, 2000, 0.6, 1.5); this.burst(d, t + 0.42, 0.4, "bandpass", 1300, 620, 0.7, 1.3); }
  gasp() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.55), t = c.currentTime; this.burst(d, t, 0.45, "bandpass", 900, 2300, 0.8, 1.6); this.burst(d, t + 0.6, 0.5, "bandpass", 1500, 700, 0.45, 1.4); }
  choke() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.8), t = c.currentTime; for (let i = 0; i < 4; i++) this.tone(d, t + i * 0.09, 0.08, 190 + Math.random() * 160, 420, 0.5); this.tone(d, t, 0.3, 80, 50, 0.7); }

  step(at: [number, number, number] | null, hard: boolean, run: boolean) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, d = this.dest(at, (run ? 0.42 : 0.22) * (at ? 1.5 : 0.7), 5, 1.2);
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
  /** The bang of a flare gun and the flare hissing up. */
  flare(at: [number, number, number], dist: number) { const c = this.ctx; if (!c) return; const d = this.dest(at, 1, 24, 0.9), t = c.currentTime + Math.min(dist, 340) / 340; this.burst(d, t, 0.16, "lowpass", 1500, 160, 1.3); this.tone(d, t, 0.12, 190, 60, 0.9); this.burst(d, t + 0.05, 1.5, "bandpass", 900, 3400, 0.5, 2); this.tone(d, t + 0.08, 1.4, 520, 1500, 0.07); this.burst(d, t + 1.5, 0.5, "highpass", 1800, 4200, 0.4); }
  /** One blast of a car horn. */
  horn(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.55, 18, 1), t = c.currentTime; for (const f of [415, 522]) this.tone(d, t, 0.42, f, f * 0.995, 0.4, "square"); }
  /** The crate of the night calling. */
  siren(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.7, 22, 1), t = c.currentTime; this.tone(d, t, 0.75, 480, 900, 0.5, "triangle"); this.tone(d, t + 0.7, 0.9, 900, 430, 0.5, "triangle"); }
  /** Two rising notes, twice: the circle is about to move, or just started to. */
  zone(now = false) { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.34), t = c.currentTime; for (let i = 0; i < (now ? 3 : 2); i++) { this.tone(d, t + i * 0.62, 0.3, now ? 392 : 330, now ? 520 : 392, 0.5, "sawtooth"); this.tone(d, t + i * 0.62 + 0.3, 0.26, now ? 520 : 392, now ? 510 : 385, 0.4, "sawtooth"); } }
  /** standing outside the circle */
  burn() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.4), t = c.currentTime; this.burst(d, t, 0.4, "bandpass", 2600, 5200, 0.35, 3); this.tone(d, t, 0.22, 140, 70, 0.6); }
  heart(vol = 0.6) { const c = this.ctx; if (!c) return; const d = this.dest(null, vol), t = c.currentTime; this.tone(d, t, 0.1, 62, 44, 1); this.tone(d, t + 0.2, 0.13, 54, 38, 0.8); }
  /** a short two-note whistle from a teammate who is down */
  callout(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.9, 30, 0.5), t = c.currentTime; for (const k of [0, 0.42]) { this.tone(d, t + k, 0.16, 1150, 1720, 0.5); this.tone(d, t + k + 0.17, 0.2, 1720, 1280, 0.5); } }
  clink(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.5, 4, 1.3), t = c.currentTime; this.tone(d, t, 0.06, 1900 + Math.random() * 500, 1500, 0.4, "triangle"); this.burst(d, t, 0.05, "bandpass", 3000, 1500, 0.4, 2); }
  lamp() { const c = this.ctx; if (c) this.click(this.dest(null, 0.3), c.currentTime, 2400, 0.5); }
  pin() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.45), t = c.currentTime; this.click(d, t, 3100, 0.7); this.tone(d, t + 0.05, 0.12, 2700, 2500, 0.2, "triangle"); }
  whoosh() { const c = this.ctx; if (!c) return; this.burst(this.dest(null, 0.5), c.currentTime, 0.22, "bandpass", 500, 1500, 0.6, 0.8); }
  /** A knife through the air, and into something. */
  knife(at: [number, number, number] | null, stab: boolean) {
    const c = this.ctx; if (!c) return; const d = this.dest(at, 0.5, 4, 1.4), t = c.currentTime, u = t + (stab ? 0.5 : 0.14);
    if (stab) this.tone(d, t, 0.12, 3100, 4200, 0.12, "triangle");
    this.burst(d, u - 0.06, 0.13, "highpass", 1800, 4200, 0.35); this.burst(d, u + 0.05, 0.1, "lowpass", 800, 180, 0.9);
  }
  busy(k: string) {
    if (k === "stab") return;
    const c = this.ctx; if (!c) return; const d = this.dest(null, 0.4), t = c.currentTime;
    if (k === "refuel") for (let i = 0; i < 9; i++) this.burst(d, t + 0.15 + i * 0.3, 0.26, "bandpass", 420 + (i % 3) * 130, 760, 0.4, 3); else for (let i = 0; i < 5; i++) this.burst(d, t + i * 0.95, 0.35, "bandpass", 1700, 900, 0.22, 0.7);
  }
  /** A board on a window: torn off, and nailed on again. */
  crack(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.9, 9, 1.1), t = c.currentTime; this.click(d, t, 1500, 0.9); this.burst(d, t + 0.02, 0.16, "bandpass", 900, 260, 0.9, 1.4); this.tone(d, t + 0.3, 0.09, 190, 90, 0.4, "triangle"); }
  nail(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.7, 7, 1.2), t = c.currentTime; for (const k of [0, 0.14]) { this.click(d, t + k, 2300, 0.8); this.tone(d, t + k, 0.06, 420, 240, 0.5, "triangle"); } }
  /** Something good lies there, or was picked up. */
  chime(at: [number, number, number] | null) { const c = this.ctx; if (!c) return; const d = this.dest(at, at ? 0.7 : 0.45, 12, 1), t = c.currentTime; [523, 659, 784, 1047].forEach((f, i) => this.tone(d, t + i * 0.07, 0.3, f, f, 0.32, "triangle")); }
  power() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.6), t = c.currentTime; this.click(d, t, 700, 1); this.tone(d, t + 0.05, 1.6, 40, 100, 0.5, "sawtooth"); this.tone(d, t + 0.4, 1.8, 100, 200, 0.22, "triangle"); }
  /** The start of a wave, deep and slow, and its end. */
  wave(begins: boolean) { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.5), t = c.currentTime; (begins ? [[0, 73], [0.45, 73], [0.9, 98]] : [[0, 196], [0.2, 247], [0.4, 294]]).forEach(([o, f]) => { this.tone(d, t + o, begins ? 0.9 : 0.4, f, f * 0.99, 0.5, begins ? "sawtooth" : "triangle"); this.tone(d, t + o, begins ? 0.9 : 0.4, f * 1.5, f * 1.5, 0.2, "triangle"); }); }
  door(at: [number, number, number], open: boolean) {
    const c = this.ctx; if (!c) return; const d = this.dest(at, 0.55, 4, 1.3), t = c.currentTime;
    this.click(d, t, 900, 0.7); this.tone(d, t + 0.04, 0.24, open ? 210 : 170, open ? 320 : 120, 0.1, "sawtooth"); this.burst(d, t + (open ? 0.24 : 0.2), 0.1, "lowpass", 700, 130, open ? 0.4 : 0.9);
  }
  /** Glass, and the bulb inside going out. */
  glass(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.7, 8, 1.1), t = c.currentTime; this.burst(d, t, 0.05, "highpass", 5200, 3200, 0.9); this.tone(d, t, 0.04, 900, 200, 0.4, "square"); for (let i = 0; i < 6; i++) this.tone(d, t + 0.04 + Math.random() * 0.35, 0.07, 2600 + Math.random() * 3200, 2300, 0.12, "triangle"); }
  /** A torn throat: a rough saw forced through the shapes of an open mouth. `f` are pitches over the length. */
  private throat(at: [number, number, number], late: number, len: number, f: number[], loud: number, breath: number, ref: number) {
    const c = this.ctx!, t = c.currentTime + late, d = this.dest(at, loud, ref, 1), o = c.createOscillator(), rough = c.createOscillator(), depth = c.createGain(), g = c.createGain(), n = c.createBufferSource(), ng = c.createGain();
    o.type = "sawtooth"; f.forEach((hz, i) => (i ? o.frequency.exponentialRampToValueAtTime(hz, t + (len * i) / (f.length - 1)) : o.frequency.setValueAtTime(hz, t)));
    rough.type = "square"; rough.frequency.value = 27 + Math.random() * 14; depth.gain.value = f[0] * 0.22; rough.connect(depth).connect(o.frequency);
    n.buffer = this.noise; ng.gain.value = breath; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + len * 0.14); g.gain.setValueAtTime(1, t + len * 0.55); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g); n.connect(ng).connect(g);
    for (const [hz, k, w] of [[720, 3, 1], [1350, 5, 0.8], [2700, 5, 0.45]]) { const b = c.createBiquadFilter(), m = c.createGain(); b.type = "bandpass"; b.frequency.setValueAtTime(hz * 0.8, t); b.frequency.linearRampToValueAtTime(hz * 1.15, t + len * 0.4); b.Q.value = k; m.gain.value = w; g.connect(b).connect(m).connect(d); }
    o.start(t); rough.start(t); n.start(t, Math.random()); o.stop(t + len); rough.stop(t + len); n.stop(t + len);
  }
  /** Heard across a valley; `p` is the voice of this one. */
  scream(at: [number, number, number], dist: number, p: number) { if (this.ctx) this.throat(at, Math.min(dist, 340) / 340, 1.5 + Math.random() * 0.7, [260 * p, 690 * p, 610 * p, 720 * p, 300 * p], 1.5, 0.55, 26); }
  groan(at: [number, number, number], last: boolean) { if (this.ctx) this.throat(at, 0, last ? 1 : 1.3 + Math.random() * 0.8, last ? [210, 150, 62] : [78, 98 + Math.random() * 25, 70], 0.75, 0.5, 5); }
  snarl(at: [number, number, number]) { if (this.ctx) this.throat(at, 0, 0.5, [170, 330, 140], 0.9, 1, 6); }
  /** Something wet hits the ground and hisses. */
  splat(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.8, 7, 1.1), t = c.currentTime; this.burst(d, t, 0.12, "lowpass", 900, 200, 1.1); this.burst(d, t + 0.06, 0.9, "highpass", 4200, 6500, 0.22); }
  /** Fists against a door. */
  knock(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 1, 9, 1.1), t = c.currentTime; this.tone(d, t, 0.13, 125 + Math.random() * 40, 52, 1); this.burst(d, t, 0.07, "lowpass", 900, 220, 0.7); }
  smash(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.9, 7, 1.2), t = c.currentTime; this.burst(d, t, 0.12, "lowpass", 2600, 300, 1.2); for (let i = 0; i < 5; i++) this.burst(d, t + 0.03 + i * 0.05 + Math.random() * 0.03, 0.06, "bandpass", 900 + Math.random() * 1500, 500, 0.6, 2.2); this.tone(d, t, 0.14, 120, 45, 0.8); }
  crash(hard: number, at: [number, number, number] | null) { const c = this.ctx; if (!c) return; const d = this.dest(at, Math.min(1, 0.3 + hard * 0.05), 8, 1.1), t = c.currentTime; this.burst(d, t, 0.22, "bandpass", 1500, 260, 1.1, 0.8); this.tone(d, t, 0.18, 95, 38, 1); this.tone(d, t + 0.02, 0.3, 640, 420, 0.16, "square"); }
  boom(at: [number, number, number], dist: number, big: boolean) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + Math.min(dist, 340) / 340, near = Math.max(0, 1 - dist / 140), d = this.dest(at, 2.2, 48, 0.8);
    this.burst(d, t, 0.05, "highpass", 1800, 900, 0.9 * near); this.burst(d, t, big ? 0.9 : 0.6, "lowpass", 500 + 1500 * near, 60, 1.5); this.tone(d, t, big ? 0.7 : 0.45, 88, 24, 1.6);
    this.burst(d, t + 0.1, 2.4, "lowpass", 420, 55, 0.7); if (big) for (let i = 0; i < 6; i++) this.burst(d, t + 0.3 + Math.random() * 1.1, 0.09, "bandpass", 1100 + Math.random() * 1700, 700, 0.22 * near, 3);
  }
  hiss(at: [number, number, number]) { const c = this.ctx; if (!c) return; const d = this.dest(at, 0.7, 7, 1.2), t = c.currentTime; this.click(d, t, 1300, 0.8); this.burst(d, t + 0.03, 1.9, "highpass", 5200, 2400, 0.55); this.burst(d, t + 0.4, 1.9, "highpass", 3200, 1800, 0.22); }

  /** One running engine per vehicle that can be heard: a low saw and its octave through a filter that opens with speed. */
  private motors = new Map<string, { o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode; p: PannerNode; seen: number }>();
  private motorTick = 0;
  /** `vol` is the loudness close by: 0.09 for the engine someone sits behind, more for those that pass. */
  motor(id: string, at: [number, number, number], load: number, bike: boolean, vol: number) {
    const c = this.ctx; if (!c) return;
    let m = this.motors.get(id);
    if (!m) {
      if (this.motors.size >= 6) return;
      const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createPanner(), h = c.createGain();
      o.type = "sawtooth"; o2.type = "square"; h.gain.value = 0.35; f.type = "lowpass"; f.Q.value = 1.2; g.gain.value = 0;
      p.panningModel = "equalpower"; p.refDistance = 20; p.rolloffFactor = 1; p.maxDistance = 600;
      o.connect(f); o2.connect(h).connect(f); f.connect(g).connect(p).connect(this.out); o.start(); o2.start();
      this.motors.set(id, (m = { o, o2, f, g, p, seen: 0 }));
    }
    const t = c.currentTime, gear = load < 0.25 ? load * 4 : load < 0.55 ? 0.45 + (load - 0.25) * 1.9 : 0.55 + (load - 0.55), hz = (bike ? 62 : 38) + gear * (bike ? 115 : 72);
    m.seen = this.motorTick;
    m.o.frequency.setTargetAtTime(hz, t, 0.08); m.o2.frequency.setTargetAtTime(hz * 0.502, t, 0.08); m.f.frequency.setTargetAtTime(220 + load * 1100, t, 0.1);
    m.g.gain.setTargetAtTime(vol * (0.55 + load * 0.6), t, 0.1);
    m.p.positionX.setTargetAtTime(at[0], t, 0.03); m.p.positionY.setTargetAtTime(at[1], t, 0.03); m.p.positionZ.setTargetAtTime(at[2], t, 0.03);
  }
  /** Call once per frame after every motor: those not mentioned since the last call are switched off. */
  motorsDone() {
    const c = this.ctx; if (!c) return;
    for (const [id, m] of this.motors) if (m.seen !== this.motorTick) { m.g.gain.setTargetAtTime(0, c.currentTime, 0.12); m.o.stop(c.currentTime + 0.7); m.o2.stop(c.currentTime + 0.7); this.motors.delete(id); }
    this.motorTick++;
  }
  count(go: boolean) { const c = this.ctx; if (c) this.tone(this.dest(null, 0.4), c.currentTime, go ? 0.5 : 0.12, go ? 880 : 520, go ? 870 : 515, 0.5, "triangle"); }
  victory() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.42), t = c.currentTime; ([[0, 392], [0.18, 392], [0.36, 523], [0.62, 659], [0.9, 784]] as const).forEach(([o, f], i) => { for (const m of [1, 1.5]) this.tone(d, t + o, i > 3 ? 1.4 : 0.32, f * m, f * m, m === 1 ? 0.4 : 0.14, "sawtooth"); }); }
  /** a confetti cannon and people cheering */
  party() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.4), t = c.currentTime; this.burst(d, t, 0.16, "lowpass", 900, 120, 0.9); for (let i = 0; i < 26; i++) this.burst(d, t + 0.15 + i * 0.09 + Math.random() * 0.06, 0.03, "bandpass", 1500 + Math.random() * 900, 1100, 0.32 * (1 - i / 32), 2); for (const [o, f] of [[0.1, 700], [0.35, 950], [0.7, 820]] as const) this.burst(d, t + o, 1.7, "bandpass", f, f * 1.3, 0.16, 2.2); }
  defeat() { const c = this.ctx; if (!c) return; const d = this.dest(null, 0.45), t = c.currentTime; ([[0, 330], [0.3, 262], [0.65, 196]] as const).forEach(([o, f]) => this.tone(d, t + o, 0.8, f, f * 0.98, 0.4, "triangle")); }
  ui() { const c = this.ctx; if (c) this.click(this.dest(null, 0.28), c.currentTime, 1300, 0.6); }
  hover() { const c = this.ctx, n = performance.now(); if (!c || n - this.lastHover < 60) return; this.lastHover = n; this.click(this.dest(null, 0.07), c.currentTime, 2300, 0.5); }
}
export const sfx = new Sfx();
if (typeof window !== "undefined") for (const e of ["pointerdown", "keydown", "pointerup", "touchend", "click"]) window.addEventListener(e, sfx.unlock, { capture: true });
