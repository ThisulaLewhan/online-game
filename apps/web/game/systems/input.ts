import { BTN, MODES, clamp, type DropWhat, type ThrowKind } from "@dropzone/shared";
import { enterGameView, isTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { useSettings } from "@/stores/settings";

/** Radians per CSS pixel dragged. A swipe across half a phone turns roughly a third of a circle. */
const TOUCH_LOOK = 0.0062;

export type Action = "reload" | "slot0" | "slot1" | "pickup" | "heal" | "next" | "prev" | "sightUp" | "sightDown" | "sight" | "swap" | "use" | "also" | "seat" | "jump" | "lamp" | "flare" | `drop:${DropWhat}`;
/** Rows of the bag, in the order it lists them. The number keys drop them while it is open. */
export const BAG: DropWhat[] = ["slot0", "slot1", "vest", "helmet", "medkit", "frag", "smoke", "fuelcan", "ghillie", "ammo556", "ammo762", "ammo9", "ammo50", "shells", "flare"];
/** The key that drops each line of the bag: the whole number row, then the three keys behind P. A kind of thing always keeps its key. */
export const BAG_KEYS: [code: string, label: string][] = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n): [string, string] => [`Digit${n}`, String(n)]), ["Minus", "-"], ["Equal", "="], ["BracketLeft", "["], ["BracketRight", "]"], ["Backslash", "\\"]];

/**
 * Player input. On desktop it is live while the pointer is locked to the game. On touch devices there is no
 * pointer to lock, so `locked` just means "playing, not in the menu" and the on-screen controls feed the same fields.
 */
class Input {
  yaw = 0; pitch = 0;
  fire = false; aim = false;
  /** set on press, cleared by whoever consumes it */
  clicked = false;
  locked = false;
  /**
   * The match has begun but the browser has not handed over the pointer yet, which it only does after a click or key.
   * Until then the mouse steers as it is and the first press takes the pointer.
   */
  private loose = false;
  /** the full map or the choice of weapons is open on a desktop: the mouse belongs to it, the keys still move the player */
  mapping = false;
  /** 0 standing, 1 crouched, 2 lying down. Each control press switches it; nothing has to be held. */
  stance: 0 | 1 | 2 = 0;
  /** standing up with the jump control must not also jump until it is pressed again */
  private rising = false;
  /** movement bits held on the on-screen controls */
  touchButtons = 0;
  /** the on-screen stick keeps running with nobody touching it */
  auto = false;
  /** puts the on-screen stick back to rest */
  onRest: (() => void) | null = null;
  /** crosshair is on an opponent: touch look slows down slightly so small corrections are possible with a thumb */
  onTarget = false;
  /** look speed multiplier while looking through a scope */
  zoom = 1;
  /** the on-screen control for holding one's breath is down */
  touchSteady = false;
  /** a grenade held ready to throw, and the one just let go */
  cook: ThrowKind | null = null; hurl: ThrowKind | null = null;
  /** when the player last turned the view themselves */
  looked = 0;
  private wheelAt = 0;
  private touch = false;
  private keys = new Set<string>();
  private el: HTMLElement | null = null;
  onAction: ((a: Action) => void) | null = null;

