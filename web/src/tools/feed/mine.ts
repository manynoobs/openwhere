import { metres } from "../../map/geo";
import type { CurrentBranch } from "../files";

// Near my branches: which of the user's own branches (listed now, or mapped now for a retail brand)
// is nearest to a shopfront, within a fixed straight-line distance.

/** metres: a sign counts as near my branches within this straight-line distance */
export const NEAR_M = 500;

export interface NearBranch {
  b: CurrentBranch;
  dist: number;
}

/**
 * The nearest branch within `max` metres of a point, or null. `skipUnit` leaves out a branch at that
 * shopfront (an event about one of my own signs is not "near" itself).
 */
export function nearestBranch(branches: CurrentBranch[], lon: number, lat: number, max = NEAR_M, skipUnit?: number): NearBranch | null {
  const dLat = max / 110_000;
  const dLon = max / (110_000 * Math.cos((lat * Math.PI) / 180));
  let best: NearBranch | null = null;
  for (const b of branches) {
    if (Math.abs(b.lat - lat) > dLat || Math.abs(b.lon - lon) > dLon) continue;
    if (skipUnit != null && b.kind === "restaurant" && b.unitId === skipUnit) continue;
    const dist = metres(lon, lat, b.lon, b.lat);
    if (dist <= max && (!best || dist < best.dist)) best = { b, dist };
  }
  return best;
}
