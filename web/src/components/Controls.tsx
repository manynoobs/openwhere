import { useEffect, useRef, useState } from "react";
import { activeFilters, CUISINES, DEFAULT_FILTERS, type Filters, type Meta } from "../types";
import { Icon, type IconName } from "./Icon";
import type { Appearance } from "../theme";
import { cuisineLabel, fmt, getLang, priceBandLabel, setLang, useLang, useT, type Key, type Lang } from "../i18n";
import type { MapMode } from "../map/handle";
import { loadMeta as loadFootMeta, type FootMeta } from "../footfall/data";

interface Props {
  mode: MapMode;
  setMode: (m: MapMode) => void;
  filters: Filters;
  setFilters: (f: Filters) => void;
  shown: number;
  meta: Meta | null;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  /** the open tool's title while it draws its own set of shops on the map */
  toolNote: string | null;
  /** the plan in use on this device, for About */
  plan: "free" | "teams";
  /**
   * Filters or About opened (true) or closed (false). On a phone the bottom sheets step down while one
   * is open; `restore` is false when the sheet was touched to close it, so it stays where the finger put it.
   */
  onPanel?: (open: boolean, restore: boolean) => void;
  /** "For lease": on, the number shown, and the toggle. Only offered while the map shows Shops. */
  lease: { on: boolean; shown: number | null; toggle: () => void };
}

const LOOKS: [Appearance, Key, IconName][] = [
  ["light", "controls.light", "sun"],
  ["dark", "controls.dark", "moon"],
  ["auto", "controls.auto", "auto"],
];

/** the interface languages, in the order the control shows them */
const LANGS: [Lang, Key, Key, string][] = [
  ["zh", "lang.zh", "lang.zhName", "zh-Hant-HK"],
  ["en", "lang.en", "lang.enName", "en"],
];

/**
 * 中 | EN: a small segmented control beside Appearance. On a phone, where the control row has no room,
 * it is one square button that switches to the other language.
 */
function LanguageSwitch() {
  const t = useT();
  const lang = useLang();
  const other = LANGS.find((l) => l[0] !== lang)!;
  return (
    <>
      <div className="segmented glass langseg" role="group" aria-label={t("lang.label")}>
        {LANGS.map(([key, short, name, tag]) => (
          <button key={key} lang={tag} aria-label={t(name)} aria-pressed={lang === key} onClick={() => setLang(key)}>
            {t(short)}
          </button>
        ))}
      </div>
      <button
        className="iconbtn glass square langbtn"
        lang={other[3]}
        aria-label={`${t("lang.label")}: ${t(other[2])}`}
        onClick={() => setLang(other[0])}
      >
        {t(other[1])}
      </button>
    </>
  );
}

