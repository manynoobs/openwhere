import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../components/Icon";
import { crossFade, prefersReducedMotion, Spring } from "../../motion/spring";
import { useMyBrand } from "../../myBrand";
import { COMPARE_RADII, factCsv, factGroups, factNotes, type FactSite } from "../site/facts";
import { useBrands, useFacilities, useGrid, usePlaceIndex, usePlaceSets, useRents } from "../site/load";
import { ANCHORS, brandName } from "../site/metrics";
import { captureMap, usePrint } from "../site/print";
import type { ToolContext } from "../types";
import { fmt, useT } from "../../i18n";

// Compare: a wide sheet over the map with one column per selected site. It rises on the house spring
// and leaves along the same path; Escape, the close button and the scrim close it; focus stays inside
// while it is open and returns to the button that opened it.

export function CompareSheet({ ctx, sites, numbers, onClose }: { ctx: ToolContext; sites: FactSite[]; numbers: number[]; onClose: () => void }) {
  const t = useT();
  const grid = useGrid(ctx);
  const facilities = useFacilities(ctx);
  const placeIndex = usePlaceIndex(ctx);
  const places = usePlaceSets(ctx, ANCHORS);
  const brands = useBrands(ctx);
  const [mine] = useMyBrand();
  const brand = (brands && mine && brands.brands.find((b) => b.k === mine)) || null;
  const rents = useRents(ctx, sites, COMPARE_RADII.rent);
  const deps = { units: ctx.units, unitById: ctx.unitById, meta: ctx.meta, grid, facilities, places, placeIndex, brand, rents };
  const groups = factGroups(sites, deps, COMPARE_RADII);
  const notes = factNotes(deps, COMPARE_RADII, true);
  const ready = grid !== undefined && facilities !== undefined && placeIndex !== undefined && rents.every((r) => r !== undefined) && ANCHORS.every((k) => places[k] !== undefined);
  const { print, page } = usePrint();
  const [busy, setBusy] = useState(false);

  // ---- motion ----------------------------------------------------------------------------------------
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const spring = useRef(new Spring(1, { response: 0.42, restDelta: 0.001, restSpeed: 0.01 })).current; // 1 = off screen
  const closing = useRef(false);
  useLayoutEffect(() => {
    const off = spring.subscribe((p) => {
      const el = sheet.current;
      if (!el) return;
      el.style.transform = `translate3d(0, ${p * (el.offsetHeight + 32)}px, 0)`;
      if (scrim.current) scrim.current.style.opacity = String(1 - Math.min(1, Math.max(0, p)));
    });
    spring.to(0);
    if (prefersReducedMotion()) crossFade(sheet.current);
    const back = document.activeElement as HTMLElement | null;
    heading.current?.focus({ preventScroll: true });
    return () => {
      off();
      spring.stop();
      back?.focus?.({ preventScroll: true });
    };
  }, [spring]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    spring.to(1, { onRest: onClose });
  };

  // Escape closes; Tab stays inside
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab" && sheet.current) {
        const f = [...sheet.current.querySelectorAll<HTMLElement>("button:not(:disabled), [href], [tabindex]:not([tabindex='-1'])")];
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- export ----------------------------------------------------------------------------------------
  const exportCsv = () => {
    const blob = new Blob(["\ufeff" + factCsv(sites, groups, notes)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const d = new Date();
    a.href = url;
    a.download = `openwhere-shortlist-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const doPrint = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const image = await captureMap(
        ctx.map,
        sites.map((s) => [s.lon, s.lat] as [number, number]),
        () => ctx.map.highlight(null),
        { maxZoom: 16.5 },
      );
      const d = new Date();
      print({
        title: t("sheet.printTitle", { n: sites.length }),
        subtitle: [
          fmt.day(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`),
          t("sheet.printRadii", { r: String(COMPARE_RADII.restaurants), a: String(COMPARE_RADII.anchors) }),
          brand ? t("site.myBrandLower", { name: brandName(brand) }) : "",
        ]
          .filter(Boolean)
          .join(" · "),
        image,
        sites: sites.map((s, i) => ({ ...s, n: numbers[i] })),
        groups,
        notes,
      });
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className={`cs-root${ctx.narrow ? " narrow" : ""}`}>
      <div className="cs-scrim" ref={scrim} onClick={close} aria-hidden="true" />
      <div className="cs-sheet glass" ref={sheet} role="dialog" aria-modal="true" aria-labelledby="cs-title">
        <header className="cs-head">
          <h2 id="cs-title" ref={heading} tabIndex={-1}>
            {t("sheet.title", { n: sites.length })}
          </h2>
          <span className="cs-spacer" />
          <button className="btn" onClick={doPrint} disabled={!ready || busy} aria-busy={busy}>
            {busy ? t("site.preparing") : t("sheet.print")}
          </button>
          <button className="btn" onClick={exportCsv} disabled={!ready}>
            {t("sheet.csv")}
          </button>
          <button className="close" onClick={close} aria-label={t("sheet.close")}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="cs-body">
          <table className="cs-table num">
            <thead>
              <tr>
                <th className="cs-corner" scope="col">
                  <span className="sr">{t("sheet.figure")}</span>
                </th>
                {sites.map((s, i) => (
                  <th key={i} scope="col" className="cs-site">
                    <span className="cs-n">{numbers[i]}</span>
                    <b>{s.label}</b>
                    <small>{s.where}</small>
                    {s.note && <small className="cs-note">{s.note}</small>}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.title}>
                <tr className="cs-group">
                  <th scope="rowgroup" colSpan={sites.length + 1}>
                    <span>{g.title}</span>
                  </th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {r.cells.map((c, i) => (
                      <td key={i} className={c.none ? "none" : ""}>
                        {c.v}
                        {c.sub && <small>{c.sub}</small>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          {!brand && <p className="t-note cs-hint">{t("sheet.hint")}</p>}
          <div className="cs-notes">
            {notes.map((n) => (
              <p key={n} className="t-note">
                {n}
              </p>
            ))}
          </div>
        </div>
      </div>
      {page}
    </div>,
    document.body,
  );
}
