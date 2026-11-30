import { monthYear } from "../../data";
import { DataNote, useToolData } from "../common";
import type { ToolDef, ToolProps } from "../types";

// Placeholder until the New and gone tool lands: reads feed.json (docs/chains-spec.md) if it is there.

interface FeedFile {
  generated: string;
  months: string[];
  events: [number, "n" | "g", number, string][];
}

function Feed({ ctx }: ToolProps) {
  const state = useToolData<FeedFile>(ctx, "feed.json");
  if (state.status !== "ready") return <DataNote state={state} missing="The monthly list has not been built yet." />;
  const { data } = state;
  const n = data.events.filter((e) => e[0] === 0 && e[1] === "n").length;
  const g = data.events.filter((e) => e[0] === 0 && e[1] === "g").length;
  return (
    <p className="tool-note num">
      In {data.months[0] ? monthYear(`${data.months[0]}-01`) : "the latest month"}: {n} signs first listed, {g} no longer listed.
    </p>
  );
}

const tool: ToolDef = {
  id: "feed",
  title: "New and gone",
  summary: "Which signs were first listed and which stopped, month by month",
  icon: "M6.5 15.5v-11M3.5 7.5l3-3 3 3M13.5 4.5v11M10.5 12.5l3 3 3-3",
  Component: Feed,
};
export default tool;
