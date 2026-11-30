import { useEffect } from "react";
import { DataNote, dayMonthYear, useToolData } from "../common";
import type { ToolDef, ToolProps } from "../types";

// Placeholder until the Brands tool lands: reads brands.json (docs/chains-spec.md) if it is there.

interface BrandsFile {
  generated: string;
  min_branches: number;
  brands: { k: string; en: string; tc: string; now: number; ever: number; branches: [number, string, string | null, string][] }[];
}

function Brands({ ctx }: ToolProps) {
  const state = useToolData<BrandsFile>(ctx, "brands.json");
  const pick = ctx.params.brand ?? "";
  const brand = state.status === "ready" ? state.data.brands.find((b) => b.k === pick) : undefined;

  // a chosen brand: branches listed now as pins, branches no longer listed as rings
  useEffect(() => {
    if (!brand) return ctx.map.highlight(null);
    const now = brand.branches.filter((b) => b[2] == null).map((b) => b[0]);
    const gone = brand.branches.filter((b) => b[2] != null).map((b) => b[0]);
    ctx.map.highlight({ primary: now, secondary: gone });
    const pts = brand.branches.map((b) => ctx.unitById.get(b[0])).filter((u) => u?.lon != null).map((u) => [u!.lon!, u!.lat!] as [number, number]);
    ctx.map.fitBounds(pts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand]);

  if (state.status !== "ready") return <DataNote state={state} missing="Brand data has not been built yet." />;
  const { data } = state;
  return (
    <>
      <p className="tool-note">
        {data.brands.length.toLocaleString()} brands with {data.min_branches} or more branches, from records up to {dayMonthYear(data.generated)}.
      </p>
      <ul className="tool-list">
        {data.brands.slice(0, 12).map((b) => (
          <li key={b.k}>
            <button aria-pressed={b.k === pick} onClick={() => ctx.setParams(b.k === pick ? {} : { brand: b.k })}>
              <span>
                {b.tc || b.en}
                {b.tc && b.en && <small>{b.en}</small>}
              </span>
              <span className="num">{b.now} now</span>
            </button>
          </li>
        ))}
      </ul>
    </>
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
