import { useSyncExternalStore } from "react";

// Plans: the one place that answers "may this visitor use feature X".
//
// Two plans, Free and Teams. Which features belong to Teams is set in public/plans.json (so the split
// can change without a code change); this file lists the features the code knows about, with the words
// the interface uses for each, and holds the visitor's entitlement.
//
// Be clear about what this is. The app is a static site: every data file, Teams figures included, is
// public on the host, and the code that checks an access code runs in the visitor's browser. An access
// code here is a courtesy gate for demos and pilots, not security. Anyone who opens the developer
// tools can read the data or flip the flag. Real protection needs a server that withholds the Teams
// data (or the files Teams features read) from visitors without an account.
//
// Entitlement comes from an EntitlementProvider. Today there is one, AccessCodeProvider, which checks a
// typed code against SHA-256 hashes listed in plans.json. A real account service can replace it by
// implementing the same two methods and passing it to setEntitlementProvider(); the tools only ever
// call usePlan().can(feature) and never see where the answer came from.

export type Plan = "free" | "teams";

/** every feature the plans can gate; plans.json `features` must list each one (scripts/check-plans.mjs) */
export const FEATURES = {
  "site.mybrand": {
    tool: "Site check",
    title: "My brand",
    says: "How near your own branches are to this spot.",
    question: "How near are my own branches to this spot?",
  },
  "site.chains": {
    tool: "Site check",
    title: "Chains nearby",
    says: "Which chains have a branch within this radius, and how many.",
    question: "Which chains already have a branch around this spot?",
  },
  "site.places": {
    tool: "Site check",
    title: "Shops and services nearby",
    says: "Convenience stores, supermarkets, pharmacies, schools, hotels and malls within this radius.",
    question: "Which shops and services are around it: convenience stores, supermarkets, schools, malls?",
  },
  "site.rent": {
    tool: "Site check",
    title: "Rent nearby",
    says: "The median street-level lease per sq ft within this radius, beside the area average.",
    question: "What do street-level leases around this spot cost per square foot?",
  },
  "site.print": {
    tool: "Site check",
    title: "Print this check",
    says: "The check on one A4 page, with the map and every source.",
    question: "Can I print this check on one A4 page for an approval paper?",
  },
  "brands.notin": {
    tool: "Brands",
    title: "Where it is not",
    says: "Busy station areas with no branch of this brand listed now.",
    question: "Which busy station areas have no branch of this brand?",
  },
  "brands.compare": {
    tool: "Brands",
    title: "Compare with another brand",
    says: "Where two brands both have branches, where only one does, and how close they sit.",
    question: "Where do two brands overlap, and where is only one of them listed?",
  },
  "areas.sort": {
    tool: "Areas",
    title: "Sort by any figure",
    says: "Order the table by restaurants, first listed, turnover, rent or chain share.",
    question: "How do areas line up when sorted by rent, turnover, openings or chain share?",
  },
  "areas.vshk": {
    tool: "Areas",
    title: "Compared with Hong Kong",
    says: "Turnover, street rent, chain share and typical price here, beside Hong Kong’s.",
    question: "How does this area compare with Hong Kong on turnover, rent, chain share and price?",
  },
  "feed.filters": {
    tool: "New and gone",
    title: "Area and chain filters",
    says: "Narrow the months to one district or station area, or to chain branches only.",
    question: "Which signs were first listed or stopped being listed in one area, or among chains only?",
  },
  "feed.csv": {
    tool: "New and gone",
    title: "Export as CSV",
    says: "The month’s two lists as a table: sign, address, brand, cuisine and district.",
    question: "Can I take a month’s signs away as a spreadsheet?",
  },
  "shortlist.more": {
    tool: "Shortlist",
    title: "More than three sites",
    says: "Keep every candidate site you are weighing on this device.",
    question: "Can I keep more than three candidate sites?",
  },
  "shortlist.compare": {
    tool: "Shortlist",
    title: "Compare sites",
    says: "Two to five sites side by side in one table, to print or export as CSV.",
    question: "How do my candidate sites compare side by side, printed or as CSV?",
  },
} as const;

