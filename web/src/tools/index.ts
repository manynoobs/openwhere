// The tool registry. Each tool lives in its own folder and default-exports a ToolDef; the sidebar's
// Home lists them in this order. Adding a tool: create tools/<id>/index.tsx and add it here.
import site from "./site";
import brands from "./brands";
import areas from "./areas";
import feed from "./feed";
import shortlist from "./shortlist";
import type { ToolDef } from "./types";

export type * from "./types";

export const TOOLS: ToolDef[] = [site, brands, areas, feed, shortlist];

export const toolById = (id: string | null | undefined) => TOOLS.find((t) => t.id === id) ?? null;
