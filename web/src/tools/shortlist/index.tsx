import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { shortAddress } from "../../components/Search";
import { Locked } from "../common";
import { usePlan } from "../../plan";
import { fmt, getLang, t, useT } from "../../i18n";
import type { FactSite } from "../site/facts";
import { streetPart } from "../site/metrics";
import type { ShortlistItem, ToolDef, ToolProps } from "../types";
import { CompareSheet } from "./CompareSheet";
import "./shortlist.css";

// Shortlist: the candidate sites saved on this device, each with a name and a note; two to five of
// them side by side in Compare. #tool=shortlist&compare=<key>|<key> reopens a comparison.

const MAX = 5;
const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const SEP = "|";

const siteParam = (x: ShortlistItem) => `${x.lon.toFixed(5)},${x.lat.toFixed(5)},${x.radius ?? 200}${x.cuisine ? `,${x.cuisine}` : ""}`;

function Shortlist({ ctx }: ToolProps) {
  useT();
  const { items } = ctx.shortlist;
  // Compare (with its Print and CSV) and more than the Free number of sites are Teams features in
  // the default plans.json. Sites saved past the limit (on Teams, before locking) stay listed.
  const { can } = usePlan();
  const canCompare = can("shortlist.compare");
  const asked = (ctx.params.compare ?? "").split(SEP).filter((k) => items.some((x) => x.key === k));
  const fromHash = canCompare ? asked : [];
  const [sel, setSel] = useState<string[]>(() =>
    fromHash.length >= 2 ? fromHash : items.length >= 2 && items.length <= MAX ? items.map((x) => x.key) : [],
  );
  const [comparing, setComparing] = useState(fromHash.length >= 2);
  const compareBtn = useRef<HTMLButtonElement>(null);
  const chosen = items.filter((x) => sel.includes(x.key));
  const number = (key: string) => items.findIndex((x) => x.key === key) + 1;

  // a removed site leaves the selection
  useEffect(() => {
    setSel((s) => s.filter((k) => items.some((x) => x.key === k)));
  }, [items]);

  // the address bar holds an open comparison
  useEffect(() => {
    if (!canCompare) return; // a shared comparison link stays as it came while Compare is locked
    const want = comparing ? chosen.map((x) => x.key).join(SEP) : "";
    if ((ctx.params.compare ?? "") !== want) ctx.setParams(want ? { compare: want } : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comparing, canCompare, chosen.map((x) => x.key).join(SEP)]);
  useEffect(() => {
    if (comparing && (chosen.length < 2 || !canCompare)) setComparing(false);
  }, [comparing, chosen.length, canCompare]);

  // the saved sites on the map, numbered as in the list
  const fc = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: items.map((x, i) => ({ type: "Feature", properties: { n: String(i + 1) }, geometry: { type: "Point", coordinates: [x.lon, x.lat] } })),
    }),
    [items],
  );
  useEffect(() => {
    if (!items.length) return ctx.map.setOverlay("shortlist", null);
    ctx.map.setOverlay("shortlist", fc, { circle: { radius: 7 }, label: { field: "n", size: 13 } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fc, ctx.map]);
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !items.length) return;
    fitted.current = true;
    ctx.map.fitBounds(items.map((x) => [x.lon, x.lat] as [number, number]), { maxZoom: 16 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  if (!items.length)
    return (
      <div className="sl-empty">
        <p className="t-empty">{t("shortlist.empty")}</p>
        <button className="btn primary" onClick={() => ctx.openTool("site")}>
          <Icon name="target" size={16} />
          {t("shortlist.start")}
        </button>
      </div>
    );

  const limit = ctx.shortlist.limit;
  const sites: FactSite[] = chosen.map((x) => {
    const u = x.unitId != null ? ctx.unitById.get(x.unitId) : undefined;
    return {
      label: x.label,
      where: u ? streetPart(shortAddress(u.en)) : `${x.lat.toFixed(5)}, ${x.lon.toFixed(5)}`,
      lon: x.lon,
      lat: x.lat,
      cuisine: x.cuisine ?? (u?.cu && u.cu !== "unknown" ? u.cu : ""),
      unitId: x.unitId,
      note: x.note || undefined,
      n: number(x.key),
    };
  });

  return (
    <>
      {canCompare ? (
        <div className="sl-bar">
          <p className="sl-count num">
            {t("shortlist.count", { n: items.length, of: limit != null && items.length <= limit ? t("shortlist.countOf", { limit }) : "" })}
            <br />
            {sel.length < 2 ? t("shortlist.selectHint") : t("shortlist.selected", { n: sel.length })}
          </p>
          <button ref={compareBtn} className="btn primary" disabled={sel.length < 2} onClick={() => setComparing(true)}>
            <Icon name="compare" size={16} />
            {t("shortlist.compare")}
          </button>
        </div>
      ) : (
        <div className="sl-bar">
          <p className="sl-count num">
            {t("shortlist.count", { n: items.length, of: limit != null && items.length <= limit ? t("shortlist.countOf", { limit }) : "" })}
          </p>
        </div>
      )}
      <ul className={`sl-list${canCompare ? "" : " nocheck"}`}>
        {items.map((x, i) => (
          <Row
            key={x.key}
            ctx={ctx}
            item={x}
            n={i + 1}
            selectable={canCompare}
            checked={sel.includes(x.key)}
            canCheck={sel.includes(x.key) || sel.length < MAX}
            onCheck={(on) => setSel((s) => (on ? [...s, x.key] : s.filter((k) => k !== x.key)))}
          />
        ))}
      </ul>
      {limit != null && items.length >= limit && <Locked feature="shortlist.more" title={t("shortlist.moreTitle", { n: getLang() === "zh" ? String(limit) : NUM[limit] ?? String(limit) })} says={t("shortlist.moreSays", { n: limit })} />}
      <Locked feature="shortlist.compare" reveal={asked.length >= 2} />
      {comparing && canCompare && chosen.length >= 2 && (
        <CompareSheet
          ctx={ctx}
          sites={sites}
          numbers={sites.map((s) => s.n!)}
          onClose={() => {
            setComparing(false);
            compareBtn.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

function Row({ ctx, item, n, selectable, checked, canCheck, onCheck }: { ctx: ToolProps["ctx"]; item: ShortlistItem; n: number; selectable: boolean; checked: boolean; canCheck: boolean; onCheck: (on: boolean) => void }) {
  const t = useT();
  const [name, setName] = useState(item.label);
  const [note, setNote] = useState(item.note ?? "");
  useEffect(() => setName(item.label), [item.label]);
  useEffect(() => setNote(item.note ?? ""), [item.note]);
  const commitName = () => {
    const v = name.trim();
    if (!v) return setName(item.label);
    if (v !== item.label) ctx.shortlist.update(item.key, { label: v });
  };
  const commitNote = () => {
    const v = note.trim();
    if (v !== (item.note ?? "")) ctx.shortlist.update(item.key, { note: v });
  };
  const show = () => ctx.map.flyTo(item.lon, item.lat, { zoom: 17 });
  const open = () => (item.unitId != null ? ctx.openUnit(item.unitId) : ctx.openTool("site", { site: siteParam(item) }));
  return (
    <li className={`sl-item${checked && selectable ? " on" : ""}`}>
      {selectable && (
      <label className="sl-check" title={canCheck ? t("shortlist.selectTitle") : t("shortlist.maxTitle")}>
        <input type="checkbox" checked={checked} disabled={!canCheck} onChange={(e) => onCheck(e.target.checked)} aria-label={t("shortlist.compareAria", { label: item.label })} />
        <span aria-hidden="true" />
      </label>
      )}
      <div className="sl-main">
        <div className="sl-top">
          <span className="sl-n num" aria-hidden="true">
            {n}
          </span>
          <input
            className="sl-name"
            value={name}
            aria-label={t("shortlist.siteName")}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") (e.preventDefault(), setName(item.label), e.currentTarget.blur());
            }}
          />
          <button className="sl-icon" onClick={show} aria-label={t("shortlist.showAria", { label: item.label })} title={t("shortlist.show")}>
            <Icon name="places" size={16} />
          </button>
          <button className="sl-icon" onClick={() => ctx.shortlist.remove(item.key)} aria-label={t("shortlist.removeAria", { label: item.label })} title={t("shortlist.remove")}>
            <Icon name="close" size={14} />
          </button>
        </div>
        <textarea
          className="sl-note"
          rows={1}
          value={note}
          placeholder={t("shortlist.addNote")}
          aria-label={t("shortlist.noteAria", { label: item.label })}
          onChange={(e) => setNote(e.target.value)}
          onBlur={commitNote}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), e.currentTarget.blur());
            if (e.key === "Escape") (e.preventDefault(), setNote(item.note ?? ""), e.currentTarget.blur());
          }}
        />
        <p className="sl-meta num">
          {item.kind === "unit" ? t("shortlist.shopfront") : t("shortlist.spot", { r: String(item.radius ?? 200) })} · {t("shortlist.savedOn", { date: fmt.day(item.added.slice(0, 10)) })} ·{" "}
          <button className="linkbtn" onClick={open}>
            {item.kind === "unit" ? t("shortlist.openShop") : t("shortlist.openSite")}
          </button>
        </p>
      </div>
    </li>
  );
}

const tool: ToolDef = {
  id: "shortlist",
  get title() {
    return t("tool.shortlist");
  },
  get summary() {
    return t("shortlist.summary");
  },
  icon: "M6 3.5h8a1 1 0 0 1 1 1v12l-5-3.2-5 3.2v-12a1 1 0 0 1 1-1z",
  Component: Shortlist,
};
export default tool;
