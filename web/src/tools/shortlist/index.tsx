import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { shortAddress } from "../../components/Search";
import { dayMonthYear, Locked } from "../common";
import { usePlan } from "../../plan";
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
        <p className="t-empty">Nothing saved yet. Check a spot on the map or open a shop, save it, and it appears here to compare with others.</p>
        <button className="btn primary" onClick={() => ctx.openTool("site")}>
          <Icon name="target" size={16} />
          Start a site check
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
            {items.length} {items.length === 1 ? "site" : "sites"}
            {limit != null && items.length <= limit ? ` of ${limit}` : ""}, saved on this device.
            <br />
            {sel.length < 2 ? "Select two to five to compare." : `${sel.length} selected to compare.`}
          </p>
          <button ref={compareBtn} className="btn primary" disabled={sel.length < 2} onClick={() => setComparing(true)}>
            <Icon name="compare" size={16} />
            Compare
          </button>
        </div>
      ) : (
        <div className="sl-bar">
          <p className="sl-count num">
            {items.length} {items.length === 1 ? "site" : "sites"}
            {limit != null && items.length <= limit ? ` of ${limit}` : ""}, saved on this device.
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
      {limit != null && items.length >= limit && <Locked feature="shortlist.more" title={`More than ${NUM[limit] ?? limit} sites`} says={`The free shortlist keeps ${limit} sites. Teams keeps every candidate site you are weighing.`} />}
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
      <label className="sl-check" title={canCheck ? "Select to compare" : "Up to five sites can be compared"}>
        <input type="checkbox" checked={checked} disabled={!canCheck} onChange={(e) => onCheck(e.target.checked)} aria-label={`Compare ${item.label}`} />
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
            aria-label="Site name"
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") (e.preventDefault(), setName(item.label), e.currentTarget.blur());
            }}
          />
          <button className="sl-icon" onClick={show} aria-label={`Show ${item.label} on the map`} title="Show on the map">
            <Icon name="places" size={16} />
          </button>
          <button className="sl-icon" onClick={() => ctx.shortlist.remove(item.key)} aria-label={`Remove ${item.label}`} title="Remove">
            <Icon name="close" size={14} />
          </button>
        </div>
        <textarea
          className="sl-note"
          rows={1}
          value={note}
          placeholder="Add a note"
          aria-label={`Note for ${item.label}`}
          onChange={(e) => setNote(e.target.value)}
          onBlur={commitNote}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), e.currentTarget.blur());
            if (e.key === "Escape") (e.preventDefault(), setNote(item.note ?? ""), e.currentTarget.blur());
          }}
        />
        <p className="sl-meta num">
          {item.kind === "unit" ? "Shopfront" : `Spot, ${item.radius ?? 200} m`} · saved {dayMonthYear(item.added.slice(0, 10))} ·{" "}
          <button className="linkbtn" onClick={open}>
            {item.kind === "unit" ? "Open shop" : "Open in Site check"}
          </button>
        </p>
      </div>
    </li>
  );
}

const tool: ToolDef = {
  id: "shortlist",
  title: "Shortlist",
  summary: "Saved candidate sites side by side, to print or export",
  icon: "M6 3.5h8a1 1 0 0 1 1 1v12l-5-3.2-5 3.2v-12a1 1 0 0 1 1-1z",
  Component: Shortlist,
};
export default tool;
