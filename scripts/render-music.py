"""Writes the lobby theme: an original piece in D minor for low strings, horns, choir and field drums.

    python scripts/render-music.py out.wav      (needs numpy)

The game plays apps/web/public/music/lobby.mp3, which is this file as a 128 kbit/s MP3. It ends in silence, so it can loop.
"""
import sys, wave
import numpy as np

SR, BPM = 44100, 84
BEAT = 60 / BPM; BAR = BEAT * 4; BARS = 36
N = int((BARS * BAR + 4) * SR)
rng = np.random.default_rng(7)
NOTE = {"C": 0, "C#": 1, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "Bb": 10}
def hz(name): return 440 * 2 ** ((NOTE[name[:-1]] + 12 * (int(name[-1]) + 1) - 69) / 12)

class Bus:
    def __init__(s): s.l = np.zeros(N); s.r = np.zeros(N)
    def add(s, at, x, pan=0.0):
        i = max(0, int(at * SR)); x = x[: max(0, N - i)]; a = (pan + 1) * np.pi / 4
        s.l[i:i + len(x)] += x * np.cos(a); s.r[i:i + len(x)] += x * np.sin(a)

def table(f, weight, size=2048):
    """One cycle whose harmonics are weighted by their real frequency, so a voice keeps its colour over its range."""
    h = np.arange(1, max(2, min(size // 2 - 1, int(15000 / f)))); spec = np.zeros(size // 2 + 1, complex)
    spec[h] = weight(h * f, h) * np.exp(1j * rng.uniform(0, 2 * np.pi, len(h))); t = np.fft.irfft(spec)
    return t / np.sqrt(np.mean(t ** 2))
def peak(f, c, w, g): return g * np.exp(-((f - c) / w) ** 2)
def string_dark(f, h): return 1 / h * (1 + peak(f, 280, 120, 0.8)) / (1 + (f / 1300) ** 2)
def string_bright(f, h): return 1 / h * (1 + peak(f, 280, 120, 0.6) + peak(f, 1200, 500, 0.7) + peak(f, 2700, 700, 0.8)) / (1 + (f / 4200) ** 3)
def horn_dark(f, h): return np.exp(-f / 420) * (1 + peak(f, 380, 200, 0.9))
def horn_bright(f, h): return np.exp(-f / 1250) * (1 + peak(f, 420, 250, 0.9) + peak(f, 1100, 400, 0.6))
def choir(f, h): return 1 / h ** 0.6 * (0.05 + peak(f, 620, 190, 1.0) + peak(f, 1080, 180, 0.55) + peak(f, 2700, 350, 0.16) + peak(f, 220, 130, 0.5))

def env(n, a, r):
    e = np.ones(n); i, j = max(1, int(a * SR)), max(1, int(r * SR)); i = min(i, n); j = min(j, n)
    e[:i] = np.sin(np.linspace(0, np.pi / 2, i)) ** 2; e[-j:] *= np.cos(np.linspace(0, np.pi / 2, j)) ** 2
    return e
def play(f, dur, dark, bright, shine, voices, cents, vib, scoop=0.0):
    """Several players on one note. `shine` moves from the dark cycle to the bright one over time."""
    n = round(dur * SR); t = np.arange(n) / SR; out = np.zeros(n); a = table(f, dark); b = table(f, bright)
    for _ in range(voices):
        c = rng.normal(0, cents) + vib * np.sin(2 * np.pi * rng.uniform(4.8, 5.9) * t + rng.uniform(0, 6)) * np.minimum(1, t / 0.5) - scoop * np.exp(-t / 0.05)
        p = (np.cumsum(f * 2 ** (c / 1200)) / SR + rng.uniform()) % 1 * 2048; i = p.astype(int) % 2048; k = p - np.floor(p); j = (i + 1) % 2048
        out += (a[i] * (1 - k) + a[j] * k) * (1 - shine) + (b[i] * (1 - k) + b[j] * k) * shine
    return out / np.sqrt(voices)

def bow(bus, at, name, dur, vel, pan=0.0, bright=0.5, attack=0.18):
    n = int((dur + 0.25) * SR); bus.add(at, play(hz(name), n / SR, string_dark, string_bright, np.full(n, bright), 7, 7, 7) * env(n, attack, 0.3) * vel, pan)
def spic(bus, at, name, vel, pan):
    n = int(0.34 * SR); t = np.arange(n) / SR
    x = play(hz(name), n / SR, string_dark, string_bright, np.exp(-t / 0.05) * 0.9, 4, 6, 0) * np.exp(-t / 0.085) * env(n, 0.006, 0.05)
    bus.add(at + rng.normal(0, 0.004), x * vel, pan)
def horn(bus, at, name, dur, vel, pan=0.0, power=0.5):
    n = int((dur + 0.12) * SR); t = np.arange(n) / SR
    s = power * (0.45 + 0.55 * np.exp(-t / 0.35)) * np.minimum(1, t / 0.07)
    bus.add(at + rng.normal(0, 0.005), play(hz(name), n / SR, horn_dark, horn_bright, np.clip(s, 0, 1), 4, 4, 3.5, 35) * env(n, 0.055, 0.16) * vel, pan)
def sing(bus, at, name, dur, vel, pan):
    n = int((dur + 0.6) * SR); bus.add(at, play(hz(name), n / SR, choir, choir, np.zeros(n), 9, 11, 14) * env(n, 0.5, 0.8) * vel, pan)

def band(x, lo, hi):
    s = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); s *= 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4); return np.fft.irfft(s, len(x))
def drum(bus, at, vel, f=62, long=0.55, pan=0.0):
    n = int(1.8 * SR); t = np.arange(n) / SR; ph = 2 * np.pi * np.cumsum(f * (1 + 0.9 * np.exp(-t / 0.028))) / SR
    x = np.sin(ph) * np.exp(-t / long) + 0.45 * np.sin(ph * 1.59) * np.exp(-t / 0.16) + 0.28 * np.sin(ph * 2.3) * np.exp(-t / 0.09)
    x += band(rng.normal(0, 1, n), 90, 1700) * np.exp(-t / 0.022) * 1.5 + band(rng.normal(0, 1, n), 1500, 6000) * np.exp(-t / 0.006) * 0.5
    bus.add(at + rng.normal(0, 0.003), np.tanh(x * 1.2) * vel, pan)
SNARE = [band(rng.normal(0, 1, int(0.4 * SR)), 900, 7500) for _ in range(4)]
def snare(bus, at, vel, pan=0.12):
    x = SNARE[rng.integers(4)]; t = np.arange(len(x)) / SR
    bus.add(at + rng.normal(0, 0.003), (x * np.exp(-t / (0.035 + 0.05 * vel)) + 0.5 * np.sin(2 * np.pi * 196 * t) * np.exp(-t / 0.05)) * vel, pan)
def swell(bus, at, dur, vel):
    n = int((dur + 3) * SR); t = np.arange(n) / SR; e = np.where(t < dur, (t / dur) ** 3, np.exp(-(t - dur) / 0.8))
    bus.add(at, band(rng.normal(0, 1, n), 3000, 11000) * e * vel, -0.3); bus.add(at, band(rng.normal(0, 1, n), 2600, 9000) * e * vel, 0.35)

low, short, high, brass, voice, drums, metal = (Bus() for _ in range(7))
CHORD = {"Dm": ("D", "F", "A"), "Bb": ("Bb", "D", "F"), "C": ("C", "E", "G"), "F": ("F", "A", "C"), "Gm": ("G", "Bb", "D"), "A": ("A", "C#", "E")}
ONE = ["Dm", "Dm", "Bb", "C", "Dm", "F", "Gm", "A"]; TWO = ["Bb", "C", "Dm", "F", "Gm", "Bb", "C", "A"]
# (note, beats): the call, and the answer that climbs over it
CALL = [("D4", 2), ("A3", 1), ("D4", 1), ("E4", 1.5), ("F4", .5), ("E4", 2), ("D4", 2), ("F4", 2), ("G4", 1.5), ("F4", .5), ("E4", 2), ("A4", 3), ("G4", 1), ("F4", 2), ("C4", 2), ("Bb4", 1.5), ("A4", .5), ("G4", 2), ("E4", 2), ("C#4", 2)]
RISE = [("D5", 2), ("F5", 2), ("E5", 1.5), ("D5", .5), ("C5", 2), ("A4", 1), ("D5", 1), ("F5", 2), ("C5", 3), ("A4", 1), ("Bb4", 1.5), ("C5", .5), ("D5", 2), ("F5", 3), ("D5", 1), ("E5", 2), ("G5", 2), ("E5", 2), ("C#5", 2)]
def shift(name, o): return name[:-1] + str(int(name[-1]) + o)
def line(bar, notes, fn):
    at = bar * BAR
    for name, beats in notes: fn(at, name, beats * BEAT); at += beats * BEAT
def bass(name): return name + ("2" if name in "CDEF" else "1")

def ground(bar, chords, vel, bright):
    for i, c in enumerate(chords):
        root, third, fifth = CHORD[c]; at = (bar + i) * BAR
        bow(low, at, bass(root), BAR, vel, -0.1, bright); bow(low, at, shift(bass(root), 1), BAR, vel * 0.6, 0.25, bright)
        bow(low, at, fifth + "3" if fifth in "CDEF" else fifth + "2", BAR, vel * 0.42, 0.35, bright)
def motor(bar, chords, vel, top=False):
    """Short bows in sixteenths. The accents fall 3 + 3 + 2, which is what makes it march forward."""
    for i, c in enumerate(chords):
        root, third, fifth = CHORD[c]; r = bass(root); r = shift(r, 1)
        for k in range(16):
            hit = k % 8 in (0, 3, 6); note = r if k % 8 not in (3, 6) else (fifth + ("3" if fifth not in "CDEF" else "4") if k % 8 == 3 else shift(r, 1))
            spic(short, (bar + i) * BAR + k * BEAT / 4, note, vel * (1 if hit else 0.45), -0.35 if k % 2 else -0.15)
            if top and hit: spic(short, (bar + i) * BAR + k * BEAT / 4, third + "4", vel * 0.7, 0.4)
def chords_for(bar, chords, fn, octv):
    for i, c in enumerate(chords):
        for j, x in enumerate(CHORD[c]): fn((bar + i) * BAR, x + str(octv), BAR * 0.97, (j - 1) * 0.5)

# 0-3: far away. A held D, single drums, the first notes of the call on one horn.
for b in (0, 2): bow(low, b * BAR, "D2", 2 * BAR, 0.5, -0.1, 0.15, 1.4); bow(low, b * BAR, "A2", 2 * BAR, 0.26, 0.3, 0.12, 1.8)
for b in range(4): drum(drums, b * BAR, 0.5 + 0.06 * b, 48, 0.9); drum(drums, b * BAR + BEAT * 0.5, 0.26, 58)
for at, name, d in ((1, "D4", 2), (1.5, "A3", 1), (1.75, "D4", 1), (2, "E4", 4)): horn(brass, at * BAR, name, d * BEAT, 0.34, -0.2, 0.12)
chords_for(3, ["Dm"], lambda a, n, d, p: sing(voice, a, n, d, 0.12, p), 4)
swell(metal, 3 * BAR, BAR, 0.06)
# 4-11: the motor starts and the horns play the call.
ground(4, ONE, 0.42, 0.25); motor(4, ONE, 0.42)
line(4, CALL, lambda a, n, d: horn(brass, a, n, d, 0.5, -0.2, 0.35))
for b in range(4, 12):
    for k, v in ((0, .75), (1.5, .4), (2, .3), (3, .5), (3.5, .32)): drum(drums, b * BAR + k * BEAT, v, 60 if k else 50, 0.5, -0.1 if k else 0)
swell(metal, 11 * BAR, BAR, 0.12)
# 12-19: again with violins above, the snare marching and the choir underneath.
ground(12, ONE, 0.46, 0.4); motor(12, ONE, 0.5, True)
line(12, CALL, lambda a, n, d: (horn(brass, a, n, d, 0.52, -0.2, 0.5), horn(brass, a, shift(n, -1), d, 0.3, 0.2, 0.45), bow(high, a, shift(n, 1), d, 0.27, 0.3, 0.6, 0.09)))
chords_for(12, ONE, lambda a, n, d, p: sing(voice, a, n, d, 0.13, p), 4)
def march(b, vel):
    for k, v in ((0, .5), (.5, .2), (.75, .25), (1, .7), (1.5, .25), (2, .45), (2.5, .22), (2.75, .27), (3, .75), (3.25, .3), (3.5, .4), (3.75, .45)): snare(drums, b * BAR + k * BEAT, v * vel)
for b in range(12, 20):
    march(b, 0.2)
    for k, v in ((0, .9), (1.5, .5), (2, .55), (3, .6), (3.5, .42)): drum(drums, b * BAR + k * BEAT, v, 58 if k else 48, 0.55, 0.12 if k else 0)
for k in range(16): snare(drums, 19 * BAR + k * BEAT / 4, 0.05 + 0.012 * k, -0.1)
swell(metal, 19 * BAR, BAR, 0.24)
# 20-27: everyone. The answer climbs in trumpets and violins over full choir and drums.
ground(20, TWO, 0.55, 0.55); motor(20, TWO, 0.55, True)
line(20, RISE, lambda a, n, d: (horn(brass, a, n, d, 0.44, 0.15, 0.85), horn(brass, a, shift(n, -1), d, 0.5, -0.25, 0.7), bow(high, a, shift(n, 1), d, 0.24, 0.35, 0.75, 0.08), bow(high, a, n, d, 0.24, -0.35, 0.6, 0.08)))
chords_for(20, TWO, lambda a, n, d, p: sing(voice, a, n, d, 0.24, p), 4); chords_for(20, TWO, lambda a, n, d, p: horn(brass, a, n, d, 0.17, p * 0.8, 0.4), 3)
for b in range(20, 28):
    march(b, 0.3)
    for k, v in ((0, 1), (.75, .45), (1.5, .7), (2, .6), (2.75, .4), (3, .75), (3.5, .55)): drum(drums, b * BAR + k * BEAT, v, 57 if k else 45, 0.6, -0.15 if k % 1 else 0.1)
swell(metal, 27 * BAR, BAR, 0.24)
# 28-35: it lands, and walks away the way it came. The last bars are only the hall.
for at in (28, 30): drum(drums, at * BAR, 1.0 if at == 28 else 0.6, 42, 1.0)
for j, n in enumerate(("D3", "A3", "D4", "F4")): horn(brass, 28 * BAR, n, BAR * 1.5, 0.3, (j - 1.5) * 0.3, 0.5)
chords_for(28, ["Dm"], lambda a, n, d, p: sing(voice, a, n, d * 1.8, 0.2, p), 4)
motor(28, ["Dm", "Dm", "Bb", "C"], 0.26)
ground(28, ["Dm", "Dm", "Bb", "C"], 0.36, 0.2); bow(low, 32 * BAR, "D2", 2.2 * BAR, 0.42, -0.1, 0.1); bow(low, 32 * BAR, "A2", 2.2 * BAR, 0.2, 0.3, 0.1)
line(30, [("D4", 2), ("F4", 2), ("G4", 1.5), ("F4", .5), ("E4", 2), ("D4", 5)], lambda a, n, d: horn(brass, a, n, d, 0.32, -0.2, 0.12))
for b, v in ((31, .4), (32, .5), (33, .3)): drum(drums, b * BAR, v, 48, 0.9); drum(drums, b * BAR + BEAT * 0.5, v * 0.5, 58)

def hall(x, seed, sec=2.9):
    """A big dark room: noise that dies away, its highs first."""
    g = np.random.default_rng(seed); n = int(sec * SR); t = np.arange(n) / SR; ir = np.zeros(n)
    for lo, hi, decay in ((60, 400, 0.62), (400, 2000, 0.5), (2000, 7000, 0.26)): ir += band(g.normal(0, 1, n), lo, hi) * np.exp(-t / decay)
    ir[: int(0.018 * SR)] = 0; ir /= np.sqrt(np.sum(ir ** 2)); size = 1 << int(np.ceil(np.log2(len(x) + n)))
    return np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
MIX = ((low, 0.17, 0.25), (short, 0.42, 0.3), (high, 0.27, 0.5), (brass, 0.2, 0.5), (voice, 0.22, 0.8), (drums, 0.35, 0.3), (metal, 0.5, 0.4))
out = []
for side, seed in (("l", 1), ("r", 2)):
    dry = sum(getattr(b, side) * g for b, g, _ in MIX); send = sum(getattr(b, side) * g * w for b, g, w in MIX)
    out.append(band(dry + hall(send, seed), 28, 15000))
x = np.stack(out, 1); x = np.tanh(x / np.percentile(np.abs(x), 99.9) * 0.95); x *= 0.84 / np.abs(x).max()
fade = int(3 * SR); x[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 2
if __name__ == "__main__":
    for b in range(0, BARS, 4): print(f"bars {b}-{b + 3}: {20 * np.log10(np.sqrt(np.mean(x[int(b * BAR * SR):int((b + 4) * BAR * SR)] ** 2)) + 1e-9):.1f} dB")
    for n, (b, g, _) in zip(("low", "short", "high", "brass", "voice", "drums", "metal"), MIX): seg = b.l[int(20 * BAR * SR):int(28 * BAR * SR)] * g; print(n, f"{20 * np.log10(np.sqrt(np.mean(seg ** 2)) + 1e-9):.1f}")
    s = np.abs(np.fft.rfft(x.mean(1))) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR)
    for lo, hi in ((20, 80), (80, 250), (250, 800), (800, 2500), (2500, 6000), (6000, 15000)): print(f"{lo}-{hi} Hz {10 * np.log10(s[(f >= lo) & (f < hi)].sum() / s.sum()):.1f} dB")
    with wave.open(sys.argv[1], "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype("<i2").tobytes())
    print("seconds", len(x) / SR)
