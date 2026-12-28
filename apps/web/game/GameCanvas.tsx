"use client";

import { Canvas, advance, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type { PerspectiveCamera } from "three";
import { isTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { activeQuality, qualitySpec, useSettings } from "@/stores/settings";
import { Engine } from "./engine";
import { input } from "./systems/input";

function Host({ onFail }: { onFail: (e: unknown) => void }) {
  const { gl, scene, camera, setDpr } = useThree();
  const engine = useRef<Engine | null>(null);
  useEffect(() => {
    const e = new Engine(gl, scene, camera as PerspectiveCamera, activeQuality(), onFail);
    engine.current = e;
    e.load().catch(onFail);
    if (process.env.NODE_ENV !== "production" || new URLSearchParams(location.search).has("debug") || "__dz" in window) void import("./systems/debug").then((d) => d.expose(gl, scene, camera, e));
    const off = input.attach(gl.domElement);
    return () => { off(); e.dispose(); engine.current = null; };
  }, [gl, scene, camera, setDpr, onFail]);
  // Touch devices get a frame limit: 120 Hz phones would otherwise render twice what the game needs and heat up.
  useEffect(() => {
    if (!isTouch()) return;
    let raf = 0, next = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const gap = 1000 / (engine.current?.target || 30);
      if (t < next - 2) return;
      next = Math.max(next + gap, t);
      advance(t / 1000);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  // A priority above zero hands drawing over to the engine.
  useFrame((_, dt) => engine.current?.update(dt, setDpr), 1);
  return null;
}

/** When the graphics were lost. Phones take them away from a page in the background, or when memory runs short. */
let losses: number[] = [];

export default function GameCanvas() {
  const [q] = useState(() => qualitySpec(activeQuality()));
  const [touch] = useState(isTouch);
  const [life, setLife] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const fail = useRef((e: unknown) => { console.error(e); setFailed(e instanceof Error ? e.message : String(e)); });
  /** Builds everything again. The match goes on meanwhile, and only a device that keeps losing its graphics is asked to reload. */
  const revive = () => {
    const now = Date.now(); losses = [...losses.filter((t) => now - t < 300000), now];
    if (losses.length > 3) { setFailed("The graphics driver reset. Reload to continue."); return; }
    const go = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", go);
      const lower = ({ high: "medium", medium: "low" } as const)[activeQuality() as "high"];
      // Twice in five minutes: it is asking too much of this device.
      if (losses.length > 1 && lower) { useGame.getState().toast("Graphics turned down, this device ran out of memory", "bad"); useSettings.getState().set({ quality: lower }); }
      else setLife((n) => n + 1);
    };
    document.addEventListener("visibilitychange", go); go();
  };
  if (failed) return (
    <div className="absolute inset-0 z-[60] flex flex-col items-start justify-center gap-4 bg-ink p-10">
      <h1 className="font-display text-4xl font-bold uppercase">The map could not load</h1>
      <p className="max-w-lg text-ash">{failed}</p>
      <button className="btn btn-main" onClick={() => location.reload()}>Reload</button>
    </div>
  );
  return (
    <Canvas key={life} className="!absolute inset-0" frameloop={touch ? "never" : "always"} dpr={Math.min(q.dpr, window.devicePixelRatio)} gl={{ antialias: q.antialias && !q.post, powerPreference: touch ? "default" : "high-performance", stencil: !q.post }}
      camera={{ fov: 60, near: 0.08, far: q.view * 2, position: [0, 60, 120] }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => gl.domElement.isConnected && setTimeout(revive), { once: true })}
      fallback={<p className="p-10">This game needs WebGL 2. Turn on hardware acceleration in your browser settings.</p>}>
      <Host onFail={fail.current} />
    </Canvas>
  );
}
