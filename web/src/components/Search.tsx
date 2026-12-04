import { useEffect, useMemo, useRef, useState } from "react";
import { loadSearch } from "../data";
import { normName, type SearchRow } from "../types";
import { PinMark } from "./PinMark";
import { Icon, PathIcon } from "./Icon";
import { useLang, useT } from "../i18n";
import { shortAddress, titleCase } from "../address";
import { looksLikeQuestion } from "../ask/ask";

const norm = normName;
/** a folded map, for the Ask the map row */
const MAP_ICON = "M3.5 6 8 3.5l4 2.5 4.5-2.5v10.5L12 16.5 8 14l-4.5 2.5zM8 3.5V14M12 6v10.5";

interface Props {
  district: string;
  onPick: (row: SearchRow) => void;
  /** results are showing (the sidebar hides its views behind them) */
  onActive?: (on: boolean) => void;
  onFocusField?: () => void;
  /** Ask the map: when set, a row under the results (first when the text reads like a question) asks it */
  onAsk?: (q: string) => void;
}

export function Search({ district, onPick, onActive, onFocusField, onAsk }: Props) {
  const t = useT();
  const lang = useLang();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<SearchRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const keyed = useRef<{ row: SearchRow; key: string }[]>([]);

  const ensure = () => {
    if (rows) return;
    loadSearch().then((r) => {
      keyed.current = r.map((row) => ({ row, key: norm(`${row[1]} ${row[2]} ${row[3]}`) }));
      setRows(r);
    });
  };

  const results = useMemo(() => {
    const terms = q.trim().split(/\s+/).map(norm).filter(Boolean);
    if (!terms.length || !rows) return [];
    const hits = keyed.current.filter(({ key }) => terms.every((t) => key.includes(t)));
    // street-level and higher-change units first, then shorter addresses
    hits.sort((a, b) => b.row[4] - a.row[4] || a.row[1].length - b.row[1].length);
    return hits.slice(0, 8).map((h) => h.row);
  }, [q, rows]);

  useEffect(() => setActive(0), [q]);

  // Ask the map's row: with the address results, first when the text reads like a question
  const canAsk = !!onAsk && q.trim().length >= 2;
  const askFirst = canAsk && looksLikeQuestion(q);
  const askAt = !canAsk ? -1 : askFirst ? 0 : results.length;
  const offset = askFirst ? 1 : 0;
  const count = results.length + (canAsk ? 1 : 0);
  const ask = () => {
    if (!onAsk) return;
    onAsk(q.trim());
    setOpen(false);
    input.current?.blur();
  };

  // "/" focuses search, as in most map apps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !document.activeElement?.closest("input, textarea, select, [contenteditable], [role=dialog], [role=menu]")) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (row: SearchRow) => {
    input.current?.focus({ preventScroll: true });
    onPick(row);
    setOpen(false);
  };

  const showList = open && q.trim().length > 0;
  const askRow = canAsk ? (
    <li key="ask">
      <button id="search-option-ask" className="ask-row" role="option" aria-selected={active === askAt} onMouseDown={(e) => e.preventDefault()} onClick={ask}>
        <span className="ask-ic" aria-hidden="true">
          <PathIcon d={MAP_ICON} size={17} />
        </span>
        <span style={{ minWidth: 0 }}>
          <div className="r-title">{t("ask.label")}</div>
          <div className="r-sub">{t("ask.rowHint")}</div>
        </span>
      </button>
    </li>
  ) : null;
  useEffect(() => onActive?.(showList), [showList, onActive]);
  return (
    <div className="search" role="search" onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
    }}>
      <div className="search-field">
        <Icon name="search" size={17} />
        <input
          ref={input}
          value={q}
          placeholder={t("search.placeholder")}
          aria-label={t("search.aria", { district })}
          aria-expanded={showList}
          aria-controls={showList ? "search-results" : undefined}
          aria-activedescendant={showList ? (active === askAt ? "search-option-ask" : results[active - offset] ? `search-option-${results[active - offset][0]}` : undefined) : undefined}
          role="combobox"
          onFocus={() => {
            ensure();
            setOpen(true);
            onFocusField?.();
          }}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { setOpen(true); setActive((a) => Math.min(a + 1, Math.max(0, count - 1))); }
            else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
            else if (e.key === "Enter" && active === askAt) ask();
            else if (e.key === "Enter" && results[active - offset]) pick(results[active - offset]);
            else if (e.key === "Escape") (e.preventDefault(), setOpen(false));
            else return;
            e.preventDefault();
          }}
        />
        {q && (
          <button className="clear" aria-label={t("search.clear")} onMouseDown={(e) => e.preventDefault()} onClick={() => setQ("")}>
            <Icon name="x" size={14} />
          </button>
        )}
      </div>
      {showList && (
        <ul className="results" id="search-results" role="listbox" onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            input.current?.focus();
            setOpen(false);
          }
        }}>
          {askFirst && askRow}
          {!rows && <li className="empty">{t("search.loading")}</li>}
          {rows && results.length === 0 && !askFirst && <li className="empty">{t("search.none", { q: q.trim() })}</li>}
          {results.map((r, i) => (
            <li key={r[0]}>
              <button id={`search-option-${r[0]}`} role="option" aria-selected={i + offset === active} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)}>
                <PinMark n={r[4]} size={20} />
                <span style={{ minWidth: 0 }}>
                  {lang === "zh" && r[2] ? (
                    <>
                      <div className="r-title">{r[2]}</div>
                      <div className="r-sub">{shortAddress(r[1])}</div>
                    </>
                  ) : (
                    <>
                      <div className="r-title">{shortAddress(r[1])}</div>
                      <div className="r-sub">{r[2] || r[3].split(" | ")[0]}</div>
                    </>
                  )}
                </span>
              </button>
            </li>
          ))}
          {canAsk && !askFirst && askRow}
        </ul>
      )}
    </div>
  );
}

// the address helpers live in address.ts (no React, so a node check can load them)
export { shortAddress, titleCase };
