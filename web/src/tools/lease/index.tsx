import { useEffect, useMemo, useState } from "react";
import { districtLabel, fmt, namePair, useLang, useT, type Key } from "../../i18n";
import { Empty, Figure, Locked, Note, Pick, useToolData } from "../common";
import { downloadCsv } from "../feed/csv";
import { usePlan } from "../../plan";
import { hueOf, inBand, RENT_EDGES, SIZE_EDGES, toCollection, type Band, type Floor, type Listing, type ListingsFile } from "../../listings/data";
import { rentText, sqftText } from "../../listings/ListingCard";
import type { ToolProps } from "../types";
import "../../listings/listings.css";
import "../feed/feed.css";
import "./lease.css";

// Shops for lease: every shop for lease, filtered and sorted the visitor's way. Sorting is a choice, never
// a verdict; the figures are the asking rents the records show.
// Address bar: #tool=lease&d=62&fl=street&sz=m&rt=s&lic=1&new=1&sort=rent&dir=asc

type FloorChoice = "all" | "street" | "upstairs" | "basement" | "mall";
type SortKey = "rent" | "psf" | "sqft" | "since";
const FLOORS: { v: FloorChoice; key: Key }[] = [
  { v: "all", key: "lease.all" },
  { v: "street", key: "lease.street" },
  { v: "upstairs", key: "lease.upstairs" },
  { v: "basement", key: "lease.fl.basement" },
  { v: "mall", key: "lease.otherFloor" },
];
const SIZES: { v: Band; key: Key }[] = [
  { v: "any", key: "lease.any" },
  { v: "s", key: "lease.sizeS" },
  { v: "m", key: "lease.sizeM" },
  { v: "l", key: "lease.sizeL" },
];
const RENTS: { v: Band; key: Key }[] = [
  { v: "any", key: "lease.any" },
  { v: "s", key: "lease.rentS" },
  { v: "m", key: "lease.rentM" },
  { v: "l", key: "lease.rentL" },
];
const SORTS: { v: SortKey; key: Key }[] = [
  { v: "since", key: "lease.sortSince" },
  { v: "rent", key: "lease.sortRent" },
  { v: "psf", key: "lease.sortPsf" },
  { v: "sqft", key: "lease.sortSize" },
];
const FLOOR_LABEL: Record<Floor, Key> = {
  street: "lease.fl.street",
  upstairs: "lease.fl.upstairs",
  basement: "lease.fl.basement",
  mall: "lease.fl.mall",
  other: "lease.fl.other",
};
const PAGE = 50;
const NEW_DAYS = 30;

const pick = <T extends string>(v: string | undefined, list: { v: T }[], dflt: T): T => (list.some((x) => x.v === v) ? (v as T) : dflt);

function floorOk(l: Listing, f: FloorChoice) {
  return f === "all" || (f === "mall" ? l.floor === "mall" || l.floor === "other" : l.floor === f);
}

