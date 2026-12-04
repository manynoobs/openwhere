// Metadata stays in the shell; each component is fetched only when its view opens.
import { lazy } from "react";
import { t } from "../i18n";
import type { ToolDef } from "./types";

export type * from "./types";

export const TOOLS: ToolDef[] = [
  {
    id: "site",
    get title() {
      return t("tool.site");
    },
    get summary() {
      return t("site.summary");
    },
    icon: "M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM10 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3",
    Component: lazy(() => import("./site")),
  },
  {
    id: "brands",
    get title() {
      return t("tool.brands");
    },
    get summary() {
      return t("brands.summary");
    },
    icon: "M3.5 8.5 5 4h10l1.5 4.5M3.5 8.5a2.2 2.2 0 0 0 4.3 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.3 0M5 10.5V16h10v-5.5M8.5 16v-3.5h3V16",
    Component: lazy(() => import("./brands")),
  },
  {
    id: "areas",
    get title() {
      return t("tool.areas");
    },
    get summary() {
      return t("areas.summary");
    },
    icon: "M3.5 6 8 3.5l4 2.5 4.5-2.5v10.5L12 16.5 8 14l-4.5 2.5zM8 3.5V14M12 6v10.5",
    Component: lazy(() => import("./areas")),
  },
  {
    id: "feed",
    get title() {
      return t("tool.feed");
    },
    get summary() {
      return t("feed.summary");
    },
    icon: "M6.5 15.5v-11M3.5 7.5l3-3 3 3M13.5 4.5v11M10.5 12.5l3 3 3-3",
    Component: lazy(() => import("./feed")),
  },
  {
    id: "lease",
    get title() {
      return t("tool.lease");
    },
    get summary() {
      return t("lease.summary");
    },
    icon: "M3.5 8.5 5 4h10l1.5 4.5M3.5 8.5a2.2 2.2 0 0 0 4.3 0 2.2 2.2 0 0 0 4.4 0 2.2 2.2 0 0 0 4.3 0M5 10.5V16h10v-5.5",
    Component: lazy(() => import("./lease")),
  },
  {
    id: "shortlist",
    get title() {
      return t("tool.shortlist");
    },
    get summary() {
      return t("shortlist.summary");
    },
    icon: "M6 3.5h8a1 1 0 0 1 1 1v12l-5-3.2-5 3.2v-12a1 1 0 0 1 1-1z",
    Component: lazy(() => import("./shortlist")),
  },
];

export const toolById = (id: string | null | undefined) => TOOLS.find((t) => t.id === id) ?? null;
