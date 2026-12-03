import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../components/Icon";
import { crossFade, prefersReducedMotion, Spring } from "../../motion/spring";
import { usePlan } from "../../plan";
import { useMyBrand } from "../../myBrand";
import { COMPARE_RADII, factCsv, factGroups, factNotes, type FactSite } from "../site/facts";
import { useBrands, useMyBrands, useFacilities, useGrid, usePlaceIndex, usePlaceSets, useRents } from "../site/load";
import { ANCHORS, brandName } from "../site/metrics";
import { usePrint } from "../usePrint";
import { useFootFacts } from "../footfall";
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
  const canMine = usePlan().can("site.mybrand");
  const myBrands = useMyBrands(ctx, brands, canMine);
  const [mine] = useMyBrand();
  const brand = !canMine || !mine ? null : myBrands.brands === undefined ? undefined : myBrands.brands?.find((b) => b.k === mine) ?? null;
  const rents = useRents(ctx, sites, COMPARE_RADII.rent);
  // the footfall estimate outside each site: one row in the table and the CSV
  const foot = useFootFacts(sites);
  const deps = { units: ctx.units, unitById: ctx.unitById, meta: ctx.meta, grid, facilities, places, placeIndex, brand, mine: canMine ? mine : "", retail: myBrands.retail, rents, foot };
  const groups = factGroups(sites, deps, COMPARE_RADII);
  const notes = factNotes(deps, COMPARE_RADII, true);
  const ready = (!canMine || !mine || myBrands.brands !== undefined) && grid !== undefined && facilities !== undefined && placeIndex !== undefined && rents.every((r) => r !== undefined) && foot.every((f) => f !== undefined) && ANCHORS.every((k) => places[k] !== undefined);
  const { print, page } = usePrint();
  const [busy, setBusy] = useState(false);

  // ---- sideways --------------------------------------------------------------------------------------
  // When the sites don't all fit (a phone, or five on a narrow window) the row labels stay put, the
  // columns snap, a fade marks the edge that has more, and the corner says which sites are in view.
  const body = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ a: number; b: number; more: boolean; less: boolean } | null>(null);
  const measureView = () => {
    const el = body.current;
    if (!el) return;
    const cols = [...el.querySelectorAll<HTMLElement>("thead .cs-site")];
    const corner = el.querySelector<HTMLElement>("thead .cs-corner");
    if (!cols.length || !corner) return;
    if (el.scrollWidth <= el.clientWidth + 1) return setView(null);
    const box = el.getBoundingClientRect();
    const from = corner.getBoundingClientRect().right - 2;
    const to = box.right + 2;
    const seen = cols.map((c) => c.getBoundingClientRect()).map((r, i) => (r.left >= from && r.right <= to ? i : -1)).filter((i) => i >= 0);
    if (!seen.length) return;
    setView({ a: seen[0], b: seen[seen.length - 1], less: el.scrollLeft > 1, more: el.scrollLeft < el.scrollWidth - el.clientWidth - 1 });
  };
  useLayoutEffect(() => {
    measureView();
    const el = body.current;
    if (!el) return;
    const ro = new ResizeObserver(measureView);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sites.length]);
  const step = (dir: 1 | -1) => {
    const el = body.current;
    if (!el || !view) return;
    const cols = [...el.querySelectorAll<HTMLElement>("thead .cs-site")];
    const next = cols[Math.max(0, Math.min(cols.length - 1, dir > 0 ? view.b + 1 : view.a - 1))];
    if (!next) return;
    const label = el.querySelector<HTMLElement>("thead .cs-corner")?.offsetWidth ?? 0;
    const left = dir > 0 ? next.offsetLeft + next.offsetWidth - el.clientWidth : next.offsetLeft - label;
    el.scrollTo({ left: Math.max(0, left), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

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
    if (!ready) return;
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
    if (!ready || busy) return;
    setBusy(true);
    try {
      const { captureMap } = await import("../site/print");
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
        <div className={`cs-frame${view?.more ? " more" : ""}`}>
        <div className="cs-body" ref={body} onScroll={measureView}>
          <table className="cs-table num">
            <thead>
              <tr>
                <th className="cs-corner" scope="col">
                  <span className="sr">{t("sheet.figure")}</span>
                  {view && (
                    <span className="cs-pager">
                      <span className="cs-range" aria-live="polite">
                        {view.a === view.b
                          ? t("sheet.rangeOne", { a: view.a + 1, n: sites.length })
                          : t("sheet.range", { a: view.a + 1, b: view.b + 1, n: sites.length })}
                      </span>
                      <span className="cs-steps">
                        <button className="cs-step" onClick={() => step(-1)} disabled={!view.less} aria-label={t("sheet.earlier")}>
                          <Icon name="back" size={16} />
                        </button>
                        <button className="cs-step" onClick={() => step(1)} disabled={!view.more} aria-label={t("sheet.later")}>
                          <Icon name="chevron" size={16} />
                        </button>
                      </span>
                    </span>
                  )}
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
          {canMine && !mine && <p className="t-note cs-hint">{t("sheet.hint")}</p>}
          <div className="cs-notes">
            {notes.map((n) => (
              <p key={n} className="t-note">
                {n}
              </p>
            ))}
          </div>
        </div>
        </div>
      </div>
      {page}
    </div>,
    document.body,
  );
}
