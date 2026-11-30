import { useCallback, useEffect, useState } from "react";

// Appearance: light, dark, or follow the system. The choice is kept in this browser; the resolved
// theme is stamped on <html data-theme> (an inline script in index.html does it before first paint).

export type Appearance = "light" | "dark" | "auto";
const KEY = "openwhere.appearance";
const query = () => window.matchMedia("(prefers-color-scheme: dark)");

export function readAppearance(): Appearance {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "auto") return v;
  } catch {
    /* storage blocked */
  }
  return "auto";
}

const resolve = (a: Appearance) => (a === "auto" ? query().matches : a === "dark");

function stamp(dark: boolean, ease: boolean) {
  const root = document.documentElement;
  if (root.dataset.theme === (dark ? "dark" : "light")) return;
  // ease the switch rather than flash: colours cross over for a moment, then the transition is removed
  if (ease) {
    root.classList.add("theme-easing");
    window.setTimeout(() => root.classList.remove("theme-easing"), 420);
  }
  root.dataset.theme = dark ? "dark" : "light";
}

export function useAppearance() {
  const [appearance, setState] = useState<Appearance>(readAppearance);
  const [dark, setDark] = useState(() => resolve(readAppearance()));

  useEffect(() => {
    const apply = () => {
      const d = resolve(appearance);
      setDark(d);
      stamp(d, true);
    };
    apply();
    if (appearance !== "auto") return;
    const q = query();
    q.addEventListener("change", apply);
    return () => q.removeEventListener("change", apply);
  }, [appearance]);

  const setAppearance = useCallback((a: Appearance) => {
    setState(a);
    try {
      localStorage.setItem(KEY, a);
    } catch {
      /* storage blocked: the choice lasts this visit */
    }
  }, []);

  return { appearance, setAppearance, dark };
}
