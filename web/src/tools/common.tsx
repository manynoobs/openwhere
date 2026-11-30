import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { prefersReducedMotion } from "../motion/spring";
import { FEATURES, openTeams, usePlan, type Feature } from "../plan";
import type { ToolContext } from "./types";
import { fmt, tMaybe, useT } from "../i18n";
import "./tools.css";

// Small helpers and the shared pieces every tool is built from (styles in tools.css). Use these rather
// than a tool's own version, so a heading, a figure, a row or a disclosure looks and behaves the same
// in every tool.

export type DataState<T> =
  | { status: "loading" }
  | { status: "missing" } // the file is not there (yet)
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

/** load a data file once; a 404 is "missing", not an error */
export function useToolData<T>(ctx: ToolContext, file: string): DataState<T> {
  const [state, setState] = useState<DataState<T>>({ status: "loading" });
  useEffect(() => {
    let live = true;
    ctx
      .loadData<T>(file)
      .then((data) => live && setState(data == null ? { status: "missing" } : { status: "ready", data }))
      .catch((e: Error) => live && setState({ status: "error", message: e.message }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);
  return state;
}

/** the calm line a tool shows while its data loads, is missing or failed */
export function DataNote<T>({ state, missing }: { state: DataState<T>; missing: ReactNode }) {
  const t = useT();
  if (state.status === "loading") return <p className="t-empty">{t("common.loading")}</p>;
  if (state.status === "missing") return <p className="t-empty">{missing}</p>;
  if (state.status === "error") return <p className="t-empty">{t("common.loadError", { message: state.message })}</p>;
  return null;
}

/** "2026-11-24" -> "24 Nov 2026" / "2026年11月24日" */
export const dayMonthYear = (iso: string) => fmt.day(iso);

const Chevron = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m4.5 2.5 3.5 3.5-3.5 3.5" />
  </svg>
);

/** the name of what a tool is showing (a brand, an area), with up to two quiet lines under it */
export function Title({ main, second, lines }: { main: ReactNode; second?: ReactNode; lines?: ReactNode[] }) {
  return (
    <header className="t-title">
      <h3>
        {main}
        {second && <span>{second}</span>}
      </h3>
      {lines?.filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
    </header>
  );
}

/** the headline: one big figure and what it counts, with an optional second line */
export function Figure({ n, label, sub }: { n: ReactNode; label: ReactNode; sub?: ReactNode }) {
  return (
    <p className="t-figure">
      <span className="t-big num">{n}</span>
      <span className="t-fig-tx">
        {label}
        {sub != null && sub !== "" && <small className="num">{sub}</small>}
      </span>
    </p>
  );
}

/** one group: a heading and its content, with a hairline above */
export function Group({ title, children, className }: { title: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section className={`t-group${className ? ` ${className}` : ""}`} aria-labelledby={id}>
      <h4 className="t-h" id={id}>
        {title}
      </h4>
      {children}
    </section>
  );
}

/** the one footnote style: what a figure counts */
export const Note = ({ children, className }: { children: ReactNode; className?: string }) => (
  <p className={`t-note${className ? ` ${className}` : ""}`}>{children}</p>
);

/** the one line for "nothing here" and unknowns */
export const Empty = ({ children }: { children: ReactNode }) => <p className="t-empty">{children}</p>;

/** "No data", wherever a value is unknown */
export const NoData = () => {
  const t = useT();
  return <span className="nodata">{t("common.noData")}</span>;
};

/**
 * Secondary detail behind a row with a chevron. Uncontrolled unless `open` is given; `onToggle`
 * reports the user's own opening and closing (for the address bar).
 */
export function Disclosure(p: { title: ReactNode; aside?: ReactNode; open?: boolean; onToggle?: (open: boolean) => void; children: ReactNode; className?: string }) {
  return (
    <details
      className={`t-disc${p.className ? ` ${p.className}` : ""}`}
      open={p.open}
      onToggle={(e) => {
        const o = (e.currentTarget as HTMLDetailsElement).open;
        if (p.onToggle && o !== p.open) p.onToggle(o);
      }}
    >
      <summary>
        <span>{p.title}</span>
        {p.aside != null && <small className="num">{p.aside}</small>}
        <Chevron />
      </summary>
      <div className="t-disc-body">{p.children}</div>
    </details>
  );
}

/** the disclosure every tool ends with: sources, dates and definitions, one point per line */
export function HowCounted({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <Disclosure title={t("common.howCounted")}>
      <ul className="t-how">{children}</ul>
    </Disclosure>
  );
}

/** "Show all 156" / "Show fewer", the one way a list grows */
export function ShowMore({ total, shown, all, onToggle, controls }: { total: number; shown: number; all: boolean; onToggle: () => void; controls?: string }) {
  const t = useT();
  if (total <= shown && !all) return null;
  return (
    <button type="button" className="linkbtn t-more num" aria-expanded={all} aria-controls={controls} onClick={onToggle}>
      {all ? t("common.showFewer") : t("common.showAll", { n: total })}
    </button>
  );
}

/**
 * A native select that is only as wide as its chosen option: the visible text is a span, and the
 * select sits invisibly over it, so the platform's own picker opens on click or tap.
 * `look`: "inline" inside a sentence, "chip" in a row of filters.
 */
export function Pick({ value, label, look, on, onChange, children, aria }: {
  value: string;
  label: string;
  look: "inline" | "chip";
  /** chip form: a value other than the default is chosen */
  on?: boolean;
  aria: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <span className={`pick ${look}${on ? " on" : ""}`}>
      <span className="pick-text">{label}</span>
      <select value={value} aria-label={aria} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
    </span>
  );
}

/** a search field inside a tool, the sidebar search's look */
export function SearchField(p: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
  compact?: boolean;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> };
}) {
  const t = useT();
  return (
    <div className={`t-search${p.compact ? " compact" : ""}`}>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" />
      </svg>
      <input
        type="search"
        aria-label={p.label}
        autoComplete="off"
        spellCheck={false}
        placeholder={p.placeholder}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && p.value) {
            e.preventDefault();
            e.stopPropagation();
            p.onChange("");
          }
        }}
        {...p.inputProps}
      />
      {p.value && (
        <button type="button" className="clear" aria-label={t("common.clear")} onClick={() => p.onChange("")}>
          <svg width="8" height="8" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="m2 2 6 6M8 2 2 8" />
          </svg>
        </button>
      )}
    </div>
  );
}

