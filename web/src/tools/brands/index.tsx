import { useEffect, useMemo, useState } from "react";
import { DataNote, useToolData } from "../common";
import type { ToolDef, ToolProps } from "../types";
import { BrandView } from "./BrandView";
import { buildIndex, type AreasFile, type BrandsFile } from "./model";
import { BrandRow, BrandSearch } from "./Picker";
import "./brands.css";

// Brands: where a chain is, how its network moved since 2016, and where it is not.
// Address bar: #tool=brands&brand=<key>[&area=d:<code>|s:<id>][&seg=gone][&vs=<key>][&show=notin|compare][&min=100][&also=<key>]

function Brands({ ctx }: ToolProps) {
  const state = useToolData<BrandsFile>(ctx, "brands.json");
  const areas = useToolData<AreasFile>(ctx, "areas.json");
  const [query, setQuery] = useState("");
  const data = state.status === "ready" ? state.data : null;
  const ix = useMemo(() => (data ? buildIndex(data.brands) : null), [data]);
  const byKey = useMemo(() => new Map((data?.brands ?? []).map((b) => [b.k, b])), [data]);
  const brand = ctx.params.brand ? byKey.get(ctx.params.brand) : undefined;

  // nothing chosen: the map shows every shop as usual
  useEffect(() => {
    if (!brand) {
      ctx.map.highlight(null);
      ctx.map.setOverlay("brands-vs", null);
      ctx.map.setOverlay("brands-notin", null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand]);

  if (!data || !ix) return <DataNote state={state} missing="Brand data has not been built yet." />;

  const open = (k: string) => {
    setQuery("");
    ctx.setParams({ brand: k });
    ctx.setSheet("half");
  };

  return (
    <div className="br">
      <BrandSearch
        ix={ix}
        query={query}
        onQuery={setQuery}
        onPick={(b) => open(b.k)}
        placeholder="Brand name, English or Chinese"
        label="Find a brand"
      />
      {query.trim() ? null : brand ? (
        <BrandView key={brand.k} ctx={ctx} file={data} brand={brand} byKey={byKey} ix={ix} areas={areas.status === "ready" ? areas.data : null} />
      ) : ctx.params.brand ? (
        <p className="tool-note">No brand “{ctx.params.brand}” in the current data.</p>
      ) : (
        <Start file={data} onPick={open} />
      )}
    </div>
  );
}

function Start({ file, onPick }: { file: BrandsFile; onPick: (k: string) => void }) {
  return (
    <section className="br-start">
      <h3 className="br-h">Most branches listed now</h3>
      <ul className="br-rows">
        {file.brands.slice(0, 12).map((b) => (
          <li key={b.k}>
            <BrandRow b={b} onPick={() => onPick(b.k)} />
          </li>
        ))}
      </ul>
      <p className="br-fine">
        {file.brands.length.toLocaleString("en-GB")} brands with {file.min_branches} or more branches since 2016, grouped by the
        name on the licence. Small groups can be unrelated shops sharing a name.
      </p>
    </section>
  );
}

const tool: ToolDef = {
  id: "brands",
  title: "Brands",
  summary: "Where a chain is, where it opened and where it stopped being listed",
  icon: "M3.5 8.5 5 4h10l1.5 4.5M3.5 8.5a2.2 2.2 0 0 0 4.3 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.3 0M5 10.5V16h10v-5.5M8.5 16v-3.5h3V16",
  Component: Brands,
};
export default tool;
