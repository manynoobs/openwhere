import { useState } from "react";
import { namePair, useT } from "../../i18n";
import { BrandPicker } from "../site/BrandPicker";
import { Empty, Note } from "../common";
import { brandShort, type CurrentBrand } from "../files";
import type { Loaded } from "../site/load";

// Near my branches: which brand is "mine" (the one Site check keeps), or the picker to choose it.
// The choice is stored on this device by myBrand.ts, so every tool shows the same brand.

export function MineBar(p: { brands: Loaded<CurrentBrand[]>; brand: CurrentBrand | null; mine: string; note: string | null; onPick: (key: string) => void }) {
  const t = useT();
  const [changing, setChanging] = useState(false);
  const { brand } = p;
  return (
    <div className="fd-mine">
      {p.brands === undefined ? (
        <Empty>{t("site.mineLoading")}</Empty>
      ) : p.brands === null ? (
        <Empty>{t("site.mineMissing")}</Empty>
      ) : !brand || changing ? (
        <>
          <BrandPicker
            brands={p.brands}
            autoFocus={changing}
            onPick={(k) => {
              p.onPick(k);
              setChanging(false);
            }}
          />
          {!brand && <Note>{p.mine ? t("common.noData") : t("feed.mineSet")}</Note>}
          {changing && (
            <button type="button" className="linkbtn t-more" onClick={() => setChanging(false)}>
              {t("site.cancel")}
            </button>
          )}
        </>
      ) : (
        <>
          <div className="fd-brand">
            <span className="fd-bname">
              {brandShort(brand)}
              {namePair(brand)[0] && namePair(brand)[1] && <small>{namePair(brand)[1]}</small>}
            </span>
            <button type="button" className="linkbtn" onClick={() => setChanging(true)}>
              {t("site.change")}
            </button>
          </div>
          {p.note && <Note>{p.note}</Note>}
        </>
      )}
    </div>
  );
}