  attach(el: HTMLElement) {
    this.el = el;
    const lock = () => {
      if (this.touch) return;
      this.locked = document.pointerLockElement === el; this.settle(false);
      const g = useGame.getState();
      if (this.mapping && !this.locked) { this.fire = this.aim = this.clicked = false; this.cook = this.hurl = null; return; }
      if (!this.locked) this.release(); else if (g.mapOpen || g.kitOpen) g.set({ mapOpen: false, kitOpen: false });
      if (g.screen === "lobby" && g.lobby && g.lobby.phase !== "lobby" && !g.result) g.set({ paused: !this.locked });
    };
    const move = (e: MouseEvent) => {
      if (!this.locked || this.touch || this.mapping) return;
      // Some browsers emit a single huge delta right after locking.
      if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return;
      const s = useSettings.getState(), k = 0.0022 * s.sensitivity * (this.aim ? s.aimSensitivity : 1) * this.zoom;
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) this.looked = performance.now();
      this.yaw -= e.movementX * k;
      this.pitch = clamp(this.pitch - e.movementY * k * (s.invertY ? -1 : 1), -1.35, 1.35);
    };
    const down = (e: MouseEvent) => {
      if (!this.locked || this.touch) return;
      if (this.loose && !this.mapping) this.grab();
      if (e.button === 0) { this.fire = true; this.clicked = true; }
      if (e.button === 2) this.aim = true;
    };
    // One notch, one step. Trackpads send a stream of small moves, so those are added up.
    const wheel = (e: WheelEvent) => {
      const way = useSettings.getState().wheel;
      if (!this.locked || this.touch || !this.aim || way === "off") return;
      const d = e.deltaMode ? e.deltaY * 40 : e.deltaY;
      this.wheelAt = Math.sign(d) === Math.sign(this.wheelAt) ? this.wheelAt + d : d;
      if (Math.abs(this.wheelAt) < 50) return;
      this.onAction?.(this.wheelAt < 0 === (way === "up") ? "sightUp" : "sightDown"); this.wheelAt = 0;
    };
    const up = (e: MouseEvent) => { if (this.touch) return; if (e.button === 0) this.fire = false; if (e.button === 2) this.aim = false; };
    const kd = (e: KeyboardEvent) => {
      if (this.mapping) {
        const g = useGame.getState();
        if (e.code === "Escape" || e.code === (g.kitOpen ? "KeyL" : "KeyM")) { if (!e.repeat) g.set({ mapOpen: false, kitOpen: false }); return; }
        if (!/^(Key[WASD]|Shift(Left|Right)|Space)$/.test(e.code)) return;
        e.preventDefault();
        if (!e.repeat) { this.keys.add(e.code); if (e.code === "Space") this.pressJump(); }
        return;
      }
      if (!this.locked) return;
      if (this.loose) { if (e.code === "Escape") { this.locked = false; this.settle(false); this.release(); useGame.getState().set({ paused: true }); return; } if (e.code !== "KeyM" && e.code !== "KeyL") this.grab(); }
      if (e.code === "Tab" || e.code === "Space" || e.altKey) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "Tab") useGame.getState().set({ board: true });
      this.keys.add(e.code);
      const a = ({ KeyR: "reload", Digit1: "slot0", Digit2: "slot1", KeyE: "pickup", KeyF: "use", KeyB: "also", KeyX: "seat", KeyH: "heal", KeyQ: "sight", KeyV: "lamp", KeyN: "flare", KeyD: "next", KeyA: "prev" } as const)[e.code as "KeyR"];
      const g = useGame.getState(), row = g.bag ? BAG_KEYS.findIndex(([code]) => code === e.code) : -1;
      if (row >= 0) { e.preventDefault(); this.onAction?.(`drop:${BAG[row]}`); return; }
      if (a) this.onAction?.(a);
      if (e.code === "KeyG") this.ready("frag");
      if (e.code === "KeyT") this.ready("smoke");
      if (e.code === "KeyK") { const s = useSettings.getState(); s.set({ keyHints: !s.keyHints }); }
      if (e.code === "KeyI") g.set({ bag: !g.bag });
      if (e.code === "KeyC") this.toggle(1);
      if (e.code === "KeyZ") this.toggle(2);
      if (e.code === "Space") this.pressJump();
      if (e.code === "KeyL" && g.lobby && MODES[g.lobby.mode].loadout) g.set({ kitOpen: true });
      if (e.code === "KeyM") useGame.getState().set({ mapOpen: !useGame.getState().mapOpen });
    };
    const ku = (e: KeyboardEvent) => { this.keys.delete(e.code); if (e.code === "KeyG") this.letGo("frag"); if (e.code === "KeyT") this.letGo("smoke"); if (e.code === "Space") this.rising = false; if (e.code === "Tab") useGame.getState().set({ board: false }); };
    const blur = () => this.release();
    const menu = (e: Event) => e.preventDefault();
    const chart = useGame.subscribe((s, was) => { const open = s.mapOpen || s.kitOpen; if (open !== (was.mapOpen || was.kitOpen)) this.chart(open); });
    document.addEventListener("pointerlockchange", lock); document.addEventListener("mousemove", move); document.addEventListener("mousedown", down); document.addEventListener("mouseup", up); document.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("blur", blur); el.addEventListener("contextmenu", menu);
    return () => {
      chart();
      document.removeEventListener("pointerlockchange", lock); document.removeEventListener("mousemove", move); document.removeEventListener("mousedown", down); document.removeEventListener("mouseup", up); document.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", blur); el.removeEventListener("contextmenu", menu);
      this.release();
    };
  }
  /** Opening the map or the choice of weapons lets go of the pointer, closing it takes the pointer back. */
  private chart(open: boolean) {
    if (this.touch) return;
    if (open) {
      if (!this.locked) return;
      this.mapping = true;
      if (document.pointerLockElement) document.exitPointerLock(); else { this.locked = false; this.settle(false); }
      return;
    }
    if (!this.mapping) return;
    this.mapping = false;
    const g = useGame.getState();
    if (this.locked || g.result || g.screen !== "lobby" || !g.lobby || g.lobby.phase === "lobby") return;
    // If the browser will not give the pointer back yet, the next press asks again.
    this.begin();
  }
  private grab() { try { const p = this.el?.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* the next press tries again */ } }
  private settle(loose: boolean) { this.loose = loose; if (this.el) this.el.style.cursor = loose ? "none" : ""; }
  /** Hands over control the moment a match starts, without asking for a click first. `free` leaves the mouse to the page for now. */
  begin(free = false) {
    if (isTouch()) { this.engageTouch(); return; }
    if (this.locked) return;
    this.locked = true; this.settle(true); useGame.getState().set({ paused: false });
    if (!free) this.grab();
  }
  lock() {
    if (isTouch()) { this.engageTouch(); void enterGameView(); return; }
    // Chrome refuses to re-lock for about a second after Escape; the pause menu simply stays up.
    this.grab();
  }
  /** Touch play needs no permission from the browser, so a match can hand over control the moment it starts. */
  engageTouch() {
    if (!isTouch()) return;
    this.touch = this.locked = true;
    useGame.getState().set({ paused: false });
  }
  /** Opens the in-match menu on touch devices; Escape does this on desktop. */
  pauseTouch() {
    if (!this.touch) return;
    this.locked = false; this.release();
    useGame.getState().set({ paused: true });
  }
  /** Gives control back to the page, however it was taken. */
  unlock() {
    this.mapping = false;
    if (this.touch || this.loose) { this.touch = this.locked = false; this.settle(false); this.release(); }
    document.exitPointerLock?.();
  }
  look(dx: number, dy: number) {
    if (!this.locked) return;
    const s = useSettings.getState(), k = TOUCH_LOOK * s.touchSensitivity * (this.aim ? s.aimSensitivity : 1) * (this.onTarget ? 0.6 : 1) * this.zoom;
    this.looked = performance.now();
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k * 0.8 * (s.invertY ? -1 : 1), -1.35, 1.35);
  }
  /** Holding takes aim, letting go throws. */
  ready(k: ThrowKind) { if (this.locked) this.cook = k; }
  letGo(k: ThrowKind) { if (this.cook === k) { this.cook = null; this.hurl = k; } }
  toggle(to: 1 | 2) { this.stopRun(); this.stance = this.stance === to ? 0 : to; }
  /** From a crouch or lying down, the first press gets the player up. The next one jumps. */
  pressJump() { this.rising = this.stance > 0; this.stance = 0; this.onAction?.("jump"); }
  jumpPad(down: boolean) { if (down) { this.pressJump(); this.touchButtons |= BTN.JUMP; } else { this.rising = false; this.touchButtons &= ~BTN.JUMP; } }
  stand() { this.stance = 0; this.rising = false; }
  get stanceBits() { return this.stance === 2 ? BTN.PRONE : this.stance ? BTN.CROUCH : 0; }
  /** Shift only sprints while not aiming, so behind a scope it holds the breath. */
  get steady() { return this.touchSteady || this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"); }
  private wasRun = false;
  /** Starting to run gets a crouched or lying player up. Going down in the middle of a run still works. Call once per frame. */
  runUp(able: boolean) {
    const b = this.buttons, run = !!(b & BTN.SPRINT && b & BTN.FWD);
    if (run && !this.wasRun && able && !this.aim && this.stance) this.stand();
    this.wasRun = run;
  }
  /** Ends the running lock. Anything that asks for a steady hand or another way of moving does this. */
  stopRun() { if (this.auto) this.rest(); }
  private rest() { this.auto = false; this.touchButtons &= ~(BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT | BTN.SPRINT); this.onRest?.(); }
  private release() { this.rest(); this.touchSteady = false; this.keys.clear(); useGame.getState().set({ board: false }); this.touchButtons = 0; this.fire = this.aim = this.clicked = false; this.cook = this.hurl = null; }
  get buttons() {
    const k = this.keys;
    const b = (k.has("KeyW") ? BTN.FWD : 0) | (k.has("KeyS") ? BTN.BACK : 0) | (k.has("KeyA") ? BTN.LEFT : 0) | (k.has("KeyD") ? BTN.RIGHT : 0)
      | (k.has("ShiftLeft") || k.has("ShiftRight") ? BTN.SPRINT : 0) | (k.has("Space") ? BTN.JUMP : 0) | this.stanceBits | (this.aim ? BTN.AIM : 0) | this.touchButtons;
    return this.rising ? b & ~BTN.JUMP : b;
  }
}
export const input = new Input();
