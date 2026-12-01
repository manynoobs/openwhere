import { useMemo, useState } from "react";
import { buildIndex } from "../brands/model";
import { BrandSearch } from "../brands/Picker";
import type { CurrentBrand } from "../files";
import { useT } from "../../i18n";

// The brand field in Site check: the same search as the Brands tool, a step smaller.

export function BrandPicker({ brands, onPick, autoFocus }: { brands: CurrentBrand[]; onPick: (key: string) => void; autoFocus?: boolean }) {
  const t = useT();
  const ix = useMemo(() => buildIndex(brands), [brands]);
  const [q, setQ] = useState("");
  return (
    <BrandSearch
      ix={ix}
      query={q}
      onQuery={setQ}
      onPick={(b) => {
        onPick(b.k);
        setQ("");
      }}
      placeholder={t("site.brandPlaceholder")}
      label={t("site.brandLabel")}
      limit={6}
      compact
      autoFocus={autoFocus}
    />
  );
}
