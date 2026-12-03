import type { HeatGrid } from "../../data";
import type { PlaceCollection, PlaceIndex } from "../../places";
import type { Meta, UnitProps } from "../../types";
import { shortAddress } from "../../components/Search";
import { categoryLabel, cuisineLabel, fmt, sourceLabel, t } from "../../i18n";
import {
  ANCHORS,
  areaLabel,
  awayFrom,
  brandName,
  fmtDist,
  fmtPct,
  hkd,
  nearestExit,
  network,
  placeLabel,
  placesWithin,
  streetPart,
  surroundings,
  turnover,
  type RentNear,
  type Unit,
} from "./metrics";
import { isRetailBrand, type CurrentBrand, type RetailBrandsFile } from "../files";
import type { Loaded } from "./load";
import { areaName, classTimes, PERIODS, type FootFact } from "../footfall";
import { times } from "../../footfall/data";

// The figures table shared by the Shortlist compare, its CSV and both printed pages. One column per
// site; every cell is worked out with the functions in metrics.ts. Nothing is ranked or coloured.
// Labels are in the interface language in force when the table is built.

export interface FactSite {
  label: string;
  /** address or coordinates, under the name */
  where: string;
  lon: number;
  lat: number;
  cuisine: string;
  unitId?: number;
  note?: string;
  /** its number on the map and in the list */
  n?: number;
}

export interface Cell {
  v: string;
  sub?: string;
  /** unknown: drawn quieter */
  none?: boolean;
}
export interface FactRow {
  label: string;
  cells: Cell[];
}
export interface FactGroup {
  title: string;
  rows: FactRow[];
}

export interface Radii {
  /** restaurants, same cuisine and chain share */
  restaurants: number;
  /** convenience stores, supermarkets ... */
  anchors: number;
  /** street-level shopfronts searched for a rent record */
  rent: number;
}
/** the Shortlist compare uses the same radii for every site, so its columns compare */
export const COMPARE_RADII: Radii = { restaurants: 200, anchors: 300, rent: 150 };

export interface FactDeps {
  units: Unit[];
  unitById: Map<number, UnitProps>;
  meta: Meta | null;
  grid: Loaded<HeatGrid>;
  facilities: Loaded<PlaceCollection>;
  places: Record<string, Loaded<PlaceCollection>>;
  placeIndex: Loaded<PlaceIndex>;
  brand: Loaded<CurrentBrand>;
  /** set only when My brand is entitled */
  mine?: string;
  retail?: Loaded<RetailBrandsFile>;
  rents: Loaded<RentNear>[];
  /** the footfall estimate per site (tools/footfall.tsx); the group is left out when absent */
  foot?: Loaded<FootFact>[];
  /** with the three times of week, the 300 m rank and how it was estimated (Site check's printed page) */
  footDetail?: boolean;
}

const WAIT: Cell = { v: "…", none: true };
const CONF = ["foot.conf.0", "foot.conf.1", "foot.conf.2"] as const;
const n = (x: number) => fmt.num(x);

/** "2026-Q3" -> ", 2026 Q3" / "（2026 年第 3 季）" */
const periodText = (p: string) => {
  const m = /^(\d{4})-Q(\d)$/.exec(p);
  return m ? t("site.r.period", { y: m[1], q: m[2] }) : `, ${p}`;
};

