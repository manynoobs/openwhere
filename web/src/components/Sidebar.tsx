import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { crossFade, prefersReducedMotion, Spring } from "../motion/spring";
import { useT } from "../i18n";
import { attachSheetDrag } from "../motion/sheetDrag";
import type { SheetDetent } from "../tools/types";
import { Icon } from "./Icon";

// The left sidebar: logo and search on top, then Home or one tool. On a phone it is a bottom sheet
// with three detents (peek shows the search field, half, full) that follows the finger.
// Home and a tool are two layers on one spring: a tool slides in from the right over Home, which
// eases left behind it; Back runs the same path in reverse, and either can be reversed mid-way.

interface Props {
  narrow: boolean;
  head: ReactNode;
  home: ReactNode;
  /** the open tool, or null for Home */
  tool: { id: string; title: string; node: ReactNode } | null;
  onBack: () => void;
  /** hide the views while search results show */
  searching: boolean;
  detent: SheetDetent;
  onDetent: (d: SheetDetent) => void;
  /** visible sheet height in px as it moves (phone), for keeping map targets clear */
  onVisible: (px: number) => void;
}

// focus moves with the view for someone using the keyboard
let keyboard = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => (keyboard = true), true);
  window.addEventListener("pointerdown", () => (keyboard = false), true);
}
const focusQuietly = (el: HTMLElement | null | undefined) => {
  if (keyboard) el?.focus({ preventScroll: true });
};

const TOP_GAP = 56; // px left above the full sheet so the map controls row stays reachable

function safeBottom() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;height:env(safe-area-inset-bottom,0px)";
  document.body.appendChild(probe);
  const h = probe.offsetHeight;
  probe.remove();
  return h;
}

export function Sidebar({ narrow, head, home, tool, onBack, searching, detent, onDetent, onVisible }: Props) {
  const t = useT();
  const box = useRef<HTMLElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLDivElement>(null);
  const toolRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  // ---- Home <-> tool ----------------------------------------------------------------------------
  const nav = useRef(new Spring(tool ? 1 : 0, { response: 0.42, restDelta: 0.001, restSpeed: 0.01 })).current;
  const [shown, setShown] = useState(tool); // the tool layer stays while it slides out
  const layer = tool ?? shown;
  const lastId = useRef<string | null>(null);
  useEffect(() => {
    if (tool) {
      setShown(tool);
      lastId.current = tool.id;
      nav.to(1, { onRest: () => focusQuietly(backRef.current) });
      if (prefersReducedMotion()) crossFade(toolRef.current);
    } else {
      nav.to(0, {
        onRest: () => {
          setShown(null);
          // keyboard users land back on the row they came from
          focusQuietly(homeRef.current?.querySelector<HTMLElement>(`[data-tool="${lastId.current}"]`));
        },
      });
      if (prefersReducedMotion()) crossFade(homeRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool?.id]);

  useEffect(
    () =>
      nav.subscribe((p) => {
        const h = homeRef.current;
        const t = toolRef.current;
        if (h) {
          h.style.transform = p ? `translate3d(${-28 * p}%,0,0)` : "";
          h.style.opacity = String(1 - 0.6 * p);
        }
        if (t) t.style.transform = `translate3d(${(1 - p) * 100}%,0,0)`;
      }),
    [nav],
  );
  // a new tool layer mounts off to the right, wherever the spring is
  useLayoutEffect(() => {
    if (toolRef.current) toolRef.current.style.transform = `translate3d(${(1 - nav.value) * 100}%,0,0)`;
  }, [layer?.id, nav]);

  // ---- the phone sheet ----------------------------------------------------------------------------
  const sheet = useRef(new Spring(0, { response: 0.4 })).current;
  const geo = useRef({ full: 0, half: 0, peek: 0, h: 0 });
  const detentRef = useRef(detent);
  detentRef.current = detent;
  const yOf = (d: SheetDetent) => geo.current[d];

  const measure = () => {
    const H = window.innerHeight;
    const h = H - TOP_GAP;
    const peekPx = (headRef.current?.offsetHeight ?? 72) + safeBottom() + 4;
    geo.current = { h, full: 0, half: Math.max(0, h - Math.round(H * 0.5)), peek: Math.max(0, h - peekPx) };
    // what the sheet shows at its lowest stop: popovers from the control row end above it
    document.documentElement.style.setProperty("--ow-peek", `${Math.min(peekPx, h)}px`);
    if (box.current) box.current.style.height = `${h}px`;
  };

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!narrow) {
      el.style.transform = "";
      el.style.height = "";
      return;
    }
    measure();
    sheet.set(yOf(detentRef.current));
    const off = sheet.subscribe((y) => {
      el.style.transform = `translate3d(0,${y}px,0)`;
      const visible = Math.max(0, geo.current.h - y);
      onVisible(visible);
      // the year bar and key ride just above the sheet wherever it is (styles.css, .narrow .mapfoot)
      document.documentElement.style.setProperty("--ow-sheet-visible", `${Math.round(visible)}px`);
    });
    const onResize = () => {
      measure();
      sheet.to(yOf(detentRef.current));
    };
    window.addEventListener("resize", onResize);
    const detach = attachSheetDrag(el, {
      spring: sheet,
      detents: () => [geo.current.full, geo.current.half, geo.current.peek],
      canStart: (e) => {
        const t = e.target as HTMLElement;
        if (t.closest("input[type=range], select, .results")) return false;
        // at full height the content scrolls; drag the header to move the sheet. A sheet still on its
        // way somewhere can be caught anywhere, so a flick is always interruptible.
        return detentRef.current !== "full" || !t.closest(".sb-views") || sheet.moving;
      },
      onSettle: (y) => {
        const g = geo.current;
        onDetent(y === g.full ? "full" : y === g.half ? "half" : "peek");
      },
    });
    return () => {
      off();
      detach();
      window.removeEventListener("resize", onResize);
      document.documentElement.style.removeProperty("--ow-sheet-visible");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrow]);

  // a detent asked for from outside (search focus, a tool) springs there
  useEffect(() => {
    if (!narrow) return;
    if (sheet.target !== yOf(detent)) sheet.to(yOf(detent));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detent, narrow]);

  const cls = ["sidebar", "glass", narrow ? "as-sheet" : "", narrow && detent !== "full" ? "locked" : ""].join(" ");
  return (
    <aside className={cls} ref={box} aria-label={t("sidebar.label")}>
      <div className="sb-head" ref={headRef}>
        {narrow && (
          <button
            className="grabber"
            aria-label={detent === "full" ? t("sidebar.lower") : t("sidebar.raise")}
            onClick={() => onDetent(detent === "peek" ? "half" : detent === "half" ? "full" : "peek")}
          >
            <span />
          </button>
        )}
        {head}
      </div>
      <div className="sb-views" hidden={searching}>
        <div className="sb-layer" ref={homeRef} {...(tool ? { inert: "", "aria-hidden": true } : {})}>
          {home}
        </div>
        {layer && (
          <div className="sb-layer sb-tool" ref={toolRef} key={layer.id} {...(!tool ? { inert: "", "aria-hidden": true } : {})}>
            <div className="tool-bar">
              <button className="backbtn" ref={backRef} onClick={onBack} aria-label={t("sidebar.back")}>
                <Icon name="back" size={18} />
              </button>
              <h2>{layer.title}</h2>
            </div>
            <div className="tool-body">{layer.node}</div>
          </div>
        )}
      </div>
    </aside>
  );
}
