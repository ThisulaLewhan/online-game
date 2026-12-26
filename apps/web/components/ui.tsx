"use client";

import { useEffect, useState, type ReactNode } from "react";
import { sfx } from "@/game/audio";
import { useCanFullscreen } from "@/lib/device";
import { useGame } from "@/stores/game";

export const SLOT_COLORS = ["#d9813a", "#6f9fc2", "#a9bf5c", "#c9594a", "#c7b36b", "#9a86b8"];

export function Btn({ main, className = "", onClick, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { main?: boolean }) {
  return <button type="button" {...p} onClick={(e) => { sfx.ui(); onClick?.(e); }} onPointerEnter={() => sfx.hover()} className={`btn ${main ? "btn-main" : ""} ${className}`} />;
}

export function Sheet({ title, onBack, children, wide }: { title: string; onBack?: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!onBack) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onBack();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onBack]);
  return (
    <section className={`slide-in panel absolute inset-y-0 left-0 flex w-full flex-col overflow-y-auto border-y-0 border-l-0 px-8 py-8 lg:px-12 touch:pb-[calc(var(--sb)+20px)] touch:pl-[calc(var(--sl)+20px)] touch:pr-5 touch:pt-[calc(var(--st)+18px)] touch:overscroll-contain ${wide ? "max-w-3xl" : "max-w-xl"}`}>
      <header className="mb-7 flex items-center justify-between touch:mb-5 short:mb-3">
        <h1 className="font-display text-5xl font-bold uppercase leading-none touch:text-4xl short:text-3xl">{title}</h1>
        {onBack && <Btn onClick={onBack} className="h-10 text-base">Back</Btn>}
      </header>
      {children}
    </section>
  );
}

export function ErrorLine() {
  const error = useGame((s) => s.error);
  if (!error) return null;
  return <p role="alert" className="border-l-4 border-blood bg-blood/15 px-4 py-3 text-bone">{error}</p>;
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-44 z-30 flex touch:bottom-auto touch:top-[calc(var(--st)+46px)] tall:top-[calc(var(--st)+126px)] flex flex-col items-center gap-1.5" aria-live="polite">
      {toasts.map((t) => (
        <p key={t.key} className={`hud-shadow bg-ink/70 px-4 py-1.5 font-display text-lg font-medium touch:px-3 touch:py-0.5 touch:text-base ${t.tone === "good" ? "text-olive" : t.tone === "bad" ? "text-ember" : "text-bone"}`}>{t.text}</p>
      ))}
    </div>
  );
}

export function useFullscreen() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => setOn(!!document.fullscreenElement);
    f();
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const toggle = () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
  return [on, toggle] as const;
}
export function FullscreenBtn({ className = "" }: { className?: string }) {
  const [on, toggle] = useFullscreen();
  if (!useCanFullscreen()) return null;
  return <Btn onClick={toggle} className={className}>{on ? "Exit full screen" : "Full screen"}</Btn>;
}

export function Choice<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void; disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-ash">{label}</legend>
      <div className="flex">
        {options.map((o) => (
          <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => { sfx.ui(); onChange(o.id); }}
            className={`-ml-px h-11 min-w-12 flex-1 border px-3 font-display text-lg font-semibold first:ml-0 ${o.id === value ? "border-bone bg-bone text-ink" : "border-line bg-steel text-bone enabled:hover:bg-line disabled:text-ash"}`}>
            {o.name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
