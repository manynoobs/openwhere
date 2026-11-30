import { useEffect, useState, type ReactNode } from "react";
import type { ToolContext } from "./types";

// Small helpers any tool may use.

export type DataState<T> =
  | { status: "loading" }
  | { status: "missing" } // the file is not there (yet)
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

/** load a data file once; a 404 is "missing", not an error */
export function useToolData<T>(ctx: ToolContext, file: string): DataState<T> {
  const [state, setState] = useState<DataState<T>>({ status: "loading" });
  useEffect(() => {
    let live = true;
    ctx
      .loadData<T>(file)
      .then((data) => live && setState(data == null ? { status: "missing" } : { status: "ready", data }))
      .catch((e: Error) => live && setState({ status: "error", message: e.message }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);
  return state;
}

/** the calm line a tool shows while its data loads, is missing or failed */
export function DataNote<T>({ state, missing }: { state: DataState<T>; missing: ReactNode }) {
  if (state.status === "loading") return <p className="tool-note">Loading…</p>;
  if (state.status === "missing") return <p className="tool-note">{missing}</p>;
  if (state.status === "error") return <p className="tool-note">This could not be loaded. {state.message}</p>;
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-24" -> "24 Nov 2026" */
export const dayMonthYear = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