export function factGroups(sites: FactSite[], d: FactDeps, radii: Radii): FactGroup[] {
  const NONE: Cell = { v: t("common.noData"), none: true };
  const sur = sites.map((s) => surroundings(d.units, s.lon, s.lat, radii.restaurants, s.cuisine));
  const turn = sites.map((s) => (d.grid ? turnover(d.grid, d.meta, s.lon, s.lat) : null));
  const hk = d.meta?.heat.district != null ? fmtPct(1 - d.meta.heat.district) : null;
  const groups: FactGroup[] = [];
  const r = String(radii.restaurants);

  groups.push({
    title: t("site.g.surroundings"),
    rows: [
      { label: t("site.r.restaurants", { r }), cells: sur.map((x) => ({ v: n(x.inside.length) })) },
      {
        label: t("site.r.sameCuisine", { r }),
        cells: sur.map((x, i) =>
          sites[i].cuisine ? { v: n(x.comp.length), sub: cuisineLabel(sites[i].cuisine) } : { v: t("site.r.noCuisine"), none: true },
        ),
      },
      {
        label: t("site.r.chainShare"),
        cells: sur.map((x) => (x.inside.length ? { v: fmtPct(x.chain / x.inside.length), sub: t("site.ofN", { a: x.chain, b: x.inside.length }) } : NONE)),
      },
    ],
  });

  groups.push({
    title: t("site.g.stability"),
    rows: [
      {
        label: t("site.r.gone3", { hk: hk ? t("site.r.gone3hk", { v: hk }) : "" }),
        cells: turn.map((tu) =>
          d.grid === undefined ? WAIT : tu && tu.share != null ? { v: fmtPct(tu.share), sub: t("site.r.gone3from", { n: tu.n }) } : NONE,
        ),
      },
      {
        label: t("site.r.changes"),
        cells: sites.map((s) => {
          const u = s.unitId != null ? d.unitById.get(s.unitId) : undefined;
          return u ? { v: n(u.chg) } : { v: t("site.r.notShopfront"), none: true };
        }),
      },
    ],
  });

  const rents = d.rents;
  const period = rents.find((x) => x?.areaPeriod)?.areaPeriod;
  groups.push({
    title: t("site.g.cost"),
    rows: [
      {
        label: t("site.r.lease"),
        cells: rents.map((x) =>
          x === undefined
            ? WAIT
            : x?.leases
              ? { v: hkd(x.leases.psf), sub: t("site.r.leaseSub", { n: x.leases.n, r: String(x.leases.radius), away: awayFrom(x.leases.dist) }) }
              : NONE,
        ),
      },
      {
        label: t("site.r.asking"),
        cells: rents.map((x) =>
          x === undefined
            ? WAIT
            : x?.asking
              ? { v: hkd(x.asking.psf), sub: t("site.r.askingSub", { n: x.asking.n, r: String(x.asking.radius) }) }
              : NONE,
        ),
      },
      {
        label: t("site.r.area", { period: period ? periodText(period) : "" }),
        cells: rents.map((x) =>
          x === undefined ? WAIT : x?.area && x.areaPsf != null ? { v: hkd(x.areaPsf), sub: areaLabel(x.area) } : NONE,
        ),
      },
    ],
  });
  groups.push({
    title: t("site.g.access"),
    rows: [
      {
        label: t("site.nearestExit"),
        cells: sites.map((s) => {
          if (d.facilities === undefined) return WAIT;
          const e = nearestExit(d.facilities, s.lon, s.lat);
          return e ? { v: fmtDist(e.dist), sub: e.name } : NONE;
        }),
      },
    ],
  });

  if (d.foot) {
    const foot = d.foot;
    const cell = (make: (f: FootFact) => Cell) => foot.map((f) => (f === undefined ? WAIT : f ? make(f) : NONE));
    const rows: FactRow[] = [
      // a multiple is against a typical pavement in the site's own district: the district is named under it
      { label: t("ff.r.outside"), cells: cell((f) => ({ v: classTimes(f.level), sub: areaName(f.area) || undefined })) },
    ];
    if (d.footDetail) {
      for (const p of PERIODS) rows.push({ label: t(p.key), cells: cell((f) => ({ v: times(p.of(f)) })) });
      rows.push({ label: t("ff.r.rank"), cells: cell((f) => (f.within300 == null ? NONE : { v: `${f.within300}%` })) });
      rows.push({
        label: t("ff.r.how"),
        cells: cell((f) => ({ v: t(f.checked ? "foot.how.checked" : "foot.how.model"), sub: t("ff.r.conf", { conf: t(CONF[Math.min(2, f.conf)]) }) })),
      });
    }
    groups.push({ title: t("ff.g"), rows });
  }

  if (d.brand || d.mine) {
    const b = d.brand;
    const nets = b ? sites.map((s) => network(b, d.unitById, s.lon, s.lat)) : [];
    const missing = d.brand === undefined ? WAIT : NONE;
    groups.push({
      title: t("site.g.own", { brand: b ? brandName(b) : d.mine! }),
      rows: [
        {
          label: t(b && isRetailBrand(b) ? "site.r.nearestMappedBranch" : "site.r.nearestBranch"),
          cells: sites.map((_, i) => {
            const x = nets[i];
            return x?.nearest ? { v: fmtDist(x.nearest.dist), sub: streetPart(shortAddress(x.nearest.a)) } : missing;
          }),
        },
        { label: t("site.r.within500"), cells: sites.map((_, i) => nets[i] && !(b!.now > 0 && !nets[i].nearest) ? { v: n(nets[i].within500.length) } : missing) },
        { label: t("site.r.within1k"), cells: sites.map((_, i) => nets[i] && !(b!.now > 0 && !nets[i].nearest) ? { v: n(nets[i].within1k.length) } : missing) },
      ],
    });
  }

  groups.push({
    title: t("site.g.anchors", { r: String(radii.anchors) }),
    rows: ANCHORS.map((k) => ({
      label: categoryLabel(k, d.placeIndex?.categories.find((c) => c.key === k)?.label ?? placeLabel(k)),
      cells: sites.map((s) => {
        const fc = d.places[k];
        if (fc === undefined) return WAIT;
        if (fc === null) return NONE;
        return { v: n(placesWithin(fc, s.lon, s.lat, radii.anchors).length) };
      }),
    })),
  });

  return groups;
}