export type Feature = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as Feature[];

/** public/plans.json */
export interface PlansConfig {
  version: 1;
  /** who to ask for access; the Teams sheet shows it only once it is changed from the placeholder */
  contact: string;
  /** SHA-256 (hex) of "openwhere-teams:" + the normalised access code; never the codes themselves */
  codes: string[];
  /** how many sites the Free shortlist keeps */
  free_shortlist_sites: number;
  features: Record<Feature, Plan>;
}

export const CONTACT_PLACEHOLDER = "Set contact in plans.json";

/** used until plans.json arrives, and if it cannot be read: the documented default split */
const FALLBACK: PlansConfig = {
  version: 1,
  contact: CONTACT_PLACEHOLDER,
  codes: [],
  free_shortlist_sites: 3,
  features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, "teams"])) as Record<Feature, Plan>,
};

// ---- entitlement providers ------------------------------------------------------------------------------

/** what a provider grants; kept on this device so the plan survives a reload */
export interface Entitlement {
  plan: Plan;
  /** which provider granted it, e.g. "code" (an account service would say "account") */
  via: string;
  /** something the provider can check again later: a code's hash here, a session id for a service */
  token: string;
  /** ISO date-time it was granted */
  since: string;
}

export interface EntitlementProvider {
  /** check what the visitor typed (an access code here; a sign-in for a service); null when refused */
  redeem(input: string): Promise<Entitlement | null>;
  /**
   * Check a saved entitlement again on load. Return it (or a renewed one) when still good, null when
   * it is no longer valid (a withdrawn code), and undefined when the answer cannot be had (offline).
   */
  verify(saved: Entitlement): Promise<Entitlement | null | undefined>;
}

const SALT = "openwhere-teams:";
/** "ow7k-2m9q x4ad" and "OW7K2M9QX4AD" are the same code */
export const normaliseCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

async function sha256Hex(text: string): Promise<string | null> {
  // crypto.subtle exists only in secure contexts (https, localhost)
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const buf = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Access codes checked in the browser against the hashes in plans.json. The plain code is hashed at
 * once and never stored, sent or logged; only its hash is kept, so a withdrawn code stops working on
 * the next visit.
 */
export class AccessCodeProvider implements EntitlementProvider {
  constructor(private hashes: () => Promise<string[] | null>) {}

  async redeem(input: string): Promise<Entitlement | null> {
    const code = normaliseCode(input);
    if (code.length < 6) return null;
    const [hash, list] = await Promise.all([sha256Hex(SALT + code), this.hashes()]);
    if (!hash || !list?.includes(hash)) return null;
    return { plan: "teams", via: "code", token: hash, since: new Date().toISOString() };
  }

  async verify(saved: Entitlement): Promise<Entitlement | null | undefined> {
    if (saved.via !== "code") return null;
    const list = await this.hashes();
    if (!list) return undefined; // plans.json unreadable: keep what this device had
    return list.includes(saved.token) ? saved : null;
  }
}

// ---- the store -------------------------------------------------------------------------------------------

const KEY = "openwhere.plan.v1";

let config: PlansConfig = FALLBACK;
let configLoad: Promise<PlansConfig | null> | null = null;
let entitlement: Entitlement | null = readSaved();
/** the Teams sheet: open, and the feature that opened it */
let sheet: { open: boolean; from: Feature | null } = { open: false, from: null };
let snapshot = makeSnapshot();
const listeners = new Set<() => void>();

function readSaved(): Entitlement | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    return v && (v.plan === "teams" || v.plan === "free") && typeof v.token === "string" && typeof v.via === "string" ? (v as Entitlement) : null;
  } catch {
    return null;
  }
}
function save(e: Entitlement | null) {
  try {
    if (e) localStorage.setItem(KEY, JSON.stringify(e));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: the plan lasts this visit */
  }
}

