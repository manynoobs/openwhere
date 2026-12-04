import { useEffect, useState } from "react";
import { fmt, useT } from "../i18n";
import { hueOf, type Band, type FloorFilter, type LeaseState, type ListingsFile } from "./data";
import { sourceName } from "./ListingCard";
import "./listings.css";

// The map foot's panel while "For lease" is on: what the three pin colours mean, the three filters
// (floor, size, asking rent), how many are shown, and where they come from and when they were collected.
// On a phone only the count and the colours show; "Refine" opens the filters.

const FLOORS: { v: FloorFilter; key: "lease.all" | "lease.street" | "lease.upstairs" }[] = [
  { v: "all", key: "lease.all" },
  { v: "street", key: "lease.street" },
  { v: "upstairs", key: "lease.upstairs" },
];
const SIZES: { v: Band; key: "lease.any" | "lease.sizeS" | "lease.sizeM" | "lease.sizeL" }[] = [
  { v: "any", key: "lease.any" },
  { v: "s", key: "lease.sizeS" },
  { v: "m", key: "lease.sizeM" },
  { v: "l", key: "lease.sizeL" },
];
const RENTS: { v: Band; key: "lease.any" | "lease.rentS" | "lease.rentM" | "lease.rentL" }[] = [
  { v: "any", key: "lease.any" },
  { v: "s", key: "lease.rentS" },
  { v: "m", key: "lease.rentM" },
  { v: "l", key: "lease.rentL" },
];

export function LeaseLegend(p: {
  state: LeaseState;
  set: (s: LeaseState) => void;
  /** undefined while loading, null when the file could not be loaded */
  data: ListingsFile | null | undefined;
  shown: number;
  dark: boolean;
  narrow: boolean;
}) {
  const t = useT();
  const { state, set, data, shown, dark, narrow } = p;
  const [open, setOpen] = useState(false);
  // a phone starts with the filters folded; a wide screen always shows them
  useEffect(() => setOpen(false), [narrow]);
  const full = !narrow || open;

  return (
    <div className="legend glass leaselegend" aria-live="polite">
      <div className="ll-head">
        <div className="cap">{t("lease.cap")}</div>
        <span className="ll-count num">{data === undefined ? t("lease.loading") : data === null ? t("lease.loadError") : t("lease.count", { n: fmt.num(shown) })}</span>
        {narrow && data && (
          <button type="button" className="linkbtn ll-more" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t("lease.hide") : t("lease.refine")}
          </button>
        )}
      </div>
      <ul className="ll-key">
        {(["street", "upstairs", "other"] as const).map((f) => (
          <li key={f}>
            <i className="lease-dot" style={{ background: hueOf(f, dark) }} aria-hidden="true" />
            {t(f === "street" ? "lease.street" : f === "upstairs" ? "lease.upstairs" : "lease.other")}
          </li>
        ))}
      </ul>
      {data && full && (
        <>
          <div className="ll-group">
            <h3>{t("lease.floor")}</h3>
            <div className="fseg">
              {FLOORS.map(({ v, key }) => (
                <button key={v} aria-pressed={state.floor === v} onClick={() => set({ ...state, floor: v })}>
                  {t(key)}
                </button>
              ))}
            </div>
          </div>
          <div className="ll-group frow">
            <label className="site-field">
              <span>{t("lease.size")}</span>
              <select value={state.size} onChange={(e) => set({ ...state, size: e.target.value as Band })}>
                {SIZES.map(({ v, key }) => (
                  <option key={v} value={v}>{t(key)}</option>
                ))}
              </select>
            </label>
            <label className="site-field">
              <span>{t("lease.rent")}</span>
              <select value={state.rent} onChange={(e) => set({ ...state, rent: e.target.value as Band })}>
                {RENTS.map(({ v, key }) => (
                  <option key={v} value={v}>{t(key)}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="ll-src">
            {t("lease.sources", {
              sources: fmt.list(data.sources.filter((s) => s.count > 0).map((s) => sourceName(s.id, s.name))),
              date: fmt.day(data.collected),
            })}
          </p>
        </>
      )}
    </div>
  );
}