// ---- plans ---------------------------------------------------------------------------------------------

/** the small lock glyph, drawn in the interface stroke */
export const LockGlyph = ({ size = 12 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="9" width="10" height="7.5" rx="1.8" />
    <path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.6 0V9" />
  </svg>
);

/** the quiet "Teams" label with its lock, beside a locked control */
export const TeamsMark = () => {
  const t = useT();
  return (
    <span className="t-teams">
      <LockGlyph />
      {t("common.teams")}
    </span>
  );
};

/**
 * A feature the visitor's plan does not include: its heading stays, with one sentence on what it
 * answers and a quiet "Teams" label; a tap opens the Teams sheet. When the plan includes it, the real
 * feature (children) shows instead. `reveal` scrolls it into view, for a link that asked for it.
 * The parent must also not run the feature's own work (map overlays, loading) while it is locked.
 */
export function Locked({ feature, title, says, reveal, children }: { feature: Feature; title?: ReactNode; says?: ReactNode; reveal?: boolean; children?: ReactNode }) {
  const { can } = usePlan();
  useT();
  const allowed = can(feature);
  const row = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!reveal || allowed) return;
    // after the tool has slid in and laid out; scroll only the sidebar's own scroller
    const t = window.setTimeout(() => {
      const el = row.current;
      const sc = el?.closest<HTMLElement>(".sb-layer");
      if (!el || !sc) return;
      const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - sc.clientHeight / 3;
      sc.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }, 450);
    return () => window.clearTimeout(t);
  }, [reveal, allowed]);
  if (allowed) return <>{children}</>;
  const f = FEATURES[feature];
  return (
    <section className="t-locked" data-feature={feature}>
      <button type="button" ref={row} className="t-locked-row" aria-haspopup="dialog" onClick={() => openTeams(feature)}>
        <span className="t-locked-tx">
          <b>{title ?? tMaybe(`plan.${feature}.title`, f.title)}</b>
          <small>{says ?? tMaybe(`plan.${feature}.says`, f.says)}</small>
        </span>
        <TeamsMark />
      </button>
    </section>
  );
}