// Map controls, top right: what the map shows (Shops, Shop lifespan or Footfall), Filters, appearance, About.
export function Controls({ mode, setMode, filters, setFilters, shown, meta, appearance, setAppearance, toolNote, plan, onPanel, lease }: Props) {
  const t = useT();
  const lang = useLang();
  const [open, setOpen] = useState<"filters" | "about" | "look" | "more" | null>(null);
  // a closing popover stays a moment to shrink back into its button, the way it came out
  const [leaving, setLeaving] = useState<typeof open>(null);
  const was = useRef(open);
  useEffect(() => {
    const prev = was.current;
    was.current = open;
    if (!prev || prev === open) return;
    setLeaving(prev);
    const id = window.setTimeout(() => setLeaving((l) => (l === prev ? null : l)), 170);
    return () => window.clearTimeout(id);
  }, [open]);
  const shows = (k: NonNullable<typeof open>) => open === k || leaving === k;
  const out = (k: NonNullable<typeof open>) => open !== k && leaving === k;
  const box = useRef<HTMLDivElement>(null);
  const active = activeFilters(filters);

  // tell the shell when a tall panel (Filters, About) opens or closes
  const panel = open === "filters" || open === "about";
  const restore = useRef(true);
  const onPanelRef = useRef(onPanel);
  onPanelRef.current = onPanel;
  const wasPanel = useRef(false);
  useEffect(() => {
    if (panel === wasPanel.current) return;
    wasPanel.current = panel;
    onPanelRef.current?.(panel, restore.current);
    restore.current = true;
  }, [panel]);

  useEffect(() => {
    if (!open) return;
    const trigger = box.current?.querySelector<HTMLElement>('button[aria-expanded="true"]');
    const panel = box.current?.querySelector<HTMLElement>('[role="dialog"]:not(.leaving), [role="menu"]:not(.leaving)');
    const first = panel?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), button:not(:disabled), [href]');
    if (panel && trigger?.matches(":focus-visible")) {
      panel.tabIndex = -1;
      (first ?? panel).focus({ preventScroll: true });
    }
    // pointerdown, not mousedown: a finger that starts dragging a sheet closes the popover too
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      if (box.current?.contains(target)) return;
      restore.current = !target.closest?.(".as-sheet");
      setOpen(null);
    };
    // the open popover takes Escape before the cards and sheets underneath it
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(null);
        trigger?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      if (panel?.contains(document.activeElement) || document.activeElement === document.body) trigger?.focus({ preventScroll: true });
    };
  }, [open]);

  const set = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });

  return (
    <div className="topright" ref={box}>
      <div className="segmented glass" role="group" aria-label={t("controls.mapMode")}>
        <button aria-pressed={mode === "shops"} onClick={() => setMode("shops")}>{t("controls.shops")}</button>
        <button aria-pressed={mode === "lifespan"} aria-label={t("controls.lifespan")} onClick={() => setMode("lifespan")} title={t("controls.lifespanTitle")}>
          <span className="long">{t("controls.lifespan")}</span>
          <span className="short" aria-hidden="true">{t("foot.lifespanShort")}</span>
        </button>
        <button aria-pressed={mode === "footfall"} onClick={() => setMode("footfall")} title={t("foot.modeTitle")}>{t("foot.mode")}</button>
      </div>
      {mode === "shops" && (
        <button className="iconbtn glass leasebtn" aria-pressed={lease.on} title={t("lease.buttonTitle")} onClick={lease.toggle}>
          <Icon name="lease" />
          {t("lease.button")}
          {lease.on && lease.shown != null && <span className="count num">{fmt.num(lease.shown)}</span>}
        </button>
      )}
      <div style={{ position: "relative" }}>
        <button className="iconbtn glass" aria-expanded={open === "filters"} onClick={() => setOpen(open === "filters" ? null : "filters")}>
          <Icon name="filter" />
          {t("controls.filters")}
          {active > 0 && <span className="count num">{active}</span>}
        </button>
        {shows("filters") && (
          <div className={`popover glass${out("filters") ? " leaving" : ""}`} role="dialog" aria-label={t("controls.filters")} {...(out("filters") ? { inert: "", "aria-hidden": true } : {})}>
            {toolNote && (
              <p className="ftool">
                {t("controls.toolNote", { tool: toolNote })}
              </p>
            )}
            <div className="fgroup">
              <label className="site-field">
                <span>{t("controls.brandName")}</span>
                <input
                  type="search"
                  className="ftext"
                  value={filters.brand}
                  placeholder={t("controls.brandPlaceholder")}
                  onChange={(e) => set({ brand: e.target.value })}
                />
              </label>
            </div>
            <div className="fgroup frow">
              <label className="site-field">
                <span>{t("controls.cuisineNow")}</span>
                <select value={filters.cuisine} onChange={(e) => set({ cuisine: e.target.value })}>
                  <option value="">{t("controls.any")}</option>
                  {CUISINES.map(([k]) => (
                    <option key={k} value={k}>{cuisineLabel(k)}</option>
                  ))}
                </select>
              </label>
              <label className="site-field">
                <span>{t("controls.price")}</span>
                <select value={filters.price} onChange={(e) => set({ price: Number(e.target.value) })}>
                  <option value={-1}>{t("controls.any")}</option>
                  {(meta?.price_bands ?? []).map((b, i) => (
                    <option key={b} value={i}>{priceBandLabel(b, i)}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="fgroup">
              <h2>{t("controls.floors")}</h2>
              <div className="fseg">
                <button aria-pressed={filters.streetOnly} onClick={() => set({ streetOnly: true })}>{t("controls.street")}</button>
                <button aria-pressed={!filters.streetOnly} onClick={() => set({ streetOnly: false })}>{t("controls.allFloors")}</button>
              </div>
            </div>
            <div className="fgroup">
              <h2>{t("controls.licenceTypes")}</h2>
              <div className="fseg">
                <button aria-pressed={filters.type === "all"} onClick={() => set({ type: "all" })}>{t("controls.any")}</button>
                <button aria-pressed={filters.type === "RL"} onClick={() => set({ type: "RL" })} title={t("controls.generalTitle")}>
                  {t("controls.general")}
                </button>
                <button aria-pressed={filters.type === "RR"} onClick={() => set({ type: "RR" })} title={t("controls.lightTitle")}>
                  {t("controls.lightOnly")}
                </button>
              </div>
            </div>
            <div className="fgroup">
              <h2>{t("controls.changes")}</h2>
              <div className="fseg">
                {[0, 1, 2, 3, 4].map((n) => (
                  <button key={n} aria-pressed={filters.minChanges === n} onClick={() => set({ minChanges: n })}>
                    {n === 0 ? t("controls.any") : `${n}+`}
                  </button>
                ))}
              </div>
            </div>
            <div className="fgroup">
              <label className="toggle">
                {t("controls.prevOnly")}
                <span className="switch">
                  <input type="checkbox" checked={filters.prevOnly} onChange={(e) => set({ prevOnly: e.target.checked })} />
                  <span />
                </span>
              </label>
              <label className="toggle">
                {t("controls.seat")}
                <span className="switch">
                  <input type="checkbox" checked={filters.seat} onChange={(e) => set({ seat: e.target.checked })} />
                  <span />
                </span>
              </label>
            </div>
            <div className="pfoot">
              <span className="num">{t("controls.shown", { n: shown })}</span>
              <button className="linkbtn" disabled={active === 0} onClick={() => setFilters(DEFAULT_FILTERS)}>
                {t("controls.reset")}
              </button>
            </div>
          </div>
        )}
      </div>
      <LanguageSwitch />
      <div style={{ position: "relative" }} className="lookwrap">
        <button
          className="iconbtn glass square"
          aria-label={t("controls.appearanceIs", { look: t(LOOKS.find((l) => l[0] === appearance)![1]) })}
          aria-expanded={open === "look"}
          onClick={() => setOpen(open === "look" ? null : "look")}
        >
          <Icon name={LOOKS.find((l) => l[0] === appearance)![2]} />
        </button>
        {shows("look") && (
          <div className={`popover glass menu${out("look") ? " leaving" : ""}`} role="menu" aria-label={t("controls.appearance")} {...(out("look") ? { inert: "", "aria-hidden": true } : {})}>
            {LOOKS.map(([key, label, icon]) => (
              <button
                key={key}
                role="menuitemradio"
                aria-checked={appearance === key}
                onClick={() => {
                  setAppearance(key);
                  setOpen(null);
                }}
              >
                <Icon name={icon} size={17} />
                {t(label)}
                {appearance === key && <span className="check"><Icon name="check" size={16} /></span>}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* on a phone, Language, Appearance and About fold into this one menu so the map modes keep their whole names */}
      <div style={{ position: "relative" }} className="morewrap">
        <button className="iconbtn glass square" aria-label={t("controls.more")} aria-expanded={open === "more"} onClick={() => setOpen(open === "more" ? null : "more")}>
          <Icon name="more" />
        </button>
        {shows("more") && (
          <div className={`popover glass menu${out("more") ? " leaving" : ""}`} role="menu" aria-label={t("controls.more")} {...(out("more") ? { inert: "", "aria-hidden": true } : {})}>
            <p className="menu-h">{t("lang.label")}</p>
            {LANGS.map(([key, , name, tag]) => (
              <button key={key} role="menuitemradio" aria-checked={lang === key} lang={tag} onClick={() => { setLang(key); setOpen(null); }}>
                <span />
                {t(name)}
                {lang === key && <span className="check"><Icon name="check" size={16} /></span>}
              </button>
            ))}
            <p className="menu-h">{t("controls.appearance")}</p>
            {LOOKS.map(([key, label, icon]) => (
              <button key={key} role="menuitemradio" aria-checked={appearance === key} onClick={() => { setAppearance(key); setOpen(null); }}>
                <Icon name={icon} size={17} />
                {t(label)}
                {appearance === key && <span className="check"><Icon name="check" size={16} /></span>}
              </button>
            ))}
            <hr className="menu-sep" />
            <button role="menuitem" onClick={() => setOpen("about")}>
              <Icon name="info" size={17} />
              {t("about.button")}
              <span />
            </button>
          </div>
        )}
      </div>
      <div style={{ position: "relative" }} className="aboutwrap">
        <button className="iconbtn glass square" aria-label={t("about.button")} aria-expanded={open === "about"} onClick={() => setOpen(open === "about" ? null : "about")}>
          <Icon name="info" />
        </button>
        {shows("about") && meta && <About meta={meta} plan={plan} leaving={open !== "about"} />}
      </div>
    </div>
  );
}

function About({ meta, plan, leaving }: { plan: "free" | "teams"; leaving?: boolean; meta: Meta & { district?: string; district_detail?: string; street_units_total?: number; street_units_mapped?: number; gap_threshold_months?: number } }) {
  const t = useT();
  const lang = useLang();
  const coverage = meta.street_units_total ? Math.round((100 * (meta.street_units_mapped ?? 0)) / meta.street_units_total) : null;
  // the data's own district line is English; the Chinese one is written here
  const where = lang === "zh" || !meta.district_detail ? t("about.allHongKong") : meta.district_detail;
  const from = fmt.month(meta.first_file);
  const to = fmt.month(meta.latest_file);
  const rent = meta.rent;
  return (
    <div className={`about glass${leaving ? " leaving" : ""}`} role="dialog" aria-label={t("about.title")} {...(leaving ? { inert: "", "aria-hidden": true } : {})}>
      <h2>{t("about.title")}</h2>

      <section>
        <h3>{t("about.whatH")}</h3>
        <p>{t("about.what", { where, from, to, day: fmt.day(meta.latest_file) })}</p>
      </section>

      <section>
        <h3>{t("about.readH")}</h3>
        <p>
          <b>{t("about.pinB")}</b>
          {t("about.pin")}
        </p>
        <p>
          <b>{t("about.lifespanB")}</b>
          {t("about.lifespan")}
        </p>
        <p>
          <b>{t("about.rentB")}</b>
          {t("about.rent")}
        </p>
        <dl className="num">
          <dt>{t("about.files")}</dt>
          <dd>{fmt.num(meta.files_good)}</dd>
          <dt>{t("about.units")}</dt>
          <dd>{fmt.num(meta.units)}</dd>
          <dt>{t("about.placed")}</dt>
          <dd>
            {coverage != null ? (
              t("about.placedOf", { a: meta.street_units_mapped ?? 0, b: meta.street_units_total ?? 0, p: `${coverage}%` })
            ) : (
              <span className="nodata">{t("common.noData")}</span>
            )}
          </dd>
        </dl>
      </section>

      <FootAbout />

      <p className="about-plan">{plan === "teams" ? t("about.planTeams") : t("about.planFree")}</p>

      <section className="about-sources">
        <h3>{t("about.sourcesH")}</h3>
        <p>{t("about.gov")}</p>
        <p>
          {t("about.lists", { from, to })}
          {rent
            ? t("about.rentSources", {
                since: fmt.month(rent.since),
                collected: fmt.month(rent.listings_collected),
                period: getLang() === "zh" ? rent.area_period.replace(/^(\d{4})-Q(\d)$/, "$1年第$2季") : rent.area_period.replace("-", " "),
              })
            : ""}
          {t("about.openrice")}
        </p>
        <p>{t("about.osm")}</p>
      </section>
    </div>
  );
}

/** About: how the footfall estimate is made, and how well it does district by district */
function FootAbout() {
  const t = useT();
  const lang = useLang();
  const [m, setM] = useState<FootMeta | null>(null);
  useEffect(() => {
    loadFootMeta().then(setM, () => setM(null));
  }, []);
  const agree = (v: number | null) => (v == null ? <span className="nodata">{t("common.noData")}</span> : v.toFixed(2));
  return (
    <section className="about-foot">
      <h3>{t("foot.aboutH")}</h3>
      <p>{t("foot.about1")}</p>
      <p>{t("foot.about2")}</p>
      {m && m.areas.length > 0 && (
        <table className="ff-agree num">
          <thead>
            <tr>
              <th scope="col">{t("foot.aboutDistrict")}</th>
              <th scope="col">{t("foot.aboutAgree")}</th>
              <th scope="col">{t("foot.aboutChecked")}</th>
            </tr>
          </thead>
          <tbody>
            {m.areas.map((a) => (
              <tr key={a.id}>
                <th scope="row">{lang === "zh" ? a.tc || a.en : a.en}</th>
                <td>{agree(a.agree100)}</td>
                <td>{a.checked == null ? <span className="nodata">{t("common.noData")}</span> : fmt.pct(a.checked)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
