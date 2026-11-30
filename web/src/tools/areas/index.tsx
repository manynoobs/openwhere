import { DataNote, dayMonthYear, useToolData } from "../common";
import type { ToolDef, ToolProps } from "../types";

// Placeholder until the Areas tool lands: reads areas.json (docs/chains-spec.md) if it is there.

interface AreasFile {
  generated: string;
  districts: { code: string; en: string; now: number }[];
  stations: { id: number; en: string; now: number }[];
}

function Areas({ ctx }: ToolProps) {
  const state = useToolData<AreasFile>(ctx, "areas.json");
  if (state.status !== "ready") return <DataNote state={state} missing="Area figures have not been built yet." />;
  const { data } = state;
  return (
    <p className="tool-note">
      {data.stations.length} station areas and {data.districts.length} districts, from records up to {dayMonthYear(data.generated)}.
    </p>
  );
}

const tool: ToolDef = {
  id: "areas",
  title: "Areas",
  summary: "How station areas and districts compare on restaurants, turnover and rent",
  icon: "M3.5 6 8 3.5l4 2.5 4.5-2.5v10.5L12 16.5 8 14l-4.5 2.5zM8 3.5V14M12 6v10.5",
  Component: Areas,
};
export default tool;
