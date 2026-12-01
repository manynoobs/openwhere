import { useSyncExternalStore } from "react";

// The user's own brand (a brands.json or retail_brands.json key), kept in this browser so Site check and Shortlist agree.
// Other tabs stay in step through the storage event.

const KEY = "openwhere.myBrand.v1";
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

let current = typeof window === "undefined" ? "" : read();

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    current = read();
    for (const fn of listeners) fn();
  });
}

export function getMyBrand(): string {
  return current;
}

/** "" clears it */
export function setMyBrand(key: string) {
  if (key === current) return;
  current = key;
  try {
    if (key) localStorage.setItem(KEY, key);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: it lasts this visit */
  }
  for (const fn of listeners) fn();
}

export function subscribeMyBrand(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** [brand key or "", setter] */
export function useMyBrand(): [string, (key: string) => void] {
  const v = useSyncExternalStore(subscribeMyBrand, getMyBrand, () => "");
  return [v, setMyBrand];
}