function Lease({ ctx }: ToolProps) {
  const t = useT();
  const lang = useLang();
  const { can } = usePlan();
  const allowed = can("lease.list");
  const state = useToolData<ListingsFile>(ctx, "listings/listings.json");
  const [shown, setShown] = useState(PAGE);

  const p = ctx.params;
  const set = (patch: Record<string, string | null>) => {
    const next: Record<string, string> = { ...p };
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") delete next[k];
      else next[k] = v;
    }
    ctx.setParams(next);
    setShown(PAGE);
  };

  const districtRaw = p.d ?? "";
  const floor = pick(p.fl, FLOORS, "all");
  const size = pick(p.sz, SIZES, "any");
  const rent = pick(p.rt, RENTS, "any");
  const licensed = p.lic === "1";
  const fresh = p.new === "1";
  const sort = pick(p.sort, SORTS, "since");
  const desc = p.dir ? p.dir === "desc" : sort === "since";

  const data = state.status === "ready" ? state.data : null;
  const districts = useMemo(
    () => Object.entries(ctx.meta?.district_names ?? {}).map(([code, en]) => ({ code, label: districtLabel(code, en) })).sort((a, b) => a.label.localeCompare(b.label, lang === "zh" ? "zh-HK" : "en")),
    [ctx.meta, lang],
  );
  // a code the district list does not know (an old or mistyped link) means all districts
  const district = districtRaw && ctx.meta?.district_names?.[districtRaw] ? districtRaw : "";
  const districtName = (code: string) => districtLabel(code, ctx.meta?.district_names?.[code] ?? code);

  const filtered = useMemo(() => {
    if (!data) return [];
    const cut = new Date(data.collected + "T00:00:00Z");
    cut.setUTCDate(cut.getUTCDate() - NEW_DAYS);
    const since = cut.toISOString().slice(0, 10);
    return data.items.filter(
      (l) =>
        (!district || l.d === district) &&
        floorOk(l, floor) &&
        inBand(l.sqft, size, SIZE_EDGES) &&
        inBand(l.rent, rent, RENT_EDGES) &&
        (!licensed || l.unit != null) &&
        (!fresh || (!!l.since && l.since >= since)),
    );
  }, [data, district, floor, size, rent, licensed, fresh]);

  const sorted = useMemo(() => {
    const val = (l: Listing) => (sort === "since" ? l.since || null : l[sort]);
    const out = [...filtered];
    out.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1; // unknown values go last either way
      if (y == null) return -1;
      const c = x < y ? -1 : x > y ? 1 : 0;
      return desc ? -c : c;
    });
    return out;
  }, [filtered, sort, desc]);

  // the map: the filtered listings, highlighted while the tool is open
  useEffect(() => {
    if (!allowed || !data) return;
    ctx.map.setOverlay("lease-tool", toCollection(filtered, ctx.dark), { circle: { radius: 5, strokeWidth: 1.5 } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, data, filtered, ctx.dark, ctx.map]);
  useEffect(() => () => ctx.map.setOverlay("lease-tool", null), [ctx.map]);
  // choosing a district frames its listings
  useEffect(() => {
    if (!allowed || !district || !filtered.length) return;
    ctx.map.fitBounds(filtered.map((l) => [l.lon, l.lat] as [number, number]), { maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, district, data]);

  const exportCsv = () => {
    const head = ["id", "address_tc", "address_en", "district", "floor", "sqft", "asking_rent", "rent_per_sqft", "rent_inclusive", "first_seen", "lat", "lon", "source_urls"];
    const rows: (string | number)[][] = [
      head,
      ...sorted.map((l) => [
        l.id,
        l.addr.tc ?? "",
        l.addr.en ?? "",
        ctx.meta?.district_names?.[l.d] ?? l.d,
        l.floor,
        l.sqft ?? "",
        l.rent ?? "",
        l.psf ?? "",
        l.incl ? "yes" : "no",
        l.since ?? "",
        l.lat,
        l.lon,
        l.links.map((k) => k.url).join(" "),
      ]),
    ];
    downloadCsv(`openwhere-shops-for-lease${district ? `-${district}` : ""}.csv`, rows); // i18n-ok: file name, kept language-neutral
  };

  const lock = <Locked feature="lease.list" reveal />;
  if (!allowed) return <div className="ls">{lock}</div>;
  if (state.status !== "ready") {
    return <p className="t-empty">{state.status === "loading" ? t("common.loading") : t("lease.loadError")}</p>;
  }

  return (
    <div className="ls">
      <div className="fd-filters" role="group" aria-label={t("lease.filters")}>
        <Pick look="chip" on={!!district} value={district} label={district ? districtName(district) : t("lease.allDistricts")} aria={t("lease.district")} onChange={(v) => set({ d: v || null })}>
          <option value="">{t("lease.allDistricts")}</option>
          {districts.map((d) => (
            <option key={d.code} value={d.code}>
              {d.label}
            </option>
          ))}
        </Pick>
        <Pick look="chip" on={floor !== "all"} value={floor} label={`${t("lease.floor")}: ${t(FLOORS.find((x) => x.v === floor)!.key)}`} aria={t("lease.floor")} onChange={(v) => set({ fl: v === "all" ? null : v })}>
          {FLOORS.map((x) => (
            <option key={x.v} value={x.v}>
              {t(x.key)}
            </option>
          ))}
        </Pick>
        <Pick look="chip" on={size !== "any"} value={size} label={`${t("lease.size")}: ${t(SIZES.find((x) => x.v === size)!.key)}`} aria={t("lease.size")} onChange={(v) => set({ sz: v === "any" ? null : v })}>
          {SIZES.map((x) => (
            <option key={x.v} value={x.v}>
              {t(x.key)}
            </option>
          ))}
        </Pick>
        <Pick look="chip" on={rent !== "any"} value={rent} label={`${t("lease.rent")}: ${t(RENTS.find((x) => x.v === rent)!.key)}`} aria={t("lease.rent")} onChange={(v) => set({ rt: v === "any" ? null : v })}>
          {RENTS.map((x) => (
            <option key={x.v} value={x.v}>
              {t(x.key)}
            </option>
          ))}
        </Pick>
      </div>
      <div className="ls-checks">
        <label className="fd-toggle">
          <span>{t("lease.wasLicensed")}</span>
          <span className="switch">
            <input type="checkbox" checked={licensed} onChange={(e) => set({ lic: e.target.checked ? "1" : null })} />
            <span />
          </span>
        </label>
        <label className="fd-toggle">
          <span>{t("lease.newOnly")}</span>
          <span className="switch">
            <input type="checkbox" checked={fresh} onChange={(e) => set({ new: e.target.checked ? "1" : null })} />
            <span />
          </span>
        </label>
      </div>

      <Figure n={fmt.num(sorted.length)} label={t("lease.matching")} sub={t("lease.collected", { date: fmt.day(data!.collected) })} />

      <div className="ls-sort">
        <span className="ls-sort-l">{t("lease.sortBy")}</span>
        <Pick look="chip" value={sort} label={t(SORTS.find((x) => x.v === sort)!.key)} aria={t("lease.sortBy")} onChange={(v) => set({ sort: v === "since" ? null : v, dir: null })}>
          {SORTS.map((x) => (
            <option key={x.v} value={x.v}>
              {t(x.key)}
            </option>
          ))}
        </Pick>
        <button type="button" className="btn ls-dir" aria-label={t(desc ? "lease.dirDescAria" : "lease.dirAscAria")} onClick={() => set({ dir: desc ? "asc" : "desc" })}>
          {t(desc ? "lease.dirDesc" : "lease.dirAsc")}
        </button>
      </div>

      {sorted.length === 0 ? (
        <Empty>{t("lease.noMatch")}</Empty>
      ) : (
        <>
          <ul className="t-rows ls-list">
            {sorted.slice(0, shown).map((l) => {
              const [main] = namePair(l.addr);
              return (
                <li key={l.id}>
                  <button type="button" className="t-row" onClick={() => ctx.openListing(l.id)}>
                    <i className="lease-dot" style={{ background: hueOf(l.floor, ctx.dark) }} aria-hidden="true" />
                    <span className="t-row-main">
                      <b>{main || t("common.noData")}</b>
                      <small className="num">
                        {t(FLOOR_LABEL[l.floor])} · {sqftText(l.sqft)}
                      </small>
                      <span className="t-row-meta num">{t("lease.firstSeen", { date: l.since ? fmt.day(l.since) : t("common.noData") })}</span>
                    </span>
                    <span className="t-row-end num lease-row-end">
                      {rentText(l.rent)}
                      <small>{l.psf != null ? fmt.psf(l.psf) : t("common.noData")}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {sorted.length > shown && (
            <button type="button" className="linkbtn t-more num" onClick={() => setShown(shown + PAGE)}>
              {t("lease.showMore", { n: Math.min(PAGE, sorted.length - shown) })}
            </button>
          )}
          <div className="t-actions fd-export">
            <button type="button" className="btn" onClick={exportCsv}>
              {t("lease.csv")}
            </button>
            <span className="t-note num">{t("lease.csvRows", { n: fmt.num(sorted.length) })}</span>
          </div>
        </>
      )}
      <Note>{t("lease.toolNote")}</Note>
    </div>
  );
}

export default Lease;
