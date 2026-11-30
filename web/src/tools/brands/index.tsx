import { useEffect, useMemo, useState } from "react";
import { DataNote, Empty, Group, Note, useToolData } from "../common";
import type { ToolDef, ToolProps } from "../types";
import { BrandView } from "./BrandView";
import { buildIndex, type AreasFile, type BrandsFile } from "./model";
import { BrandRow, BrandSearch } from "./Picker";
import { t, useT } from "../../i18n";
import "./brands.css";

// Brands: where a chain is, how its network moved since 2016, and where it is not.
// Address bar: #tool=brands&brand=<key>[&area=d:<code>|s:<id>][&seg=gone][&vs=<key>][&show=notin|compare][&min=100][&also=<key>]

function Brands({ ctx }: ToolProps) {
  const t = useT();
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

  if (!data || !ix) return <DataNote state={state} missing={t("brands.missing")} />;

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
        placeholder={t("brands.searchPlaceholder")}
        label={t("brands.searchLabel")}
      />
      {query.trim() ? null : brand ? (
        <BrandView key={brand.k} ctx={ctx} file={data} brand={brand} byKey={byKey} ix={ix} areas={areas.status === "ready" ? areas.data : null} />
      ) : ctx.params.brand ? (
        <Empty>{t("brands.unknown", { k: ctx.params.brand })}</Empty>
      ) : (
        <Start file={data} onPick={open} />
      )}
    </div>
  );
}

function Start({ file, onPick }: { file: BrandsFile; onPick: (k: string) => void }) {
  const t = useT();
  return (
    <Group title={t("brands.mostBranches")} className="br-start">
      <ul className="t-rows">
        {file.brands.slice(0, 12).map((b) => (
          <li key={b.k}>
            <BrandRow b={b} onPick={() => onPick(b.k)} />
          </li>
        ))}
      </ul>
      <Note>
        {t("brands.startNote", { n: file.brands.length, min: file.min_branches })} {t("brands.smallGroup")}
      </Note>
    </Group>
  );
}

const tool: ToolDef = {
  id: "brands",
  get title() {
    return t("tool.brands");
  },
  get summary() {
    return t("brands.summary");
  },
  icon: "M3.5 8.5 5 4h10l1.5 4.5M3.5 8.5a2.2 2.2 0 0 0 4.3 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.3 0M5 10.5V16h10v-5.5M8.5 16v-3.5h3V16",
  Component: Brands,
};
export default tool;
