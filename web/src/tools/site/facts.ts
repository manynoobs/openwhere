import type { HeatGrid } from "../../data";
import type { PlaceCollection, PlaceIndex } from "../../places";
import { CUISINE_LABEL, type Meta, type UnitProps } from "../../types";
import { monthYear } from "../../data";
import { shortAddress } from "../../components/Search";
import {
  ANCHORS,
  PLACE_LABEL,
  areaLabel,
  awayFrom,
  brandName,
  fmtDist,
  fmtPct,
  hkd,
  nearestExit,
  network,
  placesWithin,
  streetPart,
  surroundings,
  turnover,
  type Brand,
  type RentNear,
  type Unit,
} from "./metrics";
import type { Loaded } from "./load";

// The figures table shared by the Shortlist compare, its CSV and both printed pages. One column per
// site; every cell is worked out with the functions in metrics.ts. Nothing is ranked or coloured.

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
  brand: Brand | null;
  rents: Loaded<RentNear>[];
}

const NONE: Cell = { v: "No data", none: true };
const WAIT: Cell = { v: "…", none: true };
const n = (x: number) => x.toLocaleString("en-GB");

export function factGroups(sites: FactSite[], d: FactDeps, radii: Radii): FactGroup[] {
  const sur = sites.map((s) => surroundings(d.units, s.lon, s.lat, radii.restaurants, s.cuisine));
  const turn = sites.map((s) => (d.grid ? turnover(d.grid, d.meta, s.lon, s.lat) : null));
  const hk = d.meta?.heat.district != null ? fmtPct(1 - d.meta.heat.district) : null;
  const groups: FactGroup[] = [];

  groups.push({
    title: "Surroundings",
    rows: [
      { label: `Restaurants listed now within ${radii.restaurants} m`, cells: sur.map((x) => ({ v: n(x.inside.length) })) },
      {
        label: `Same cuisine within ${radii.restaurants} m`,
        cells: sur.map((x, i) =>
          sites[i].cuisine ? { v: n(x.comp.length), sub: CUISINE_LABEL[sites[i].cuisine] } : { v: "No cuisine chosen", none: true },
        ),
      },
      {
        label: `Chain branches among them`,
        cells: sur.map((x) => (x.inside.length ? { v: fmtPct(x.chain / x.inside.length), sub: `${n(x.chain)} of ${n(x.inside.length)}` } : NONE)),
      },
    ],
  });

  groups.push({
    title: "Stability",
    rows: [
      {
        label: `No longer listed within three years nearby${hk ? ` (Hong Kong ${hk})` : ""}`,
        cells: turn.map((t) =>
          d.grid === undefined ? WAIT : t && t.share != null ? { v: fmtPct(t.share), sub: `from ${n(t.n)} shops` } : NONE,
        ),
      },
      {
        label: "Store changes at this shopfront since 2016",
        cells: sites.map((s) => {
          const u = s.unitId != null ? d.unitById.get(s.unitId) : undefined;
          return u ? { v: n(u.chg) } : { v: "Not a shopfront", none: true };
        }),
      },
    ],
  });

  const rents = d.rents;
  const period = rents.find((r) => r?.areaPeriod)?.areaPeriod;
  groups.push({
    title: "Cost",
    rows: [
      {
        label: "Median street-level lease, per sq ft a month",
        cells: rents.map((r) =>
          r === undefined
            ? WAIT
            : r?.leases
              ? { v: hkd(r.leases.psf), sub: `${n(r.leases.n)} leases within ${r.leases.radius} m of ${awayFrom(r.leases.dist)}` }
              : NONE,
        ),
      },
      {
        label: "Asking rent nearby, per sq ft a month",
        cells: rents.map((r) =>
          r === undefined
            ? WAIT
            : r?.asking
              ? { v: hkd(r.asking.psf), sub: `${n(r.asking.n)} ${r.asking.n === 1 ? "unit" : "units"} within ${r.asking.radius} m` }
              : NONE,
        ),
      },
      {
        label: `Area average${period ? `, ${period.replace("-", " ")}` : ""}`,
        cells: rents.map((r) =>
          r === undefined ? WAIT : r?.area && r.areaPsf != null ? { v: hkd(r.areaPsf), sub: areaLabel(r.area) } : NONE,
        ),
      },
    ],
  });
  groups.push({
    title: "Access",
    rows: [
      {
        label: "Nearest MTR exit",
        cells: sites.map((s) => {
          if (d.facilities === undefined) return WAIT;
          const e = nearestExit(d.facilities, s.lon, s.lat);
          return e ? { v: fmtDist(e.dist), sub: e.name } : NONE;
        }),
      },
    ],
  });

  if (d.brand) {
    const b = d.brand;
    const nets = sites.map((s) => network(b, d.unitById, s.lon, s.lat));
    groups.push({
      title: `Own network: ${brandName(b)}`,
      rows: [
        {
          label: "Nearest branch listed now",
          cells: nets.map((x) => (x.nearest ? { v: fmtDist(x.nearest.dist), sub: streetPart(shortAddress(x.nearest.en)) } : NONE)),
        },
        { label: "Branches within 500 m", cells: nets.map((x) => ({ v: n(x.within500.length) })) },
        { label: "Branches within 1 km", cells: nets.map((x) => ({ v: n(x.within1k.length) })) },
      ],
    });
  }

  groups.push({
    title: `Anchors within ${radii.anchors} m`,
    rows: ANCHORS.map((k) => ({
      label: d.placeIndex?.categories.find((c) => c.key === k)?.label ?? PLACE_LABEL[k],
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
  const rent = d.rents.find((r) => r?.since);
  const srcs = new Map<string, string>();
  for (const k of ANCHORS)
    for (const s of d.placeIndex?.categories.find((c) => c.key === k)?.sources ?? []) srcs.set(s.name, s.date);
  const notes = [
    sameRadii
      ? `Every column uses the same radii: restaurants within ${radii.restaurants} m, anchors within ${radii.anchors} m, rent from the nearest street-level shopfront within ${radii.rent} m that has lease records.${straightLine ? " Distances are straight-line." : ""}`
      : `Restaurants and places within ${radii.restaurants} m; rent from the nearest street-level shopfront within ${radii.rent} m that has lease records.${straightLine ? " Distances are straight-line." : ""}`,
    m
      ? `Restaurants from the FEHD licence lists, ${monthYear(m.first_file)} to ${monthYear(m.latest_file)}; a sign counts as no longer listed after three months off the list. Chain branches are signs that belong to a brand with three or more branches.`
      : "Restaurants from the FEHD licence lists.",
    `No longer listed within three years: the share of signs first listed nearby that were off the list three years later, from the shop lifespan map; Hong Kong's own share beside it.`,
    `Rent: each figure is the median of street-level leases recorded by Centaline Commercial${rent?.since ? ` since ${monthYear(rent.since)}` : ""} within 150 m of one shopfront (300 m where 150 m holds fewer than five), with the number of leases; area averages from the Rating and Valuation Department${m?.rent?.area_provisional ? " (provisional)" : ""}.`,
    `Places: ${[...srcs].map(([name, date]) => (date ? `${name} (${date})` : name)).join("; ") || "Lands Department iGeoCom"}. MTR exits from the Lands Department iGeoCom.`,
  ];
  return notes;
}

/** the table as CSV rows: a header of site names, then group, row, one value per site */
export function factCsv(sites: FactSite[], groups: FactGroup[], notes: string[]): string {
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines: string[][] = [];
  lines.push(["Group", "Figure", ...sites.map((s) => (s.n != null ? `${s.n}. ${s.label}` : s.label))]);
  lines.push(["Site", "Where", ...sites.map((s) => s.where)]);
  lines.push(["Site", "Note", ...sites.map((s) => s.note ?? "")]);
  for (const g of groups)
    for (const r of g.rows) lines.push([g.title, r.label, ...r.cells.map((c) => (c.sub ? `${c.v} (${c.sub})` : c.v))]);
  lines.push([]);
  for (const nt of notes) lines.push([nt]);
  return lines.map((l) => l.map(q).join(",")).join("\r\n");
}
