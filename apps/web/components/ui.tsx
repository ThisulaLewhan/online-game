"use client";

import { useEffect, useState, type ReactNode } from "react";
import { sfx } from "@/game/audio";
import { useCanFullscreen, useInstallKind } from "@/lib/device";
import { useGame } from "@/stores/game";

export const SLOT_COLORS = ["#d9813a", "#6f9fc2", "#a9bf5c", "#c9594a", "#c7b36b", "#9a86b8", "#5fb0a5", "#cf8aa8", "#ddd8c6", "#a47350"];
export const slotColor = (slot: number) => SLOT_COLORS[slot] ?? "#8c8f86";

export function Btn({ main, className = "", onClick, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { main?: boolean }) {
  return <button type="button" {...p} onClick={(e) => { sfx.ui(); onClick?.(e); }} onPointerEnter={() => sfx.hover()} className={`btn ${main ? "btn-main" : ""} ${className}`} />;
}

export function BackBtn({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={() => { sfx.ui(); onClick(); }} className="flex h-11 shrink-0 items-center gap-2 border border-line bg-steel pl-2.5 pr-4 font-display text-lg font-semibold hover:bg-line active:bg-line">
      <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.500" aria-hidden><path d="M12 4l-6 6 6 6" /></svg>Back
    </button>
  );
}

/** A screen at the side. Its title and Back stay in view while the rest scrolls. */
export function Sheet({ title, onBack, children, wide }: { title: string; onBack?: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!onBack) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onBack();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onBack]);
  return (
    <section className={`slide-in panel absolute inset-y-0 left-0 flex w-full flex-col border-y-0 border-l-0 ${wide ? "max-w-3xl" : "max-w-xl"}`}>
      <header className="flex shrink-0 items-center gap-4 border-b border-line px-8 py-5 lg:px-12 touch:pb-2.5 touch:pl-[calc(var(--sl)+20px)] touch:pr-5 touch:pt-[calc(var(--st)+10px)]">
        {onBack && <BackBtn onClick={onBack} />}
        <h1 className="font-display text-5xl font-bold uppercase leading-none touch:text-4xl short:text-3xl">{title}</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6 lg:px-12 touch:overscroll-contain touch:pb-[calc(var(--sb)+20px)] touch:pl-[calc(var(--sl)+20px)] touch:pr-5 touch:pt-4" data-scroll>{children}</div>
    </section>
  );
}

/** How to put the game on the phone's home screen. Shows nothing on computers or once it is installed. */
export function InstallTip({ className = "" }: { className?: string }) {
  const kind = useInstallKind();
  if (!kind) return null;
  return (
    <p className={`border-l-4 border-ember bg-ink/70 px-3 py-2 leading-snug ${className}`} data-testid="install">
      <b className="block font-display text-lg font-semibold leading-tight">Install on your phone</b>
      {kind === "ios" ? "In Safari, tap Share, then Add to Home Screen." : "In Chrome, tap the \u22ee menu, then Add to Home screen."}
    </p>
  );
}

/** Covers the screen while the phone is upright. The game itself is only played sideways. */
export function TurnPhone({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-ink px-8 text-center font-text [text-shadow:none]" data-testid="sideways" role="alert">
      <svg width="120" height="100" viewBox="0 0 96 80" fill="none" stroke="#e9e6da" strokeWidth="3" aria-hidden><rect x="6" y="26" width="72" height="40" rx="5" /><path d="M66 42v8" /><path d="M56 12a30 30 0 0 1 34 22M91 19v16H76" stroke="#d9813a" /></svg>
      <h2 className="font-display text-3xl font-bold uppercase">Turn your phone sideways</h2>
      <p className="max-w-xs text-ash">{text}</p>
      {children}
    </div>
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
    <div className="pointer-events-none absolute inset-x-0 bottom-44 z-30 flex touch:bottom-auto touch:top-[calc(var(--st)+88px)] tall:top-[calc(var(--st)+126px)] flex-col items-center gap-1.5" aria-live="polite">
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
