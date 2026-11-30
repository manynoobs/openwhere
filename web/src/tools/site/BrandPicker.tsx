import { useId, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { normName } from "../../types";
import type { Brand } from "./metrics";

// A compact brand field: type part of a name in English or Chinese, pick one of up to six matches.

export function BrandPicker({ brands, onPick, autoFocus }: { brands: Brand[]; onPick: (key: string) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => {
    const n = normName(q);
    if (!n) return [];
    const out: Brand[] = [];
    for (const b of brands) {
      if (normName(b.en).includes(n) || normName(b.tc).includes(n) || b.k.includes(n)) out.push(b);
      if (out.length >= 6) break;
    }
    return out;
  }, [q, brands]);
  const pick = (b: Brand) => {
    onPick(b.k);
    setQ("");
  };
  return (
    <div className="bp">
      <div className="search-field bp-field">
        <Icon name="search" size={16} />
        <input
          ref={input}
          autoFocus={autoFocus}
          value={q}
          placeholder="Your brand, English or Chinese"
          aria-label="Your brand"
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls={id}
          aria-activedescendant={hits.length ? `${id}-${sel}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(hits.length - 1, s + 1)));
            else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
            else if (e.key === "Enter" && hits[sel]) (e.preventDefault(), pick(hits[sel]));
            else if (e.key === "Escape") setQ("");
          }}
        />
      </div>
      {hits.length > 0 && (
        <ul className="bp-hits" id={id} role="listbox">
          {hits.map((b, i) => (
            <li key={b.k} role="option" id={`${id}-${i}`} aria-selected={i === sel}>
              <button type="button" onMouseEnter={() => setSel(i)} onClick={() => pick(b)}>
                <span>
                  {b.tc || b.en}
                  {b.tc && b.en && <small>{b.en}</small>}
                </span>
                <span className="num">{b.now} now</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {normName(q) && !hits.length && <p className="bp-none">No brand with three or more branches matches.</p>}
    </div>
  );
}
