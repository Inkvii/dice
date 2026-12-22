/**
 * Pointer handling (mouse, touch and pen) directly on the canvas. Positions
 * are reported in normalised device coordinates (-1..1, y up).
 */
export interface PointerHandlers {
  onDown(x: number, y: number, time: number): void;
  onMove(x: number, y: number, time: number): void;
  onUp(x: number, y: number, time: number): void;
  /** Pointer was cancelled (e.g. the browser took over the touch). Treated as a release. */
  onCancel(): void;
}

/** Height (CSS px) of the bottom strip where a press does not start a roll. */
const BOTTOM_DEADZONE_PX = 40;

export class PointerInput {
  private readonly canvas: HTMLCanvasElement;
  private readonly handlers: PointerHandlers;
  private activePointer: number | null = null;
  /** Last known pointer position (NDC), also updated while hovering. */
  readonly position = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, handlers: PointerHandlers) {
    this.canvas = canvas;
    this.handlers = handlers;
    canvas.addEventListener('pointerdown', this.handleDown);
    canvas.addEventListener('pointermove', this.handleMove);
    canvas.addEventListener('pointerup', this.handleUp);
    canvas.addEventListener('pointercancel', this.handleCancel);
    canvas.addEventListener('lostpointercapture', this.handleLostCapture);
    canvas.addEventListener('contextmenu', this.preventDefault);
  }

  get isDown(): boolean {
    return this.activePointer !== null;
  }

  private toNdc(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    this.position.x = x;
    this.position.y = y;
    return { x, y };
  }

  private handleDown = (e: PointerEvent) => {
    // Left mouse button, or a primary touch / pen contact.
    if (!e.isPrimary || e.button !== 0 || this.activePointer !== null) return;
    // Bottom strip is a deadzone: presses there must not start a roll.
    if (e.clientY > this.canvas.getBoundingClientRect().bottom - BOTTOM_DEADZONE_PX) return;
    e.preventDefault();
    this.activePointer = e.pointerId;
    try {
      // Keep receiving moves / the release even if the pointer leaves the canvas.
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Capture can fail for synthetic or already-released pointers; input still works.
    }
    const p = this.toNdc(e);
    this.handlers.onDown(p.x, p.y, e.timeStamp);
  };

  private handleMove = (e: PointerEvent) => {
    if (this.activePointer === null) {
      if (e.isPrimary) this.toNdc(e);
      return;
    }
    if (e.pointerId !== this.activePointer) return;
    // Coalesced events give us every sample between frames for an accurate velocity.
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const ce of events.length ? events : [e]) {
      const p = this.toNdc(ce);
      this.handlers.onMove(p.x, p.y, ce.timeStamp);
    }
  };

  private handleUp = (e: PointerEvent) => {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    const p = this.toNdc(e);
    this.handlers.onUp(p.x, p.y, e.timeStamp);
  };

  private handleCancel = (e: PointerEvent) => {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
    this.handlers.onCancel();
  };

  private handleLostCapture = (e: PointerEvent) => {
    // Capture can be lost without a pointerup (e.g. element hidden); treat as cancel.
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
    this.handlers.onCancel();
  };

  private preventDefault = (e: Event) => e.preventDefault();

  dispose(): void {
    if (this.activePointer !== null && this.canvas.hasPointerCapture(this.activePointer)) {
      this.canvas.releasePointerCapture(this.activePointer);
    }
    this.activePointer = null;
    this.canvas.removeEventListener('pointerdown', this.handleDown);
    this.canvas.removeEventListener('pointermove', this.handleMove);
    this.canvas.removeEventListener('pointerup', this.handleUp);
    this.canvas.removeEventListener('pointercancel', this.handleCancel);
    this.canvas.removeEventListener('lostpointercapture', this.handleLostCapture);
    this.canvas.removeEventListener('contextmenu', this.preventDefault);
  }
}

/** Keeps a short history of world-space samples to estimate the recent velocity. */
export class VelocityTracker {
  private samples: { t: number; x: number; z: number }[] = [];
  private readonly windowMs: number;

  constructor(windowMs: number) {
    this.windowMs = windowMs;
  }

  reset(): void {
    this.samples.length = 0;
  }

  push(t: number, x: number, z: number): void {
    this.samples.push({ t, x, z });
    const cutoff = t - this.windowMs * 3;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) this.samples.shift();
  }

  /** Average velocity (units/s) over the last `windowMs` before `now`. */
  velocity(now: number): { x: number; z: number } {
    const s = this.samples;
    if (s.length < 2) return { x: 0, z: 0 };
    const last = s[s.length - 1];
    // A pointer that stopped moving before release has no velocity.
    if (now - last.t > this.windowMs) return { x: 0, z: 0 };
    let first = last;
    for (let i = s.length - 1; i >= 0; i--) {
      first = s[i];
      if (last.t - s[i].t >= this.windowMs) break;
    }
    const dt = (last.t - first.t) / 1000;
    if (dt <= 1e-4) return { x: 0, z: 0 };
    return { x: (last.x - first.x) / dt, z: (last.z - first.z) / dt };
  }
}