function makeSnapshot() {
  return { config, entitlement, sheet };
}
function emit() {
  snapshot = makeSnapshot();
  for (const fn of listeners) fn();
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function isConfig(v: unknown): v is PlansConfig {
  const c = v as PlansConfig;
  return !!c && typeof c === "object" && typeof c.contact === "string" && Array.isArray(c.codes) && typeof c.features === "object";
}

/** plans.json, once; null when it cannot be read */
export function loadPlans(): Promise<PlansConfig | null> {
  if (!configLoad) {
    configLoad = fetch(new URL("plans.json", document.baseURI).href, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : null))
      .then((v: unknown) => {
        if (!isConfig(v)) return null;
        // a feature missing from the file keeps the fallback (Teams); unknown values count as Teams
        const features = { ...FALLBACK.features };
        for (const k of FEATURE_KEYS) if (v.features[k] === "free" || v.features[k] === "teams") features[k] = v.features[k];
        config = {
          version: 1,
          contact: v.contact,
          codes: v.codes.filter((h): h is string => typeof h === "string").map((h) => h.toLowerCase()),
          free_shortlist_sites: Number.isInteger(v.free_shortlist_sites) && v.free_shortlist_sites > 0 ? v.free_shortlist_sites : FALLBACK.free_shortlist_sites,
          features,
        };
        emit();
        return config;
      })
      .catch(() => null);
  }
  return configLoad;
}

let provider: EntitlementProvider = new AccessCodeProvider(async () => (await loadPlans())?.codes ?? null);

/** swap in another provider (an account service); the saved entitlement is checked against it */
export function setEntitlementProvider(p: EntitlementProvider) {
  provider = p;
  void recheck();
}

async function recheck() {
  const saved = entitlement;
  if (!saved) return;
  const v = await provider.verify(saved);
  if (v === undefined || entitlement !== saved) return;
  entitlement = v;
  save(v);
  emit();
}

if (typeof window !== "undefined") {
  void loadPlans().then(recheck);
  // another tab unlocked or locked
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    entitlement = readSaved();
    emit();
  });
}

const planOf = (e: Entitlement | null): Plan => (e?.plan === "teams" ? "teams" : "free");

/** may this visitor use the feature (outside React) */
export function can(feature: Feature): boolean {
  return planOf(entitlement) === "teams" || config.features[feature] === "free";
}

/** check a typed access code; true when it unlocks Teams on this device */
export async function unlock(code: string): Promise<boolean> {
  const e = await provider.redeem(code);
  if (!e || e.plan !== "teams") return false;
  entitlement = e;
  save(e);
  emit();
  return true;
}

/** back to Free on this device */
export function lock() {
  entitlement = null;
  save(null);
  emit();
}

/** open the Teams sheet, saying which locked feature it was opened from */
export function openTeams(from: Feature | null = null) {
  sheet = { open: true, from };
  emit();
}
export function closeTeams() {
  sheet = { ...sheet, open: false };
  emit();
}

export interface PlanApi {
  plan: Plan;
  can(feature: Feature): boolean;
  unlock(code: string): Promise<boolean>;
  lock(): void;
  /** the Free shortlist's size, or null when the plan keeps any number */
  shortlistLimit: number | null;
  /** plans.json as read (the fallback until it arrives) */
  config: PlansConfig;
  /** the features plans.json puts in Teams, in the order above */
  teamsFeatures: Feature[];
  /** who to ask for access, or null while plans.json still holds the placeholder */
  contact: string | null;
}

export function usePlan(): PlanApi {
  const s = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  const plan = planOf(s.entitlement);
  const c = s.config;
  return {
    plan,
    can: (f) => plan === "teams" || c.features[f] === "free",
    unlock,
    lock,
    shortlistLimit: plan === "teams" || c.features["shortlist.more"] === "free" ? null : c.free_shortlist_sites,
    config: c,
    teamsFeatures: FEATURE_KEYS.filter((k) => c.features[k] === "teams"),
    contact: c.contact.trim() && c.contact.trim() !== CONTACT_PLACEHOLDER ? c.contact.trim() : null,
  };
}

/** the Teams sheet's state, for the one component that draws it */
export function useTeamsSheet() {
  return useSyncExternalStore(subscribe, () => snapshot.sheet, () => snapshot.sheet);
}
