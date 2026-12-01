import { useEffect, useMemo, useState } from "react";
import { DataNote, Empty, Group, Note, ShowMore, useToolData } from "../common";
import type { ToolDef, ToolProps } from "../types";
import type { CurrentBrand, RetailBrandsFile } from "../files";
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
  const retailState = useToolData<RetailBrandsFile>(ctx, "retail_brands.json");
  const retail = retailState.status === "ready" ? retailState.data : null;
  const areas = useToolData<AreasFile>(ctx, "areas.json");
  const [query, setQuery] = useState("");
  const data = state.status === "ready" ? state.data : null;
  const brands = useMemo<CurrentBrand[]>(() => [...(data?.brands ?? []), ...(retail?.brands ?? [])], [data, retail]);
  const ix = useMemo(() => buildIndex(brands), [brands]);
  const byKey = useMemo(() => new Map(brands.map((b) => [b.k, b])), [brands]);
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

  if (!data && !retail) return <DataNote state={retailState.status === "loading" ? retailState : state} missing={t("brands.missing")} />;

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
        <BrandView key={brand.k} ctx={ctx} retail={retail} file={data ?? { generated: "", min_branches: 3, hold_months: 3, brands: [] }} brand={brand} byKey={byKey} ix={ix} areas={areas.status === "ready" ? areas.data : null} />
      ) : ctx.params.brand ? (
        <>{(ctx.params.brand.startsWith("retail:") ? retailState : state).status === "loading" ? <Empty>{t("common.loading")}</Empty> : <Empty>{t("brands.unknown", { k: ctx.params.brand })}</Empty>}</>
      ) : (
        <Start file={data} retail={retail} onPick={open} />
      )}
    </div>
  );
}

function Start({ file, retail, onPick }: { file: BrandsFile | null; retail: RetailBrandsFile | null; onPick: (k: string) => void }) {
  const t = useT();
  const [allRetail, setAllRetail] = useState(false);
  const first = 5;
  return (
    <>
      {retail && (
        <Group title={t("brands.retailBrands")} className="br-start">
          <ul className="t-rows">
            {(allRetail ? retail.brands : retail.brands.slice(0, first)).map((b) => (
              <li key={b.k}><BrandRow b={b} onPick={() => onPick(b.k)} /></li>
            ))}
          </ul>
          <ShowMore total={retail.brands.length} shown={first} all={allRetail} onToggle={() => setAllRetail(!allRetail)} />
        </Group>
      )}
    {file && <Group title={t("brands.mostBranches")} className="br-start">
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
    </Group>}
    </>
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
