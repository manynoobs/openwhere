import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ShortlistApi, ShortlistItem } from "./tools/types";

// Saved candidate sites, kept in this browser only. Other tabs stay in step through the storage event.
const KEY = "openwhere.shortlist.v1";

function read(): ShortlistItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.key === "string") : [];
  } catch {
    return [];
  }
}
function write(items: ShortlistItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage blocked or full: the list lasts this visit */
  }
}

export const unitKey = (id: number) => `unit:${id}`;
export const spotKey = (lon: number, lat: number) => `spot:${lon.toFixed(5)},${lat.toFixed(5)}`;

/**
 * `limit`: how many sites the visitor's plan keeps (null: any number). Sites already saved past it
 * (on Teams, before locking) stay listed; only adding stops.
 */
export function useShortlist(limit: number | null = null): ShortlistApi {
  const [items, setItems] = useState<ShortlistItem[]>(read);
  const cap = useRef(limit);
  cap.current = limit;

  useEffect(() => {
    const on = (e: StorageEvent) => e.key === KEY && setItems(read());
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);

  const commit = useCallback((f: (xs: ShortlistItem[]) => ShortlistItem[]) => {
    setItems((xs) => {
      const next = f(xs);
      write(next);
      return next;
    });
  }, []);

  const add = useCallback(
    (item: Omit<ShortlistItem, "added">) =>
      commit((xs) =>
        xs.some((x) => x.key === item.key) || (cap.current != null && xs.length >= cap.current) ? xs : [...xs, { ...item, added: new Date().toISOString() }],
      ),
    [commit],
  );
  const remove = useCallback((key: string) => commit((xs) => xs.filter((x) => x.key !== key)), [commit]);
  const update = useCallback(
    (key: string, patch: Partial<Pick<ShortlistItem, "label" | "note" | "cuisine" | "radius">>) =>
      commit((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x))),
    [commit],
  );
  const clear = useCallback(() => commit(() => []), [commit]);

  return useMemo(
    () => ({
      items,
      has: (key: string) => items.some((x) => x.key === key),
      limit,
      full: limit != null && items.length >= limit,
      add,
      remove,
      update,
      clear,
    }),
    [items, limit, add, remove, update, clear],
  );
}
