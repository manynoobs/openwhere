import { useEffect, useRef, useState } from "react";
import { loadUnit, type HeatGrid } from "../../data";
import type { PlaceCollection, PlaceIndex } from "../../places";
import type { CurrentBrand, RetailBrandsFile } from "../files";
import type { ToolContext } from "../types";
import { rentNear, type BrandsFile, type RentNear } from "./metrics";

// Loading for Site check and the Shortlist compare. Every loader is cached underneath (ctx.load*), so
// the two tools share one fetch per file.

/** a value that is still loading (undefined), missing or failed (null), or there */
export type Loaded<T> = T | null | undefined;

function useOnce<T>(get: () => Promise<T | null>): Loaded<T> {
  const [v, setV] = useState<Loaded<T>>(undefined);
  useEffect(() => {
    let live = true;
    get()
      .then((x) => live && setV(x ?? null))
      .catch(() => live && setV(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return v;
}

export const useBrands = (ctx: ToolContext) => useOnce<BrandsFile>(() => ctx.loadData<BrandsFile>("brands.json"));
/** Retail data is only requested while My brand is entitled, including shared links. */
export function useMyBrands(ctx: ToolContext, restaurants: Loaded<BrandsFile>, enabled: boolean) {
  const [retail, setRetail] = useState<Loaded<RetailBrandsFile>>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    ctx.loadData<RetailBrandsFile>("retail_brands.json")
      .then((v) => live && setRetail(v ?? null))
      .catch(() => live && setRetail(null));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  const brands: Loaded<CurrentBrand[]> = !enabled ? null
    : restaurants === undefined || retail === undefined ? undefined
    : !restaurants && !retail ? null
    : [...(restaurants?.brands ?? []), ...(retail?.brands ?? [])];
  return { brands, retail: enabled ? retail : null };
}

export const useGrid = (ctx: ToolContext) => useOnce<HeatGrid>(() => ctx.loadHeatGrid());
export const useFacilities = (ctx: ToolContext) => useOnce<PlaceCollection>(() => ctx.loadFacilities());
export const usePlaceIndex = (ctx: ToolContext) => useOnce<PlaceIndex>(() => ctx.placeIndex());

/**
 * Place categories, fetched in parallel as they are asked for. A category the index does not list
 * resolves to null ("No data"), never to an empty set that would read as zero.
 */
export function usePlaceSets(ctx: ToolContext, keys: readonly string[]) {
  const [sets, setSets] = useState<Record<string, Loaded<PlaceCollection>>>({});
  const asked = useRef(new Set<string>());
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  const want = keys.filter((k) => !asked.current.has(k));
  useEffect(() => {
    if (!want.length) return;
    for (const k of want) asked.current.add(k);
    ctx
      .placeIndex()
      .catch(() => null)
      .then((ix) => {
        for (const k of want) {
          if (ix && !ix.categories.some((c) => c.key === k)) {
            if (live.current) setSets((s) => ({ ...s, [k]: null }));
            continue;
          }
          ctx
            .loadPlaces(k)
            .then((fc) => live.current && setSets((s) => ({ ...s, [k]: fc })))
            .catch(() => live.current && setSets((s) => ({ ...s, [k]: null })));
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want.join(",")]);
  return sets;
}

/** rent near a spot; undefined while it loads */
export function useRent(ctx: ToolContext, lon: number | null, lat: number | null, radius: number): Loaded<RentNear> {
  const [v, setV] = useState<{ key: string; r: RentNear | null } | null>(null);
  const key = lon == null || lat == null ? "" : `${lon},${lat},${radius}`;
  useEffect(() => {
    if (!key || lon == null || lat == null) return;
    let live = true;
    // a short wait so dragging the radius slider does not read files at every step
    const t = setTimeout(() => {
      rentNear(ctx.units, lon, lat, radius, ctx.meta, loadUnit)
        .then((r) => live && setV({ key, r }))
        .catch(() => live && setV({ key, r: null }));
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!key) return null;
  return v && v.key === key ? v.r : undefined;
}

/** rent for several spots at once (the Shortlist compare) */
export function useRents(ctx: ToolContext, spots: { lon: number; lat: number }[], radius: number): Loaded<RentNear>[] {
  const key = spots.map((s) => `${s.lon},${s.lat}`).join(";") + `|${radius}`;
  const [v, setV] = useState<{ key: string; r: Loaded<RentNear>[] } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all(spots.map((s) => rentNear(ctx.units, s.lon, s.lat, radius, ctx.meta, loadUnit).catch(() => null))).then(
      (r) => live && setV({ key, r }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return v && v.key === key ? v.r : spots.map(() => undefined);
}
