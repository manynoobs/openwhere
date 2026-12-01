// A small spring, after Apple's "Designing Fluid Interfaces": described by damping ratio and response
// (seconds) rather than mass and stiffness. It always moves from its current value and keeps its
// velocity when the target changes, so anything driven by it can be grabbed and reversed mid-flight.
// Drive transform and opacity only.

export interface SpringOptions {
  /** 1 = critically damped (no overshoot); below 1 overshoots. Use < 1 only after a flick. */
  damping?: number;
  /** roughly how long, in seconds, the value takes to get most of the way to its target */
  response?: number;
  /** the spring rests when it is this close to the target and this slow */
  restDelta?: number;
  restSpeed?: number;
}

const media = (q: string) => typeof window !== "undefined" && window.matchMedia(q).matches;
export const prefersReducedMotion = () => media("(prefers-reduced-motion: reduce)");

export class Spring {
  value: number;
  velocity = 0;
  target: number;
  damping: number;
  response: number;
  restDelta: number;
  restSpeed: number;
  private raf = 0;
  private last = 0;
  private listeners = new Set<(v: number) => void>();
  private onRest: (() => void) | null = null;

  constructor(value: number, o: SpringOptions = {}) {
    this.value = value;
    this.target = value;
    this.damping = o.damping ?? 1;
    this.response = o.response ?? 0.4;
    this.restDelta = o.restDelta ?? 0.5;
    this.restSpeed = o.restSpeed ?? 2;
  }

  subscribe(fn: (v: number) => void) {
    this.listeners.add(fn);
    fn(this.value);
    return () => void this.listeners.delete(fn);
  }

  get moving() {
    return this.raf !== 0;
  }

  /** follow a finger: jump to a value and stop, remembering nothing */
  set(v: number) {
    this.stop();
    this.value = v;
    this.target = v;
    this.velocity = 0;
    this.emit();
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /**
   * Animate to `target` from wherever the value is now. `velocity` (units per second) hands off a
   * gesture's speed; leave it out to keep the current velocity, so a re-target never hits a wall.
   * Under reduced motion the value jumps; callers cross-fade instead.
   */
  to(target: number, o: SpringOptions & { velocity?: number; onRest?: () => void } = {}) {
    this.target = target;
    if (o.velocity != null) this.velocity = o.velocity;
    if (o.damping != null) this.damping = o.damping;
    if (o.response != null) this.response = o.response;
    this.onRest = o.onRest ?? null;
    if (prefersReducedMotion()) {
      this.set(target);
      this.rest();
      return;
    }
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    // clamp long frames (a background tab) so the step stays stable
    let dt = Math.min(0.064, (now - this.last) / 1000);
    this.last = now;
    const w = (2 * Math.PI) / this.response; // natural frequency
    const k = w * w;
    const c = 2 * this.damping * w;
    // semi-implicit Euler in small fixed steps: stable for any frame rate
    const h = 1 / 240;
    while (dt > 0) {
      const s = Math.min(h, dt);
      const a = -k * (this.value - this.target) - c * this.velocity;
      this.velocity += a * s;
      this.value += this.velocity * s;
      dt -= s;
    }
    if (Math.abs(this.value - this.target) < this.restDelta && Math.abs(this.velocity) < this.restSpeed) {
      this.value = this.target;
      this.velocity = 0;
      this.raf = 0;
      this.emit();
      this.rest();
      return;
    }
    this.emit();
    this.raf = requestAnimationFrame(this.tick);
  };

  private rest() {
    const f = this.onRest;
    this.onRest = null;
    f?.();
  }

  private emit() {
    for (const fn of this.listeners) fn(this.value);
  }
}

/** where a flick would come to rest (Apple's projection, scroll-like deceleration) */
export function project(velocity: number, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** resistance past an edge: the further past, the less the element follows */
export function rubberband(overshoot: number, dimension: number, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** release velocity from the last ~80 ms of pointer samples, in px/s */
export class VelocityTracker {
  private samples: { t: number; y: number }[] = [];
  reset() {
    this.samples = [];
  }
  add(y: number, t = performance.now()) {
    this.samples.push({ t, y });
    while (this.samples.length > 2 && t - this.samples[0].t > 80) this.samples.shift();
  }
  velocity() {
    const s = this.samples;
    if (s.length < 2) return 0;
    const a = s[0];
    const b = s[s.length - 1];
    // a finger held still before release carries no momentum
    if (performance.now() - b.t > 60) return 0;
    const dt = (b.t - a.t) / 1000;
    return dt > 0 ? (b.y - a.y) / dt : 0;
  }
}

/** a short opacity cross-fade, the reduced-motion stand-in for a slide */
export function crossFade(el: HTMLElement | null, ms = 180) {
  el?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: "ease-out" });
}
