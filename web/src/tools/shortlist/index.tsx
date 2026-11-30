import { Icon } from "../../components/Icon";
import type { ToolDef, ToolProps } from "../types";

// Placeholder until the Shortlist tool lands: lists the saved sites from ctx.shortlist.

function Shortlist({ ctx }: ToolProps) {
  const { items } = ctx.shortlist;
  if (!items.length)
    return <p className="tool-note">Nothing saved yet. Use Save to shortlist on a shop’s card or in Site check.</p>;
  return (
    <ul className="tool-list">
      {items.map((x) => (
        <li key={x.key}>
          <button
            onClick={() => (x.unitId != null ? ctx.openUnit(x.unitId) : ctx.openTool("site", { site: `${x.lon.toFixed(5)},${x.lat.toFixed(5)},${x.radius ?? 200}${x.cuisine ? `,${x.cuisine}` : ""}` }))}
          >
            <span>
              {x.label}
              <small>{x.kind === "unit" ? "Shopfront" : `Spot, ${x.radius ?? 200} m`}</small>
            </span>
          </button>
          <button className="unpin" aria-label={`Remove ${x.label}`} onClick={() => ctx.shortlist.remove(x.key)}>
            <Icon name="close" size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}

const tool: ToolDef = {
  id: "shortlist",
  title: "Shortlist",
  summary: "Saved candidate sites side by side",
  icon: "M6 3.5h8a1 1 0 0 1 1 1v12l-5-3.2-5 3.2v-12a1 1 0 0 1 1-1z",
  Component: Shortlist,
};
export default tool;
