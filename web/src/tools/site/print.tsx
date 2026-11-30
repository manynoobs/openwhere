import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "../../print.css";
import type { MapHandle } from "../types";
import type { FactGroup, FactSite } from "./facts";

// The printed page (A4) for Site check and the Shortlist compare, and the map picture on it.
// The page is a portal into <body> that only shows under @media print (print.css hides the app).

export interface PrintDoc {
  title: string;
  /** one line under the title: where, radius, cuisine, brand */
  subtitle: string;
  image: string | null;
  sites: FactSite[];
  groups: FactGroup[];
  notes: string[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const today = () => {
  const d = new Date();
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

export function PrintPage({ doc }: { doc: PrintDoc }) {
  const multi = doc.sites.length > 1;
  return createPortal(
    <div id="ow-print" aria-hidden="true">
      <header className="pr-head">
        <span className="pr-brand">
          <b>Open</b>Where
        </span>
        <span>{today()}</span>
      </header>
      <h1>{doc.title}</h1>
      <p className="pr-sub">{doc.subtitle}</p>
      {doc.image && <img className="pr-map" src={doc.image} alt="" />}
      <table className={`pr-table${multi ? " multi" : ""}`}>
        {multi && (
          <thead>
            <tr>
              <th />
              {doc.sites.map((s, i) => (
                <th key={i}>
                  <span className="pr-n">{s.n ?? i + 1}</span> {s.label}
                  <small>{s.where}</small>
                  {s.note && <small className="pr-note">{s.note}</small>}
                </th>
              ))}
            </tr>
          </thead>
        )}
        {doc.groups.map((g) => (
          <tbody key={g.title}>
            <tr className="pr-group">
              <th colSpan={doc.sites.length + 1}>{g.title}</th>
            </tr>
            {g.rows.map((r) => (
              <tr key={r.label}>
                <th>{r.label}</th>
                {r.cells.map((c, i) => (
                  <td key={i} className={c.none ? "none" : ""}>
                    {c.v}
                    {c.sub && <small>{c.sub}</small>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <footer className="pr-notes">
        {doc.notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
        <p>
          Printed from OpenWhere on {today()}. Figures state what the records show; they are not advice.
          {!doc.image && " The map picture could not be taken in this browser."}
        </p>
      </footer>
    </div>,
    document.body,
  );
}

/** keeps a print page mounted while the browser prints it */
export function usePrint() {
  const [doc, setDoc] = useState<PrintDoc | null>(null);
  useEffect(() => {
    if (!doc) return;
    const done = () => setDoc(null);
    window.addEventListener("afterprint", done);
    // wait for the picture to decode and the portal to lay out before the dialog snapshots the page
    let live = true;
    const img = document.querySelector<HTMLImageElement>("#ow-print img.pr-map");
    (img ? img.decode().catch(() => {}) : Promise.resolve()).then(() =>
      requestAnimationFrame(() => {
        if (live) window.print();
      }),
    );
    return () => {
      live = false;
      window.removeEventListener("afterprint", done);
    };
  }, [doc]);
  const print = useCallback((d: PrintDoc) => setDoc(d), []);
  return { doc, print, page: doc ? <PrintPage doc={doc} /> : null };
}

// ---- the map picture -------------------------------------------------------------------------------

const mx = (lon: number) => (lon + 180) / 360;
const my = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A still of the live map around `points`. The map is not created with preserveDrawingBuffer, so its
 * canvas only holds a picture during the frame it was drawn in. `nudge` asks the map to draw again
 * (it schedules its frame first); our own frame callback, scheduled after it, runs in the same frame
 * and copies the canvas before the browser clears it. Returns null if no frame could be caught.
 */
export async function captureMap(map: MapHandle, points: [number, number][], nudge: () => void, o: { maxZoom?: number } = {}) {
  const canvas = document.querySelector<HTMLCanvasElement>("canvas.maplibregl-canvas");
  if (!canvas || !points.length) return null;
  const moved = new Promise<void>((res) => {
    const off = map.onViewChange(() => {
      off();
      res();
    });
    setTimeout(() => {
      off();
      res();
    }, 2600);
  });
  // a 16:9 frame around the points with a margin, in map units, framed by the map clear of the panels
  const X = points.map((p) => mx(p[0]));
  const Y = points.map((p) => my(p[1]));
  let fw = Math.max(...X) - Math.min(...X);
  let fh = Math.max(...Y) - Math.min(...Y);
  const fcx = (Math.max(...X) + Math.min(...X)) / 2;
  const fcy = (Math.max(...Y) + Math.min(...Y)) / 2;
  fw = Math.max(fw * 1.12, 5e-6);
  fh = Math.max(fh * 1.12, 3e-6);
  if (fw / fh < 16 / 9) fw = (fh * 16) / 9;
  else fh = (fw * 9) / 16;
  const unx = (x: number) => x * 360 - 180;
  const uny = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
  const corners: [number, number][] = [
    [unx(fcx - fw / 2), uny(fcy + fh / 2)],
    [unx(fcx + fw / 2), uny(fcy - fh / 2)],
  ];
  // the printed picture is always the light map, whatever the appearance on screen
  map.printLight(true);
  try {
    return await shoot();
  } finally {
    map.printLight(false);
  }

  async function shoot() {
  const cv = canvas!;
  map.fitBounds(corners, { maxZoom: o.maxZoom ?? 17 });
  await moved;
  await sleep(450); // tiles and labels land

  const v = map.getView();
  const [[w, s], [e, n]] = v.bounds;
  const W = cv.width;
  const H = cv.height;
  const px = (lon: number, lat: number) => [((mx(lon) - mx(w)) / (mx(e) - mx(w))) * W, ((my(lat) - my(n)) / (my(s) - my(n))) * H] as const;
  const [ax, ay] = px(corners[0][0], corners[0][1]);
  const [bx, by] = px(corners[1][0], corners[1][1]);
  const x0 = Math.max(0, Math.min(ax, bx));
  const y0 = Math.max(0, Math.min(ay, by));
  const rect = { x: Math.round(x0), y: Math.round(y0), w: Math.round(Math.min(W, Math.max(ax, bx)) - x0), h: Math.round(Math.min(H, Math.max(ay, by)) - y0) };
  if (rect.w < 10 || rect.h < 10) return null;

  const out = document.createElement("canvas");
  const scale = Math.min(1, 1800 / rect.w);
  out.width = Math.round(rect.w * scale);
  out.height = Math.round(rect.h * scale);
  const g = out.getContext("2d");
  if (!g) return null;
  // re-adding an empty overlay with a new style changes the map style, which always schedules a frame
  const poke = (i: number) => {
    nudge();
    map.setOverlay("print-nudge", { type: "FeatureCollection", features: [] }, { circle: { radius: 1 + (i % 2) } });
  };
  for (let i = 0; i < 60; i++) {
    poke(i);
    const url = await new Promise<string | null>((res) =>
      requestAnimationFrame(() => {
        try {
          g.clearRect(0, 0, out.width, out.height);
          g.drawImage(cv, rect.x, rect.y, rect.w, rect.h, 0, 0, out.width, out.height);
          const d = g.getImageData(0, 0, out.width, out.height).data;
          let seen = 0;
          for (let j = 3; j < d.length; j += 4 * 997) if (d[j] > 0) seen += 1;
          res(seen > 4 ? out.toDataURL("image/jpeg", 0.9) : null);
        } catch {
          res(null);
        }
      }),
    );
    if (url) {
      map.setOverlay("print-nudge", null);
      return url;
    }
  }
  map.setOverlay("print-nudge", null);
  return null;
  }
}
