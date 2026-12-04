import { useSyncExternalStore } from "react";
import { t, type Key } from "./i18n";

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
/**
 * The words for a feature (tool, title, what it answers, the question it settles) are messages:
 * plan.<feature>.title / .says / .question in the catalogue, read in the language in force.
 */
function feature(id: string, tool: "site" | "brands" | "areas" | "feed" | "shortlist" | "lease") {
  return {
    toolId: tool,
    get tool() {
      return t(`tool.${tool}` as Key);
    },
    get title() {
      return t(`plan.${id}.title` as Key);
    },
    get says() {
      return t(`plan.${id}.says` as Key);
    },
    get question() {
      return t(`plan.${id}.question` as Key);
    },
  };
}

export const FEATURES = {
  "site.mybrand": feature("site.mybrand", "site"),
  "site.chains": feature("site.chains", "site"),
  "site.places": feature("site.places", "site"),
  "site.rent": feature("site.rent", "site"),
  "site.print": feature("site.print", "site"),
  "site.footfall": feature("site.footfall", "site"),
  "site.lease": feature("site.lease", "site"),
  "site.similar": feature("site.similar", "site"),
  "brands.notin": feature("brands.notin", "brands"),
  "brands.compare": feature("brands.compare", "brands"),
  "brands.footfall": feature("brands.footfall", "brands"),
  "areas.sort": feature("areas.sort", "areas"),
  "areas.vshk": feature("areas.vshk", "areas"),
  "areas.footfall": feature("areas.footfall", "areas"),
  "areas.lease": feature("areas.lease", "areas"),
  "feed.filters": feature("feed.filters", "feed"),
  "feed.mine": feature("feed.mine", "feed"),
  "feed.csv": feature("feed.csv", "feed"),
  "lease.list": feature("lease.list", "lease"),
  "shortlist.more": feature("shortlist.more", "shortlist"),
  "shortlist.compare": feature("shortlist.compare", "shortlist"),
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

export const CONTACT_PLACEHOLDER = "Set contact in plans.json"; // i18n-ok a marker in plans.json, never shown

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

/** Teams is open to every visitor (the hackathon demo): no access code, nothing locked. Set false to sell it. */
export const OPEN_TO_ALL = true;

const planOf = (e: Entitlement | null): Plan => (OPEN_TO_ALL || e?.plan === "teams" ? "teams" : "free");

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
