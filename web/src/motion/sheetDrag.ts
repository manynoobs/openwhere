import { project, rubberband, Spring, VelocityTracker } from "./spring";

// Vertical sheet dragging: tracks the finger 1:1 from where it was grabbed, catches a sheet that is
// still moving, projects the release velocity to pick a detent, and rubber-bands past the ends.
// The spring's value is the sheet's translateY in px; smaller is more open.

export interface SheetDragOptions {
  spring: Spring;
  /** resting values, any order */
  detents: () => number[];
  /** past this projected value the sheet is dismissed instead (detail sheets) */
  dismissBeyond?: () => number | null;
  onSettle: (value: number) => void;
  onDismiss?: (velocity: number) => void;
  /** return false to leave a pointer-down to the content (e.g. a scrolled list) */
  canStart?: (e: PointerEvent) => boolean;
}

const SLOP = 6; // px of movement before a press becomes a drag

export function attachSheetDrag(el: HTMLElement, o: SheetDragOptions) {
  const tracker = new VelocityTracker();
  let id: number | null = null;
  let startY = 0;
  let startX = 0;
  let startValue = 0;
  let resumeTo: number | null = null;
  let claimed = false;

  const bounds = () => {
    const d = o.detents();
    return [Math.min(...d), Math.max(...d)] as const;
  };

  const down = (e: PointerEvent) => {
    if (id != null || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (o.canStart && !o.canStart(e)) return;
    id = e.pointerId;
    startY = e.clientY;
    startX = e.clientX;
    claimed = false;
    // catch a moving sheet where it is now
    resumeTo = o.spring.moving ? o.spring.target : null;
    if (resumeTo != null) o.spring.stop();
    startValue = o.spring.value;
    tracker.reset();
    tracker.add(e.clientY);
    // follow the press on the window: a quick flick leaves the sheet before the drag is claimed
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const unlisten = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
  };

  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    const dy = e.clientY - startY;
    if (!claimed) {
      const dx = e.clientX - startX;
      // a sideways gesture (a slider, a chip row) is not ours: let it go
      if (Math.abs(dx) > SLOP && Math.abs(dx) > Math.abs(dy)) {
        id = null;
        unlisten();
        if (resumeTo != null) o.spring.to(resumeTo);
        return;
      }
      if (Math.abs(dy) < SLOP) return;
      claimed = true;
      startY = e.clientY; // start tracking from here so the sheet doesn't jump by the slop
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
    tracker.add(e.clientY);
    const [lo, hi] = bounds();
    const dismissible = o.dismissBeyond?.() != null;
    let v = startValue + (e.clientY - startY);
    const h = window.innerHeight;
    if (v < lo) v = lo + rubberband(v - lo, h);
    else if (v > hi && !dismissible) v = hi + rubberband(v - hi, h);
    o.spring.set(v);
  };

  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = null;
    unlisten();
    if (!claimed) {
      if (resumeTo != null) o.spring.to(resumeTo);
      return;
    }
    // a drag is not a tap: swallow the click that may follow
    const swallow = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);

    const v = e.type === "pointercancel" ? 0 : tracker.velocity();
    const projected = o.spring.value + project(v, 0.995);
    const dismissAt = o.dismissBeyond?.();
    if (dismissAt != null && projected > dismissAt && v >= 0) {
      o.onDismiss?.(v);
      return;
    }
    const d = o.detents();
    const target = d.reduce((best, x) => (Math.abs(x - projected) < Math.abs(best - projected) ? x : best), d[0]);
    // a little overshoot only when the release carried momentum
    o.spring.to(target, { velocity: v, damping: Math.abs(v) > 400 ? 0.86 : 1, response: 0.36 });
    o.onSettle(target);
  };

  el.addEventListener("pointerdown", down);
  return () => {
    el.removeEventListener("pointerdown", down);
    unlisten();
  };
}
