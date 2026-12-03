import type { CSSProperties } from "react";
import { CORE, GLOW, lightCss, SHINE } from "./ramp";

/** one class of the footfall light on a scrap of night ground, as the map draws it */
export function Swatch({ c, wide = false }: { c: number; wide?: boolean }) {
  const style = {
    "--c": lightCss(c),
    "--w": `${Math.max(1.5, CORE[c] * 1.25)}px`,
    "--g": `${GLOW[c] * 1.1}px`,
    "--o": SHINE[c],
  } as CSSProperties;
  return (
    <span className={`ffsw${wide ? " wide" : ""}`} style={style} aria-hidden="true">
      <i />
    </span>
  );
}
