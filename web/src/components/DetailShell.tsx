import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { crossFade, prefersReducedMotion, Spring } from "../motion/spring";
import { attachSheetDrag } from "../motion/sheetDrag";
import { useT } from "../i18n";

// The detail panel (a shopfront or a place). On a wide screen it slides in from the right edge and
// leaves the same way; on a phone it rises from the bottom as a sheet that can be dragged taller,
// or flicked down to close. Its content stays while it leaves, so nothing blanks mid-motion.

interface Props {
  open: boolean;
  narrow: boolean;
  label: string;
  onClose: () => void;
  /** visible height (phone) or width (wide) in px as it moves */
  onVisible?: (px: number) => void;
  children: ReactNode;
}

export function DetailShell({ open, narrow, label, onClose, onVisible, children }: Props) {
  const t = useT();
  const el = useRef<HTMLElement>(null);
  const [kept, setKept] = useState<ReactNode>(children);
  const [present, setPresent] = useState(open);
  const spring = useRef(new Spring(1, { response: 0.38, restDelta: 0.5 })).current; // px offset from open
  const geo = useRef({ closed: 0, half: 0, full: 0, size: 0 });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  if (open && children !== kept) setKept(children);
  if (open && !present) setPresent(true);

  const measure = () => {
    const e = el.current;
    if (!e) return;
    if (narrow) {
      const H = window.innerHeight;
      const size = Math.round(H * 0.9);
      e.style.height = `${size}px`;
      geo.current = { size, full: 0, half: size - Math.round(H * 0.62), closed: size + 24 };
    } else {
      e.style.height = "";
      const size = e.offsetWidth;
      geo.current = { size, full: 0, half: 0, closed: size + 24 };
    }
  };

  useLayoutEffect(() => {
    const e = el.current;
    if (!e) return;
    measure();
    spring.set(open ? geo.current.half : geo.current.closed);
    const off = spring.subscribe((v) => {
      e.style.transform = narrow ? `translate3d(0,${v}px,0)` : `translate3d(${v}px,0,0)`;
      onVisible?.(Math.max(0, geo.current.size - v));
    });
    const onResize = () => {
      measure();
      spring.set(openRef.current ? geo.current.half : geo.current.closed);
    };
    window.addEventListener("resize", onResize);
    const detach = narrow
      ? attachSheetDrag(e, {
          spring,
          detents: () => [geo.current.full, geo.current.half],
          dismissBeyond: () => geo.current.half + (geo.current.size - geo.current.half) * 0.3,
          canStart: (ev) => !(ev.target as HTMLElement).closest(".panel-body, input, select"),
          onSettle: () => {},
          onDismiss: (v) => {
            spring.to(geo.current.closed, { velocity: v });
            closeRef.current();
          },
        })
      : () => {};
    return () => {
      off();
      detach();
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrow]);

  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (open) {
      spring.to(geo.current.half, { damping: 1 });
      if (prefersReducedMotion()) crossFade(el.current);
    } else {
      spring.to(geo.current.closed, {
        onRest: () => {
          if (!openRef.current) setPresent(false);
        },
      });
    }
  }, [open, spring]);

  return (
    <aside
      ref={el}
      className={`panel glass ${narrow ? "as-sheet" : ""}`}
      aria-label={label}
      style={present ? undefined : { visibility: "hidden" }}
      {...(open ? {} : { inert: "", "aria-hidden": true })}
    >
      {narrow && (
        <button className="grabber" aria-label={t("common.close")} onClick={onClose} tabIndex={-1}>
          <span />
        </button>
      )}
      {open ? children : kept}
    </aside>
  );
}
