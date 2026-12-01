import { lazy, Suspense, useCallback, useState } from "react";
import type { PrintDoc } from "./site/print";

const PrintJob = lazy(() => import("./site/print"));

/** Only the entry point is shared with tools; page, capture and CSS load on Print. */
export function usePrint() {
  const [doc, setDoc] = useState<PrintDoc | null>(null);
  const done = useCallback(() => setDoc(null), []);
  const print = useCallback((next: PrintDoc) => setDoc(next), []);
  return { print, page: doc ? <Suspense fallback={null}><PrintJob doc={doc} onDone={done} /></Suspense> : null };
}
