import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { brandName, fmt, searchBrands, type Brand, type SearchIndex } from "./model";

// A search field over every brand, with its results as a keyboard-navigable list beneath it.
// Used for the main search and, smaller, for picking a second brand.

export function BrandSearch(p: {
  ix: SearchIndex;
  query: string;
  onQuery: (q: string) => void;
  onPick: (b: Brand) => void;
  placeholder: string;
  exclude?: string;
  /** results shown before "Show all" */
  limit?: number;
  compact?: boolean;
  label: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const [active, setActive] = useState(0);
  const [all, setAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchBrands(p.ix, p.query, p.exclude), [p.ix, p.query, p.exclude]);
  const limit = p.limit ?? 30;
  const shown = all ? results : results.slice(0, limit);
  const open = p.query.trim() !== "";
  const a = Math.min(active, Math.max(0, shown.length - 1));

  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && shown.length) {
      e.preventDefault();
      setActive((a + 1) % shown.length);
    } else if (e.key === "ArrowUp" && shown.length) {
      e.preventDefault();
      setActive((a - 1 + shown.length) % shown.length);
    } else if (e.key === "Enter" && shown[a]) {
      e.preventDefault();
      p.onPick(shown[a]);
    } else if (e.key === "Escape" && p.query) {
      e.preventDefault();
      p.onQuery("");
    }
  };

  return (
    <div className={`br-search${p.compact ? " compact" : ""}`}>
      <div className="search-field">
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-label={p.label}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && shown[a] ? `${id}-${a}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder={p.placeholder}
          value={p.query}
          autoFocus={p.autoFocus}
          onChange={(e) => {
            p.onQuery(e.target.value);
            setActive(0);
            setAll(false);
          }}
          onKeyDown={key}
        />
        {p.query && (
          <button
            type="button"
            className="clear"
            aria-label="Clear"
            onClick={() => {
              p.onQuery("");
              input.current?.focus();
            }}
          >
            <svg width="8" height="8" viewBox="0 0 10 10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="m2 2 6 6M8 2 2 8" />
            </svg>
          </button>
        )}
      </div>
      {open && (
        <>
          <ul className="br-rows br-results" id={`${id}-list`} role="listbox" aria-label="Brands">
            {shown.map((b, i) => (
              <li key={b.k} role="presentation">
                <BrandRow b={b} id={`${id}-${i}`} active={i === a} onPick={() => p.onPick(b)} option />
              </li>
            ))}
          </ul>
          {!results.length && <p className="br-empty">No brand by that name. Brands here have three or more branches.</p>}
          {results.length > shown.length && (
            <button type="button" className="linkbtn br-more" onClick={() => setAll(true)}>
              Show all {fmt(results.length)}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function BrandRow(p: { b: Brand; onPick: () => void; active?: boolean; id?: string; option?: boolean; pressed?: boolean }) {
  const { b } = p;
  const first = b.tc || b.en || b.k;
  const second = b.tc && b.en ? b.en : "";
  return (
    <button
      type="button"
      id={p.id}
      role={p.option ? "option" : undefined}
      aria-selected={p.option ? p.active : undefined}
      aria-pressed={p.pressed}
      aria-label={`${brandName(b)}, ${b.now} branches listed now`}
      className="br-row"
      tabIndex={p.option ? -1 : undefined}
      onMouseDown={p.option ? (e) => e.preventDefault() : undefined}
      onClick={p.onPick}
    >
      <span className="br-row-name">
        <span>{first}</span>
        {second && <small>{second}</small>}
      </span>
      <span className="br-row-n num">
        {fmt(b.now)}
        <small>now</small>
      </span>
    </button>
  );
}