/** what the table counts and where it comes from, one sentence each */
export function factNotes(d: FactDeps, radii: Radii, sameRadii: boolean, straightLine = true): string[] {
  const m = d.meta;
  const rent = d.rents.find((x) => x?.since);
  const srcs = new Map<string, string>();
  // the chains' own store lists are many and alike: one entry for all of them, each place's card names its own
  const chainLists = new Map<string, string>();
  for (const k of ANCHORS)
    for (const s of d.placeIndex?.categories.find((c) => c.key === k)?.sources ?? []) {
      if (s.key.startsWith("loc_")) chainLists.set(s.key, s.date);
      else srcs.set(sourceLabel(s.key, s.name), s.date);
    }
  if (chainLists.size) srcs.set(t("site.n.chainLists", { n: String(chainLists.size) }), [...chainLists.values()].sort().pop() ?? "");
  const sl = straightLine ? t("site.n.straight") : "";
  const notes = [
    sameRadii
      ? t("site.n.same", { r: String(radii.restaurants), a: String(radii.anchors), rent: String(radii.rent), sl })
      : t("site.n.one", { r: String(radii.restaurants), rent: String(radii.rent), sl }),
    m ? t("site.n.fehd", { from: fmt.month(m.first_file), to: fmt.month(m.latest_file) }) : t("site.n.fehdShort"),
    t("site.n.gone3"),
    t("site.n.rent", {
      since: rent?.since ? t("site.n.rentSince", { month: fmt.month(rent.since) }) : "",
      prov: m?.rent?.area_provisional ? t("site.n.provisional") : "",
    }),
    t("site.n.places", {
      list:
        [...srcs].map(([name, date]) => (date ? t("site.n.srcDate", { name, date: fmt.day(date) }) : name)).join(t("site.n.listSep")) ||
        sourceLabel("igeocom", "Lands Department iGeoCom"), // i18n-ok source name, English fallback of labels.ts
    }),
  ];
  if (d.foot) notes.push(t("ff.n"));
  if (d.brand && isRetailBrand(d.brand)) {
    const keys = new Set(d.brand.sources);
    const sources = (d.retail?.sources ?? []).filter((s) => keys.has(s.key));
    notes.push(t("site.n.myRetail", { list: sources.map((s) => t("site.n.srcDate", { name: sourceLabel(s.key, s.name), date: fmt.day(s.date) })).join(t("site.n.listSep")) || t("common.noData") }));
  }
  return notes;
}

/** the table as CSV rows: a header of site names, then group, row, one value per site */
export function factCsv(sites: FactSite[], groups: FactGroup[], notes: string[]): string {
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines: string[][] = [];
  const num = (s: FactSite) => (s.n != null ? `${s.n}. ${s.label}` : s.label);
  lines.push([t("site.csv.group"), t("site.csv.figure"), ...sites.map(num)]);
  lines.push([t("site.csv.site"), t("site.csv.where"), ...sites.map((s) => s.where)]);
  lines.push([t("site.csv.site"), t("site.csv.note"), ...sites.map((s) => s.note ?? "")]);
  for (const g of groups)
    for (const r of g.rows) lines.push([g.title, r.label, ...r.cells.map((c) => (c.sub ? t("site.csv.cell", { v: c.v, sub: c.sub }) : c.v))]);
  lines.push([]);
  for (const nt of notes) lines.push([nt]);
  return lines.map((l) => l.map(q).join(",")).join("\r\n");
}
